// Domain logic for the Investigation module.
//
// A report the Gate Keeper sends to INVESTIGATION gets one investigation case. The case
// has a lead investigator, a due date and a status:
//
//   OPEN -> IN_PROGRESS -> PENDING_REVIEW -> COMPLETED
//                ^               |
//                +---- returned -+   (the reviewer sends it back with a comment)
//
// The investigation records what happened (immediate cause), why (root cause and
// contributing factors, tagged with categories) and what should change (recommendations).
// Each recommendation is accepted or rejected by a safety manager; an accepted one becomes
// a corrective action (capa_actions) on the report. The case can only be completed once
// every recommendation is decided, and completing it moves the report to CAPA.
//
// The same rules are enforced in the database by supabase/v7_15_investigation.sql and
// must stay in sync with it.

export const INVESTIGATION_STATUSES = Object.freeze(["OPEN", "IN_PROGRESS", "PENDING_REVIEW", "COMPLETED"]);

export const INVESTIGATION_STATUS_LABELS = Object.freeze({
  OPEN: "Open — not started",
  IN_PROGRESS: "In progress",
  PENDING_REVIEW: "Pending review",
  COMPLETED: "Completed"
});

const TRANSITIONS = Object.freeze({
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["PENDING_REVIEW"],
  PENDING_REVIEW: ["COMPLETED", "IN_PROGRESS"],
  COMPLETED: []
});

export const MANAGER_ROLES = Object.freeze(["admin", "safety_manager"]);
export const INVESTIGATOR_ROLES = Object.freeze(["admin", "safety_manager", "investigator"]);

export const METHODS = Object.freeze({
  MEDA: "MEDA (Maintenance Error Decision Aid)",
  FIVE_WHYS: "5 Whys",
  FISHBONE: "Fishbone (Ishikawa)",
  HFACS: "HFACS (Human Factors Analysis)",
  TEM: "Threat & Error Management",
  OTHER: "Other"
});

// Contributing factor categories (MEDA categories plus external conditions).
export const FACTOR_CATEGORIES = Object.freeze({
  INFORMATION: "Information (manuals, procedures, data)",
  EQUIPMENT: "Equipment, tools and safety equipment",
  AIRCRAFT_DESIGN: "Aircraft design, configuration and parts",
  TASK: "The job or task",
  KNOWLEDGE: "Technical knowledge and skills",
  INDIVIDUAL: "Individual factors (fatigue, stress, health)",
  ENVIRONMENT: "Environment and facilities",
  WEATHER: "Weather and external conditions",
  ORGANISATION: "Organisational factors",
  SUPERVISION: "Leadership and supervision",
  COMMUNICATION: "Communication"
});

export const RECOMMENDATION_STATUSES = Object.freeze(["PROPOSED", "ACCEPTED", "REJECTED"]);
export const RECOMMENDATION_STATUS_LABELS = Object.freeze({
  PROPOSED: "Proposed",
  ACCEPTED: "Accepted — corrective action raised",
  REJECTED: "Rejected"
});

// Days given to complete an investigation when none is chosen.
export const DEFAULT_DUE_DAYS = 30;
// Warn the lead this many hours before the due date (the previous system used 72 and 24).
export const DUE_WARNING_HOURS = Object.freeze([72, 24]);

const norm = (role) => String(role || "").toLowerCase();
const filled = (value) => String(value ?? "").trim().length > 0;

export const isManager = (role) => MANAGER_ROLES.includes(norm(role));
export const isInvestigatorRole = (role) => INVESTIGATOR_ROLES.includes(norm(role));

export function canInvestigationTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

/** What still has to be filled in before the case can go for review. */
export function reviewReadinessIssues(investigation, recommendations = []) {
  const issues = [];
  if (!investigation.lead_investigator_id) issues.push("Assign a lead investigator.");
  if (!filled(investigation.immediate_cause)) issues.push("Describe the immediate cause.");
  if (!filled(investigation.root_cause)) issues.push("Record the root cause.");
  if (!Array.isArray(investigation.factor_categories) || investigation.factor_categories.length === 0) {
    issues.push("Tag at least one contributing factor category.");
  }
  if (recommendations.length === 0 && !filled(investigation.no_recommendation_reason)) {
    issues.push("Add a recommendation, or explain why none is needed.");
  }
  return issues;
}

