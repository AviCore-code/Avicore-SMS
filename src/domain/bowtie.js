// Domain logic for Bow Tie analysis.
//
// A bow tie centres on one top event (the moment control of a hazard is lost):
//   threats -> preventive barriers -> TOP EVENT -> recovery barriers -> consequences
// Each barrier has an owner and an effectiveness rating, and its real-world performance
// is recorded from safety reports (the barrier worked, or it failed). That gives the
// barrier-health view used to decide where to strengthen defences.
//
// Links to other modules: the hazard (hazard_threat_log), the risk assessment that the
// bow tie supports (risk_assessments), and safety reports (barrier performance events).
//
// Workflow (must match supabase/v7_13_bowtie.sql):
//   DRAFT -> ACTIVE              (complete diagram, owner and review date)
//   ACTIVE -> DRAFT              (revise; reason required)
//   DRAFT / ACTIVE -> ARCHIVED   (reason required)
//   ARCHIVED -> DRAFT            (reinstate; reason required)

export const BOWTIE_STATUSES = Object.freeze(["DRAFT", "ACTIVE", "ARCHIVED"]);
export const BOWTIE_STATUS_LABELS = Object.freeze({ DRAFT: "Draft", ACTIVE: "Active", ARCHIVED: "Archived" });

const BOWTIE_TRANSITIONS = Object.freeze({
  DRAFT: ["ACTIVE", "ARCHIVED"],
  ACTIVE: ["DRAFT", "ARCHIVED"],
  ARCHIVED: ["DRAFT"]
});

export const PROCESSES = Object.freeze({
  FLIGHT_OPS: "Flight Operations",
  ENGINEERING: "Engineering & Maintenance",
  GROUND_OPS: "Ground Operations",
  HSE: "Health, Safety & Environment",
  SECURITY: "Aviation Security"
});

export const BARRIER_TYPES = Object.freeze({
  HARDWARE: "Hardware / design",
  AUTOMATION: "Automation / system",
  PROCEDURE: "Procedure",
  HUMAN: "Human action / training",
  ORGANISATIONAL: "Organisational"
});

// Top events (undesirable events) in use in the operator's previous system (iQSMS,
// 2026-12-14), offered as suggestions; any other wording is allowed.
export const TOP_EVENT_SUGGESTIONS = Object.freeze([
  "Bird or animal strike the aircraft / insect nesting in an aircraft part or system",
  "Close proximity to other object leading to aircraft damage",
  "Close proximity to an engine-started helicopter (rotor, blade)",
  "Crew action deviates from company standards, procedure or regulatory requirement",
  "Encountering an HSE situation with threat of harm or injury to an individual",
  "Engineering action deviates from company standards, procedure or regulatory requirement",
  "Fire, explosion",
  "Helicopter deviates from intended safe flight path",
  "Helicopter deviates from safe flight path (loss of aircraft stability due to low visibility)",
  "Helicopter deviates from safe flight path (loss of aircraft stability)",
  "Helicopter deviates from safe flight path (unstabilised approach)",
  "Ignition",
  "Inadequate or miscommunication during boarding",
  "Loss of control of overhead equipment",
  "Payload planning miscalculated or mismanaged",
  "Planning and recording deviates from company standard, procedure or regulatory requirement",
  "Release of an unairworthy aircraft to service",
  "Unauthorised access to aircraft"
]);

export const EFFECTIVENESS = Object.freeze(["NOT_ASSESSED", "EFFECTIVE", "PARTIAL", "INEFFECTIVE"]);
export const EFFECTIVENESS_LABELS = Object.freeze({
  NOT_ASSESSED: "Not assessed",
  EFFECTIVE: "Effective",
  PARTIAL: "Partially effective",
  INEFFECTIVE: "Ineffective"
});

export const MANAGER_ROLES = Object.freeze(["admin", "safety_manager"]);
// Who may record that a barrier worked or failed in an event (from a report).
export const EVENT_ROLES = Object.freeze(["admin", "safety_manager", "investigator"]);

function normRole(role) {
  return String(role || "").trim().toLowerCase();
}

export function isBowtieManager(role) {
  return MANAGER_ROLES.includes(normRole(role));
}

export function canRecordBarrierEvent(role) {
  return EVENT_ROLES.includes(normRole(role));
}

export function canBowtieTransition(from, to) {
  return Boolean(BOWTIE_TRANSITIONS[from]?.includes(to));
}

function text(value) {
  return String(value ?? "").trim();
}

