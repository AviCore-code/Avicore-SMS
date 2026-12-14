// Domain logic for the Quality Management (QMS) / Compliance Monitoring module.
//
// Model: an audit (or inspection) is planned against an area and a regulation, then
// performed and reported. Each audit raises zero or more findings; a finding can also be
// raised ad hoc without an audit. Every finding must be answered by the auditee with a
// corrective action plan (CAP), accepted by the auditor, implemented by the auditee and
// finally verified by the auditor before it closes:
//
//   OPEN -> CAP_SUBMITTED -> CAP_ACCEPTED -> IMPLEMENTED -> CLOSED
//            |  (CAP rejected) -> OPEN           |  (verification failed) -> CAP_ACCEPTED
//
// Auditor actions (raise, accept/reject CAP, verify/close) belong to admin and
// safety_manager. Auditee actions (submit CAP, report implementation) belong to the
// assigned auditee, with admin/safety_manager able to act on the auditee's behalf.
// The same rules are enforced in the database by supabase/v7_9_qms_audit_module.sql
// and must stay in sync with it.

export const AUDIT_TYPES = Object.freeze(["AUDIT", "INSPECTION", "AD_HOC"]);
export const AUDIT_TYPE_LABELS = Object.freeze({ AUDIT: "Audit", INSPECTION: "Inspection", AD_HOC: "Ad hoc" });

export const AUDIT_STATUSES = Object.freeze(["PLANNED", "IN_PROGRESS", "REPORTED", "CLOSED", "CANCELLED"]);

const AUDIT_TRANSITIONS = Object.freeze({
  PLANNED: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["REPORTED"],
  REPORTED: ["CLOSED"],
  CLOSED: [],
  CANCELLED: []
});

export const FINDING_CLASSIFICATIONS = Object.freeze([
  "NOT_DOCUMENTED",
  "NOT_IMPLEMENTED",
  "NOT_DOCUMENTED_NOT_IMPLEMENTED",
  "NOT_CONFORM"
]);

export const FINDING_CLASSIFICATION_LABELS = Object.freeze({
  NOT_DOCUMENTED: "Not documented only",
  NOT_IMPLEMENTED: "Not implemented only",
  NOT_DOCUMENTED_NOT_IMPLEMENTED: "Not documented and not implemented",
  NOT_CONFORM: "Not conform only"
});

export const FINDING_LEVELS = Object.freeze([1, 2, 3]);
export const FINDING_LEVEL_LABELS = Object.freeze({ 1: "Level 1 — High", 2: "Level 2 — Medium", 3: "Level 3 — Low" });

// Due periods by finding level, taken from the operator's previous system (iQSMS,
// "Due Periods", 2026-12-14). DEFAULT_DUE_DAYS is the time to close the finding;
// DEFAULT_CAP_DAYS is the time to submit the corrective action plan.
// DEFAULT_DUE_DAYS must match qms_default_due_days() in the database
// (supabase/v7_14_iqsms_options.sql).
export const DEFAULT_DUE_DAYS = Object.freeze({ 1: 30, 2: 45, 3: 60 });
export const DEFAULT_CAP_DAYS = Object.freeze({ 1: 3, 2: 30, 3: 30 });

export const FINDING_STATES = Object.freeze(["OPEN", "CAP_SUBMITTED", "CAP_ACCEPTED", "IMPLEMENTED", "CLOSED"]);

export const FINDING_STATE_LABELS = Object.freeze({
  OPEN: "Open — awaiting CAP",
  CAP_SUBMITTED: "CAP submitted",
  CAP_ACCEPTED: "CAP accepted",
  IMPLEMENTED: "Implemented — awaiting verification",
  CLOSED: "Closed"
});

const FINDING_TRANSITIONS = Object.freeze({
  OPEN: ["CAP_SUBMITTED"],
  CAP_SUBMITTED: ["CAP_ACCEPTED", "OPEN"],
  CAP_ACCEPTED: ["IMPLEMENTED"],
  IMPLEMENTED: ["CLOSED", "CAP_ACCEPTED"],
  CLOSED: []
});

export const AUDITOR_ROLES = Object.freeze(["admin", "safety_manager"]);

// Which side may make a given finding transition.
const TRANSITION_ACTOR = Object.freeze({
  "OPEN>CAP_SUBMITTED": "auditee",
  "CAP_SUBMITTED>CAP_ACCEPTED": "auditor",
  "CAP_SUBMITTED>OPEN": "auditor",
  "CAP_ACCEPTED>IMPLEMENTED": "auditee",
  "IMPLEMENTED>CLOSED": "auditor",
  "IMPLEMENTED>CAP_ACCEPTED": "auditor"
});