/**
 * Check one status change. `actor` is { id, role }. Returns { ok, reason }.
 * Leads move their own case forward; only a manager reviews it.
 */
export function checkInvestigationTransition(investigation, to, actor, { recommendations = [], comment = "" } = {}) {
  const from = investigation.status;
  if (!canInvestigationTransition(from, to)) return { ok: false, reason: `Cannot move from ${from} to ${to}.` };
  const manager = isManager(actor?.role);
  const isLead = Boolean(actor?.id) && actor.id === investigation.lead_investigator_id;

  if (from === "OPEN" || from === "IN_PROGRESS") {
    if (!manager && !isLead) return { ok: false, reason: "Only the lead investigator or a safety manager can do this." };
    if (to === "PENDING_REVIEW") {
      const issues = reviewReadinessIssues(investigation, recommendations);
      if (issues.length) return { ok: false, reason: issues.join(" ") };
    }
    return { ok: true };
  }

  // PENDING_REVIEW -> COMPLETED / IN_PROGRESS
  if (!manager) return { ok: false, reason: "Only a safety manager can review an investigation." };
  if (to === "IN_PROGRESS" && !filled(comment)) return { ok: false, reason: "Say what needs more work before returning it." };
  if (to === "COMPLETED" && recommendations.some((r) => r.status === "PROPOSED")) {
    return { ok: false, reason: "Accept or reject every recommendation first." };
  }
  return { ok: true };
}

/** The case content can only be edited while it is being worked on, by the lead or a manager. */
export function canEditInvestigation(investigation, actor) {
  if (!["OPEN", "IN_PROGRESS"].includes(investigation.status)) return false;
  return isManager(actor?.role) || (Boolean(actor?.id) && actor.id === investigation.lead_investigator_id);
}

/** Accepting or rejecting a recommendation is a manager decision, before the case is completed. */
export function checkRecommendationDecision(recommendation, to, actor, investigationStatus) {
  if (!isManager(actor?.role)) return { ok: false, reason: "Only a safety manager can decide on recommendations." };
  if (investigationStatus === "COMPLETED") return { ok: false, reason: "The investigation is already completed." };
  if (recommendation.status !== "PROPOSED") return { ok: false, reason: "This recommendation has already been decided." };
  if (!["ACCEPTED", "REJECTED"].includes(to)) return { ok: false, reason: "Choose accept or reject." };
  if (to === "ACCEPTED" && !recommendation.owner_id) return { ok: false, reason: "Assign an owner before accepting." };
  if (to === "ACCEPTED" && !recommendation.due_date) return { ok: false, reason: "Set a due date before accepting." };
  return { ok: true };
}

function dateOnly(date) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0"), d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function defaultInvestigationDueDate(from = new Date()) {
  const base = typeof from === "string" ? new Date(`${from}T00:00:00`) : new Date(from);
  base.setDate(base.getDate() + DEFAULT_DUE_DAYS);
  return dateOnly(base);
}

/**
 * Due-date state for an open case: "overdue", "due24" (within 24 h), "due72" (within 72 h)
 * or "ok". Completed cases and cases without a due date are "none".
 */
export function dueState(investigation, now = new Date()) {
  if (!investigation.due_date || investigation.status === "COMPLETED") return "none";
  const end = new Date(`${investigation.due_date}T23:59:59.999`);
  if (Number.isNaN(end.getTime())) return "none";
  const hours = (end.getTime() - now.getTime()) / 3600000;
  if (hours < 0) return "overdue";
  if (hours <= DUE_WARNING_HOURS[1]) return "due24";
  if (hours <= DUE_WARNING_HOURS[0]) return "due72";
  return "ok";
}
