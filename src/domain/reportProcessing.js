// Process Reports: what happens to a report after it is submitted.
//  - Age: how long a report has waited for gate keeper review (24 / 48 / 72 h bands).
//  - CAAT: whether the occurrence must be reported to the regulator, the deadline,
//    and when it was sent.
//  - Allocation: people assigned to a report as Risk Evaluator, CAAT Responsible
//    or Reader, who can then see it even when it is confidential.
// The same rules are enforced in the database (supabase/v7_19_report_processing.sql).
import { assessRisk } from "./risk.js";

export const PROCESSOR_ROLES = Object.freeze(["admin", "safety_manager", "gate_keeper"]);
export const CAAT_DEADLINE_HOURS = 72;

export const ALLOCATION_ROLES = Object.freeze({
  RISK_EVALUATOR: "Risk evaluator",
  CAA_RESPONSIBLE: "CAAT responsible",
  READER: "Reader"
});

export const CAA_DECISIONS = Object.freeze({
  PENDING: "Not decided",
  REPORTABLE: "Reportable to CAAT",
  NOT_REPORTABLE: "Not reportable"
});

export const AGE_BANDS = Object.freeze({
  lt24: "Under 24 h",
  "24to48": "24–48 h",
  "48to72": "48–72 h",
  gt72: "Over 72 h"
});

export function isProcessor(role) {
  return PROCESSOR_ROLES.includes(String(role || "").toLowerCase());
}

export function submittedAt(report) {
  return report?.submitted_at || report?.created_at || null;
}

/** Age band while the report waits for gate keeper review; null once it has moved on. */
export function reportAge(report, now = new Date()) {
  if (report?.status !== "GATEKEEPER_REVIEW") return null;
  const start = new Date(submittedAt(report));
  if (Number.isNaN(start.getTime())) return null;
  const hours = Math.max(0, (now.getTime() - start.getTime()) / 3600000);
  const band = hours < 24 ? "lt24" : hours < 48 ? "24to48" : hours < 72 ? "48to72" : "gt72";
  return { hours: Math.floor(hours), band, label: AGE_BANDS[band] };
}

export function caaDueAt(report) {
  const start = new Date(submittedAt(report));
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + CAAT_DEADLINE_HOURS * 3600000);
}

/** Where a report stands with the regulator. */
export function caaStatus(processing, report, now = new Date()) {
  const decision = processing?.caa_decision || "PENDING";
  if (decision === "NOT_REPORTABLE") return { key: "not_reportable", label: "Not reportable", overdue: false };
  if (decision === "REPORTABLE" && processing?.caa_submitted_at) {
    return { key: "submitted", label: `Sent ${String(processing.caa_submitted_at).slice(0, 10)}${processing.caa_reference ? ` · ${processing.caa_reference}` : ""}`, overdue: false };
  }
  const due = processing?.caa_due_at ? new Date(processing.caa_due_at) : caaDueAt(report);
  const overdue = Boolean(due) && now.getTime() > due.getTime();
  if (decision === "REPORTABLE") return { key: "to_send", label: "Reportable – not sent yet", due, overdue };
  return { key: "pending", label: "Decision needed", due, overdue };
}

export function allocationsFor(allocations, userId, role) {
  return (allocations || []).filter((a) => a.user_id === userId && (!role || a.role === role));
}

/** Who may change which part of the processing record. */
export function processingRights(role, userId, allocations) {
  const processor = isProcessor(role);
  return {
    processor,
    allocate: processor,
    link: processor,
    caa: processor || allocationsFor(allocations, userId, "CAA_RESPONSIBLE").length > 0,
    evaluate: processor || allocationsFor(allocations, userId, "RISK_EVALUATOR").length > 0
  };
}

export function caaDecisionProblems(input) {
  const problems = [];
  if (!CAA_DECISIONS[input?.caa_decision] || input.caa_decision === "PENDING") problems.push("Choose whether the report is reportable to CAAT.");
  if (input?.caa_decision === "NOT_REPORTABLE" && !String(input.caa_decision_note || "").trim()) problems.push("Give the reason it is not reportable.");
  return problems;
}

export function caaSubmissionProblems(processing, input) {
  const problems = [];
  if (processing?.caa_decision !== "REPORTABLE") problems.push("Mark the report as reportable first.");
  if (!input?.caa_submitted_at) problems.push("Enter the date it was sent to CAAT.");
  if (!String(input?.caa_reference || "").trim()) problems.push("Enter the CAAT reference number.");
  return problems;
}

export function evaluationProblems(input) {
  try {
    assessRisk(input?.evaluated_likelihood, input?.evaluated_severity);
    return [];
  } catch {
    return ["Choose likelihood and severity from 1 to 5."];
  }
}

const CSV_COLUMNS = [
  ["Report", (r) => r.report_no],
  ["Title", (r) => r.title],
  ["Type", (r) => r.report_type],
  ["Department", (r) => r.department],
  ["Event date", (r) => r.event_date],
  ["Submitted", (r) => String(submittedAt(r) || "").slice(0, 16).replace("T", " ")],
  ["Status", (r) => r.status],
  ["Risk", (r) => r.risk],
  ["Risk score", (r) => r.risk_score],
  ["Evaluated risk", (r) => r.processing?.evaluated_likelihood && r.processing?.evaluated_severity ? assessRisk(r.processing.evaluated_likelihood, r.processing.evaluated_severity).score : ""],
  ["CAAT", (r) => caaStatus(r.processing, r).label],
  ["Confidential", (r) => (r.is_confidential ? "Yes" : "No")]
];

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function reportsToCsv(reports) {
  const lines = [CSV_COLUMNS.map(([h]) => h).join(",")];
  for (const r of reports || []) lines.push(CSV_COLUMNS.map(([, get]) => csvCell(get(r))).join(","));
  return lines.join("\r\n");
}