export function isAuditor(role) {
  return AUDITOR_ROLES.includes(String(role || "").trim().toLowerCase());
}

export function canAuditTransition(from, to) {
  return Boolean(AUDIT_TRANSITIONS[from]?.includes(to));
}

export function canFindingTransition(from, to) {
  return Boolean(FINDING_TRANSITIONS[from]?.includes(to));
}

export function assertFindingTransition(from, to) {
  if (!FINDING_STATES.includes(from)) throw new Error(`Unknown finding state: ${from}`);
  if (!FINDING_STATES.includes(to)) throw new Error(`Unknown finding state: ${to}`);
  if (!canFindingTransition(from, to)) throw new Error(`Invalid finding transition: ${from} -> ${to}`);
}

/**
 * Whether this user may move the finding to `to`. Checks the transition itself, who is
 * allowed to make it, and the data the step requires (a CAP text before submitting, an
 * implementation note before reporting implementation, a reason before rejecting).
 */
export function checkFindingAction({ role, userId, finding, to, input = {} }) {
  if (!canFindingTransition(finding.state, to)) {
    return { allowed: false, reason: `Cannot move a finding from ${finding.state} to ${to}.` };
  }
  const actor = TRANSITION_ACTOR[`${finding.state}>${to}`];
  const auditor = isAuditor(role);
  const assignedAuditee = Boolean(userId) && finding.auditee_id === userId;

  if (actor === "auditor" && !auditor) {
    return { allowed: false, reason: "Only an auditor (admin or safety manager) can do this." };
  }
  if (actor === "auditee" && !auditor && !assignedAuditee) {
    return { allowed: false, reason: "Only the assigned auditee can do this." };
  }

  const text = (value) => String(value ?? "").trim();
  if (to === "CAP_SUBMITTED" && (!text(input.root_cause) || !text(input.corrective_action_plan))) {
    return { allowed: false, reason: "Root cause and corrective action plan are required." };
  }
  if (to === "IMPLEMENTED" && !text(input.implementation_note)) {
    return { allowed: false, reason: "Describe how the corrective action was implemented." };
  }
  if ((finding.state === "CAP_SUBMITTED" && to === "OPEN") || (finding.state === "IMPLEMENTED" && to === "CAP_ACCEPTED")) {
    if (!text(input.auditor_comment)) return { allowed: false, reason: "A reason is required when sending a finding back." };
  }
  if (to === "CLOSED" && !text(input.verification_note)) {
    return { allowed: false, reason: "Record the verification evidence before closing." };
  }
  return { allowed: true, reason: "" };
}

function toDateOnly(date) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"), d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function defaultFindingDueDate(level, from = new Date()) {
  const days = DEFAULT_DUE_DAYS[Number(level)];
  if (!days) throw new RangeError("Finding level must be 1, 2 or 3.");
  const base = typeof from === "string" ? new Date(`${from}T00:00:00`) : new Date(from);
  base.setDate(base.getDate() + days);
  return toDateOnly(base);
}

/** Date the auditee must submit the CAP by: raised date + the CAP period for its level. */
export function capSubmissionDueDate(finding) {
  const days = DEFAULT_CAP_DAYS[Number(finding.level)];
  if (!days || !finding.created_at) return null;
  const base = new Date(finding.created_at);
  if (Number.isNaN(base.getTime())) return null;
  base.setDate(base.getDate() + days);
  return toDateOnly(base);
}

/** The CAP is late while the finding is still waiting for one past its CAP due date. */
export function isCapOverdue(finding, now = new Date()) {
  if (finding.state !== "OPEN") return false;
  const due = capSubmissionDueDate(finding);
  return Boolean(due) && new Date(`${due}T23:59:59.999`).getTime() < now.getTime();
}

export function isFindingOverdue(finding, now = new Date()) {
  if (!finding.due_date || finding.state === "CLOSED") return false;
  const due = new Date(`${finding.due_date}T23:59:59.999`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}

export function daysUntilDue(finding, now = new Date()) {
  if (!finding.due_date) return null;
  const due = new Date(`${finding.due_date}T00:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

/** An audit can only be closed once every finding raised under it is closed. */
export function canCloseAudit(audit, findings) {
  if (audit.status !== "REPORTED") return false;
  return findings.filter((f) => f.audit_id === audit.id).every((f) => f.state === "CLOSED");
}
