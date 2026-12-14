import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { listReports } from "../services/reportService.js";
import { listMyAllocations, listProcessing } from "../services/reportProcessingService.js";
import { ALLOCATION_ROLES, caaStatus, reportAge, reportsToCsv, submittedAt } from "../domain/reportProcessing.js";

const STATUS_LABELS = {
  GATEKEEPER_REVIEW: "Gate keeper review",
  INVESTIGATION: "Investigation",
  CAPA: "Corrective action",
  EFFECTIVENESS_CHECK: "Effectiveness check",
  CLOSED: "Closed"
};

function downloadCsv(rows) {
  const blob = new Blob(["﻿" + reportsToCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `safety-reports-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportList() {
  const { user, profile } = useAuth();
  const userId = profile?.id || user?.id;
  const [reports, setReports] = useState([]);
  const [processing, setProcessing] = useState({});
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ search: "", status: "OPEN", type: "ALL", caa: "ALL" });

  useEffect(() => {
    Promise.all([
      listReports(),
      listProcessing().catch(() => []),
      listMyAllocations(userId).catch(() => [])
    ]).then(([rows, proc, alloc]) => {
      setReports(rows);
      setProcessing(Object.fromEntries(proc.map((p) => [p.report_id, p])));
      setMine(alloc);
    }).catch((e) => setError(e?.message || "Unable to load reports.")).finally(() => setLoading(false));
  }, [userId]);

  const rows = useMemo(() => reports.map((r) => ({ ...r, processing: processing[r.id] || null })), [reports, processing]);
  const types = useMemo(() => [...new Set(reports.map((r) => r.report_type).filter(Boolean))].sort(), [reports]);
  const myRoles = (id) => mine.filter((a) => a.report_id === id).map((a) => ALLOCATION_ROLES[a.role]);

  const visible = rows.filter((r) => {
    const text = `${r.report_no} ${r.title || ""} ${r.department || ""} ${r.location || ""}`.toLowerCase();
    if (!text.includes(filter.search.toLowerCase())) return false;
    if (filter.status === "OPEN" && r.status === "CLOSED") return false;
    if (filter.status === "MINE" && !mine.some((a) => a.report_id === r.id)) return false;
    if (!["ALL", "OPEN", "MINE"].includes(filter.status) && r.status !== filter.status) return false;
    if (filter.type !== "ALL" && r.report_type !== filter.type) return false;
    if (filter.caa !== "ALL") {
      const caa = caaStatus(r.processing, r);
      if (filter.caa === "OVERDUE" ? !caa.overdue : caa.key !== filter.caa) return false;
    }
    return true;
  });

  const waiting = rows.filter((r) => r.status === "GATEKEEPER_REVIEW");
  const metrics = {
    waiting: waiting.length,
    over72: waiting.filter((r) => reportAge(r)?.band === "gt72").length,
    caaPending: rows.filter((r) => r.status !== "CLOSED" && caaStatus(r.processing, r).key === "pending").length,
    caaOverdue: rows.filter((r) => caaStatus(r.processing, r).overdue && r.status !== "CLOSED").length
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">PROCESS REPORTS</p>
          <h1>Safety Reports</h1>
          <p>{visible.length} of {rows.length} report(s)</p>
        </div>
        <button type="button" className="secondary" disabled={!visible.length} onClick={() => downloadCsv(visible)}>Export CSV ({visible.length})</button>
      </div>

      <section className="quality-metrics">
        <article><span>Waiting for review</span><strong>{metrics.waiting}</strong></article>
        <article className={metrics.over72 ? "warning" : "success"}><span>Waiting over 72 h</span><strong>{metrics.over72}</strong></article>
        <article className={metrics.caaPending ? "warning" : "success"}><span>CAAT decision needed</span><strong>{metrics.caaPending}</strong></article>
        <article className={metrics.caaOverdue ? "warning" : "success"}><span>CAAT past 72 h</span><strong>{metrics.caaOverdue}</strong></article>
      </section>

      {error && <div className="error-message">{error}</div>}

      <section className="panel quality-register">
        <div className="quality-filter">
          <input placeholder="Search number, title, department or location..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="OPEN">All open</option>
            <option value="MINE">Allocated to me</option>
            {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="ALL">All</option>
          </select>
          <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
            <option value="ALL">All report types</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={filter.caa} onChange={(e) => setFilter({ ...filter, caa: e.target.value })}>
            <option value="ALL">Any CAAT status</option>
            <option value="pending">CAAT decision needed</option>
            <option value="to_send">Reportable, not sent</option>
            <option value="OVERDUE">CAAT past 72 h</option>
            <option value="submitted">Sent to CAAT</option>
            <option value="not_reportable">Not reportable</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Report</th><th>Type</th><th>Submitted</th><th>Risk</th><th>CAAT</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((r) => {
                const age = reportAge(r);
                const caa = caaStatus(r.processing, r);
                const roles = myRoles(r.id);
                return (
                  <tr key={r.id}>
                    <td><Link to={`/reports/${r.id}`}><strong>{r.report_no}</strong></Link><small>{r.title}{r.is_confidential ? " · Confidential" : ""}{roles.length ? ` · You: ${roles.join(", ")}` : ""}</small></td>
                    <td>{r.report_type || "—"}<small>{r.department || ""}</small></td>
                    <td>{String(submittedAt(r) || "").slice(0, 10) || "—"}{age && <small><span className={`age-badge ${age.band}`}>{age.label}</span></small>}</td>
                    <td>{r.risk ? <span className={`risk ${String(r.risk).toLowerCase()}`}>{r.risk}{r.risk_score ? ` · ${r.risk_score}` : ""}</span> : "—"}</td>
                    <td><span className={caa.overdue ? "hazard-flag" : "workflow-status"}>{caa.label}</span></td>
                    <td><span className="workflow-status">{STATUS_LABELS[r.status] || r.status}</span></td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan="6" className="dashboard-empty">{loading ? "Loading..." : "No matching reports."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
