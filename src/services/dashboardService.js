import { supabase } from "../lib/supabase.js";
import { getRiskLevel } from "../domain/risk.js";
import { summarizeTem } from "../domain/tem.js";
import { QRH_EVENT_GROUPS, QRH_EMERGENCY_SECTIONS, QRH_MALFUNCTION_SECTIONS } from "../config/qrhEventCatalog.js";

const QRH_SECTIONS_BY_GROUP = { EMERGENCY: QRH_EMERGENCY_SECTIONS, MALFUNCTION: QRH_MALFUNCTION_SECTIONS };

const normalize = (value) => String(value || "").trim().toUpperCase();

function validDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isClosed(status) {
  return ["CLOSED", "COMPLETED"].includes(normalize(status));
}

function riskBand(score) {
  const value = Number(score) || 0;
  return value > 0 ? getRiskLevel(value) : "LOW";
}

function lastSixMonths() {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleDateString("en-GB", { month: "short" }),
      submitted: 0,
      closed: 0,
    };
  });
}

async function safeSelect(table, orderColumn) {
  let query = supabase.from(table).select("*");
  if (orderColumn) query = query.order(orderColumn, { ascending: false });

  const { data, error } = await query;
  if (error) {
    console.warn(`[Executive Dashboard] ${table}: ${error.message}`);
    return [];
  }
  return data || [];
}

function capaOverdue(action) {
  if (isClosed(action.status) || !action.due_date) return false;
  const due = validDate(action.due_date);
  if (!due) return false;
  due.setHours(23, 59, 59, 999);
  return due < new Date();
}

function qrhSectionLabel(group, sectionKey) {
  const section = (QRH_SECTIONS_BY_GROUP[group] || []).find((s) => s.key === sectionKey);
  return section?.label || sectionKey;
}

/**
 * Groups occurrence reports by the QRH classification captured on the report form
 * (form_data.qrh_group / qrh_section / qrh_topic), and cross-references each group
 * against hazard_threat_log rows linked via hazard_report_link, so a safety manager
 * can see e.g. "ENG FAIL SHT DWN: 4 occurrences this year, 1 open hazard tracking it."
 * No extra Supabase query for the reports themselves — form_data already comes back
 * from safeSelect("safety_reports") since that is select("*").
 */
function buildQrhOccurrenceStats(reports, linkRows) {
  const currentYear = new Date().getFullYear();
  const reportHazardCounts = new Map(); // report_id -> Set(hazard_id)
  const hazardMeta = new Map(); // hazard_id -> hazard row

  (linkRows || []).forEach((row) => {
    const hazard = row.hazard_threat_log;
    if (!hazard) return;
    hazardMeta.set(hazard.id, hazard);
    if (!reportHazardCounts.has(row.report_id)) reportHazardCounts.set(row.report_id, new Set());
    reportHazardCounts.get(row.report_id).add(hazard.id);
  });

  const groups = new Map(); // key: group|section -> stats

  reports.forEach((report) => {
    const formData = report.form_data || {};
    const group = formData.qrh_group;
    if (!group) return;

    const sectionKey = formData.qrh_section || "UNSPECIFIED";
    const key = `${group}|${sectionKey}`;
    const eventDate = validDate(report.event_date || report.submitted_at || report.created_at);
    const isThisYear = eventDate?.getFullYear() === currentYear;

    const current = groups.get(key) || {
      key,
      group,
      groupLabel: QRH_EVENT_GROUPS.find((g) => g.key === group)?.label || group,
      section: sectionKey,
      sectionLabel: qrhSectionLabel(group, sectionKey),
      total: 0,
      totalThisYear: 0,
      openReports: 0,
      highRisk: 0,
      hazardIds: new Set(),
      reportIds: [],
    };

    current.total += 1;
    if (isThisYear) current.totalThisYear += 1;
    if (!isClosed(report.status)) current.openReports += 1;
    if (Number(report.risk_score) >= 15) current.highRisk += 1;
    current.reportIds.push(report.id);
    (reportHazardCounts.get(report.id) || []).forEach((hid) => current.hazardIds.add(hid));

    groups.set(key, current);
  });

  return [...groups.values()]
    .map((item) => ({
      ...item,
      hazardCount: item.hazardIds.size,
      hazards: [...item.hazardIds].map((hid) => hazardMeta.get(hid)).filter(Boolean),
    }))
    .sort((a, b) => b.total - a.total);
}

