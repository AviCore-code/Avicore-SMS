const STORAGE_KEY = "avicore_sms_reports_v03";

const seedReports = [
  {
    id: "SR-2026-0012",
    title: "Engine oil indication fluctuation",
    occurrenceDate: "2026-07-22",
    location: "UTP Base",
    aircraft: "AW139",
    category: "Technical",
    description:
      "During engine start, the crew observed a temporary oil indication fluctuation. The start was discontinued and engineering support was requested.",
    likelihood: "Possible",
    severity: "Major",
    risk: "HIGH",
    status: "GATEKEEPER_REVIEW",
    reporter: "Flight Crew",
    createdAt: "2026-07-22T09:15:00.000Z",
    workflow: [
      { action: "Report created", by: "Flight Crew", at: "2026-07-22T09:15:00.000Z" },
      { action: "Submitted to Gate Keeper", by: "Flight Crew", at: "2026-07-22T09:18:00.000Z" }
    ],
    investigation: null,
    capa: []
  },
  {
    id: "SR-2026-0011",
    title: "FOD found near parking stand",
    occurrenceDate: "2026-07-21",
    location: "Ramp Area",
    aircraft: "N/A",
    category: "Ground Operations",
    description: "Foreign object debris was found near the aircraft parking stand before aircraft arrival.",
    likelihood: "Possible",
    severity: "Moderate",
    risk: "MEDIUM",
    status: "INVESTIGATION",
    reporter: "Ground Operations",
    createdAt: "2026-07-21T06:40:00.000Z",
    workflow: [
      { action: "Report created", by: "Ground Operations", at: "2026-07-21T06:40:00.000Z" },
      { action: "Accepted by Gate Keeper", by: "Safety Officer", at: "2026-07-21T08:00:00.000Z" },
      { action: "Assigned for investigation", by: "Safety Officer", at: "2026-07-21T08:05:00.000Z" }
    ],
    investigation: null,
    capa: []
  }
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function getReports() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seedReports));
    return clone(seedReports);
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : clone(seedReports);
  } catch {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seedReports));
    return clone(seedReports);
  }
}

export function saveReports(reports) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
}

export function getReport(id) {
  return getReports().find((report) => report.id === id) || null;
}

export function createReport(payload) {
  const reports = getReports();
  const year = new Date().getFullYear();
  const maxNumber = reports.reduce((max, report) => {
    const match = report.id.match(/(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

  const id = `SR-${year}-${String(maxNumber + 1).padStart(4, "0")}`;
  const createdAt = new Date().toISOString();

  const report = {
    id,
    ...payload,
    status: "GATEKEEPER_REVIEW",
    reporter: "Current User",
    createdAt,
    workflow: [
      { action: "Report created", by: "Current User", at: createdAt },
      { action: "Submitted to Gate Keeper", by: "Current User", at: createdAt }
    ],
    investigation: null,
    capa: []
  };

  reports.unshift(report);
  saveReports(reports);
  return report;
}

export function updateReport(id, updater) {
  const reports = getReports();
  const index = reports.findIndex((report) => report.id === id);
  if (index < 0) return null;

  const current = reports[index];
  const next = typeof updater === "function" ? updater(clone(current)) : { ...current, ...updater };
  reports[index] = next;
  saveReports(reports);
  return next;
}

export function addWorkflow(id, action, by = "Current User") {
  return updateReport(id, (report) => ({
    ...report,
    workflow: [
      ...(report.workflow || []),
      { action, by, at: new Date().toISOString() }
    ]
  }));
}

export function resetDemoData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(seedReports));
}