/** Missing pieces that stop a bow tie from going active, in reading order. */
export function completenessIssues(bowtie, { threats, consequences, barriers }) {
  const issues = [];
  if (!text(bowtie.hazard)) issues.push("Name the hazard.");
  if (!text(bowtie.top_event)) issues.push("Describe the top event.");
  if (!(threats || []).length) issues.push("Add at least one threat.");
  if (!(consequences || []).length) issues.push("Add at least one consequence.");
  for (const t of threats || []) {
    if (!(barriers || []).some((b) => b.side === "PREVENTIVE" && b.threat_id === t.id)) {
      issues.push(`Threat "${t.description}" has no preventive barrier.`);
    }
  }
  for (const c of consequences || []) {
    if (!(barriers || []).some((b) => b.side === "RECOVERY" && b.consequence_id === c.id)) {
      issues.push(`Consequence "${c.description}" has no recovery barrier.`);
    }
  }
  return issues;
}

/** Checks whether the bow tie may move to `to`. Returns { allowed, reason }. */
export function checkBowtieTransition({ bowtie, threats, consequences, barriers, to, role, input = {} }) {
  if (!canBowtieTransition(bowtie.status, to)) {
    return { allowed: false, reason: `Cannot move a bow tie from ${bowtie.status} to ${to}.` };
  }
  if (!isBowtieManager(role)) return { allowed: false, reason: "Only a safety manager or admin can change a bow tie." };
  if (to === "ACTIVE") {
    const issues = completenessIssues(bowtie, { threats, consequences, barriers });
    if (issues.length) return { allowed: false, reason: issues[0] };
    if (!bowtie.owner_id) return { allowed: false, reason: "Assign an owner." };
    if (!(input.review_date || bowtie.review_date)) return { allowed: false, reason: "Set the next review date." };
  } else if (!text(input.comment)) {
    return { allowed: false, reason: "Give a reason." };
  }
  return { allowed: true, reason: "" };
}

/** Whether this user may rate a barrier's effectiveness now. */
export function checkBarrierAssessment({ barrier, bowtie, role, userId, input = {} }) {
  if (bowtie.status !== "ACTIVE") return { allowed: false, reason: "Barriers are assessed on an active bow tie." };
  const owner = Boolean(userId) && barrier.owner_id === userId;
  if (!isBowtieManager(role) && !owner) return { allowed: false, reason: "Only the barrier owner or a safety manager can assess this barrier." };
  if (!EFFECTIVENESS.includes(input.effectiveness) || input.effectiveness === "NOT_ASSESSED") {
    return { allowed: false, reason: "Choose an effectiveness rating." };
  }
  if (!text(input.assessment_note)) return { allowed: false, reason: "Record the evidence for this rating." };
  return { allowed: true, reason: "" };
}

/** How a barrier performed in recorded events: { worked, failed, total, failureRate }. */
export function barrierPerformance(events) {
  const worked = (events || []).filter((e) => e.outcome === "WORKED").length;
  const failed = (events || []).filter((e) => e.outcome === "FAILED").length;
  const total = worked + failed;
  return { worked, failed, total, failureRate: total ? failed / total : 0 };
}

// A barrier needs attention when it is rated ineffective, or when at least two recorded
// events exist and half or more of them were failures.
export const FAILURE_RATE_LIMIT = 0.5;

export function barrierHealth(barrier, events) {
  const perf = barrierPerformance(events);
  if (barrier.effectiveness === "INEFFECTIVE") return { level: "DEGRADED", reason: "Rated ineffective" };
  if (perf.total >= 2 && perf.failureRate >= FAILURE_RATE_LIMIT) {
    return { level: "DEGRADED", reason: `Failed in ${perf.failed} of ${perf.total} recorded events` };
  }
  if (barrier.effectiveness === "PARTIAL" || perf.failed > 0) return { level: "WEAK", reason: barrier.effectiveness === "PARTIAL" ? "Rated partially effective" : `Failed in ${perf.failed} recorded event${perf.failed > 1 ? "s" : ""}` };
  if (barrier.effectiveness === "NOT_ASSESSED") return { level: "UNKNOWN", reason: "Not assessed yet" };
  return { level: "HEALTHY", reason: "Effective" };
}

/**
 * A threat or consequence is unprotected when none of its barriers is healthy
 * (all are degraded, weak or unknown). Returns the ids of such lines.
 */
export function weakLines({ threats, consequences, barriers, eventsByBarrier = {} }) {
  const healthy = (b) => barrierHealth(b, eventsByBarrier[b.id]).level === "HEALTHY";
  const lines = [];
  for (const t of threats || []) {
    const own = (barriers || []).filter((b) => b.side === "PREVENTIVE" && b.threat_id === t.id);
    if (!own.some(healthy)) lines.push(t.id);
  }
  for (const c of consequences || []) {
    const own = (barriers || []).filter((b) => b.side === "RECOVERY" && b.consequence_id === c.id);
    if (!own.some(healthy)) lines.push(c.id);
  }
  return lines;
}

export function isReviewDue(bowtie, now = new Date()) {
  if (bowtie.status !== "ACTIVE" || !bowtie.review_date) return false;
  const due = new Date(`${bowtie.review_date}T23:59:59.999`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}