export async function loadExecutiveDashboard(filters = {}) {
  const [reports, capa, profiles, hazardLinks, investigations] = await Promise.all([
    safeSelect("safety_reports", "submitted_at"),
    safeSelect("capa_actions", "due_date"),
    safeSelect("profiles", "full_name"),
    supabase
      .from("hazard_report_link")
      .select("report_id, hazard_threat_log(id, register, hazard_no, hazard_description, status)")
      .then(({ data, error }) => {
        if (error) {
          console.warn(`[Executive Dashboard] hazard_report_link: ${error.message}`);
          return [];
        }
        return data || [];
      }),
    safeSelect("investigations"),
  ]);

  const filteredReports = reports.filter((report) => {
    const departmentMatch =
      !filters.department ||
      filters.department === "ALL" ||
      String(report.department || "Unassigned") === filters.department;

    const statusMatch =
      !filters.status ||
      filters.status === "ALL" ||
      normalize(report.status) === normalize(filters.status);

    const riskMatch =
      !filters.risk ||
      filters.risk === "ALL" ||
      riskBand(report.risk_score) === filters.risk;

    const query = String(filters.search || "").trim().toLowerCase();
    const searchMatch =
      !query ||
      [
        report.report_no,
        report.title,
        report.report_type,
        report.department,
        report.location,
        report.aircraft_registration,
        report.flight_number,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));

    return departmentMatch && statusMatch && riskMatch && searchMatch;
  });

  const openReports = filteredReports.filter((report) => !isClosed(report.status));
  const closedReports = filteredReports.filter((report) => isClosed(report.status));
  const highRisk = filteredReports.filter((report) => Number(report.risk_score) >= 15);
  const mediumRisk = filteredReports.filter((report) => {
    const score = Number(report.risk_score) || 0;
    return score >= 8 && score < 15;
  });

  const overdueCapa = capa.filter(capaOverdue);
  const completedCapa = capa.filter((item) => isClosed(item.status));

  const trend = lastSixMonths();
  const trendMap = new Map(trend.map((item) => [item.key, item]));

  filteredReports.forEach((report) => {
    const submitted = validDate(report.submitted_at || report.created_at);
    if (submitted) {
      const key = `${submitted.getFullYear()}-${String(submitted.getMonth() + 1).padStart(2, "0")}`;
      const item = trendMap.get(key);
      if (item) item.submitted += 1;
    }

    const closed = validDate(report.closed_at);
    if (closed) {
      const key = `${closed.getFullYear()}-${String(closed.getMonth() + 1).padStart(2, "0")}`;
      const item = trendMap.get(key);
      if (item) item.closed += 1;
    }
  });

  const heatMap = [];
  for (let likelihood = 5; likelihood >= 1; likelihood -= 1) {
    for (let severity = 1; severity <= 5; severity += 1) {
      heatMap.push({ likelihood, severity, count: 0 });
    }
  }

  filteredReports.forEach((report) => {
    const likelihood = Number(report.likelihood);
    const severity = Number(report.severity);
    if (!Number.isInteger(likelihood) || !Number.isInteger(severity)) return;
    const cell = heatMap.find(
      (item) => item.likelihood === likelihood && item.severity === severity
    );
    if (cell) cell.count += 1;
  });

  const departmentMap = new Map();
  filteredReports.forEach((report) => {
    const name = report.department || "Unassigned";
    const current = departmentMap.get(name) || {
      name,
      total: 0,
      open: 0,
      high: 0,
      averageRisk: 0,
      riskTotal: 0,
    };

    current.total += 1;
    current.riskTotal += Number(report.risk_score) || 0;
    if (!isClosed(report.status)) current.open += 1;
    if (Number(report.risk_score) >= 15) current.high += 1;
    current.averageRisk = Math.round(current.riskTotal / current.total);
    departmentMap.set(name, current);
  });

  const departments = [...departmentMap.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  const actionRequired = [
    ...overdueCapa.map((item) => ({
      id: `capa-${item.id}`,
      type: "OVERDUE CAPA",
      priority: "critical",
      title: item.action || "Corrective action",
      subtitle: `${item.owner || "Unassigned"} · Due ${new Date(item.due_date).toLocaleDateString("en-GB")}`,
      reportId: item.report_id,
    })),
    ...highRisk
      .filter((report) => !isClosed(report.status))
      .map((report) => ({
        id: `risk-${report.id}`,
        type: "HIGH RISK",
        priority: "high",
        title: report.title || report.report_no,
        subtitle: `${report.report_no || "Pending"} · Risk score ${report.risk_score}`,
        reportId: report.id,
      })),
    ...openReports
      .filter((report) =>
        ["SUBMITTED", "GATEKEEPER_REVIEW", "UNDER_REVIEW"].includes(normalize(report.status))
      )
      .map((report) => ({
        id: `review-${report.id}`,
        type: "AWAITING REVIEW",
        priority: "medium",
        title: report.title || report.report_no,
        subtitle: `${report.department || "Unassigned"} · ${normalize(report.status).replaceAll("_", " ")}`,
        reportId: report.id,
      })),
  ].slice(0, 10);

  const averageRisk = filteredReports.length
    ? Math.round(
        filteredReports.reduce(
          (sum, report) => sum + (Number(report.risk_score) || 0),
          0
        ) / filteredReports.length
      )
    : 0;

  const qrhStats = buildQrhOccurrenceStats(filteredReports, hazardLinks);

  const investigationByReport = new Map(investigations.map((inv) => [inv.report_id, inv]));
  const temStats = summarizeTem(
    filteredReports.map((report) => ({ ...report, investigations: investigationByReport.get(report.id) || null }))
  );

  return {
    generatedAt: new Date().toISOString(),
    reports: filteredReports,
    capa,
    profiles,
    trend,
    heatMap,
    departments,
    actionRequired,
    qrhStats,
    temStats,
    recentReports: filteredReports.slice(0, 10),
    upcomingCapa: capa
      .filter((item) => !isClosed(item.status))
      .sort((a, b) => {
        const aTime = validDate(a.due_date)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const bTime = validDate(b.due_date)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      })
      .slice(0, 8),
    metrics: {
      totalReports: filteredReports.length,
      openReports: openReports.length,
      closedReports: closedReports.length,
      highRisk: highRisk.length,
      mediumRisk: mediumRisk.length,
      overdueCapa: overdueCapa.length,
      openCapa: capa.length - completedCapa.length,
      closureRate: filteredReports.length
        ? Math.round((closedReports.length / filteredReports.length) * 100)
        : 0,
      capaCompletion: capa.length
        ? Math.round((completedCapa.length / capa.length) * 100)
        : 0,
      averageRisk,
      safetyScore: Math.max(
        0,
        Math.min(
          100,
          100 -
            highRisk.length * 8 -
            overdueCapa.length * 5 -
            openReports.length * 1
        )
      ),
    },
  };
}

export { riskBand };

export function subscribeDashboardChanges(onChange) {
  const channel = supabase
    .channel("avicore-dashboard-live")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "safety_reports" },
      onChange
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "capa_actions" },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function getDashboardFilterOptions(reports = []) {
  const unique = (values) => [...new Set(values.filter(Boolean))].sort();

  return {
    departments: unique(reports.map((item) => item.department || "Unassigned")),
    statuses: unique(reports.map((item) => normalize(item.status))),
  };
}
