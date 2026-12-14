// Domain logic for the Risk Assessment module (formal Safety Risk Management).
//
// An assessment covers one operation, change or activity. It lists risk items
// (hazard -> consequence), each scored three times on the CAAT 5x5 matrix already used
// by the Hazard Log (src/domain/hazardLog.js):
//   initial  - with no controls
//   current  - with the existing controls in place
//   target   - expected once the planned mitigations are effective
// Mitigations are assigned to a responsible person, implemented, then verified.
//
// Assessment workflow (must match supabase/v7_11_risk_assessment.sql):
//   DRAFT -> MITIGATION -> VERIFICATION -> PENDING_APPROVAL -> APPROVED
//   PENDING_APPROVAL -> MITIGATION   (approver sends it back, reason required)
//   APPROVED -> MITIGATION           (periodic review: opens revision + 1)

import { assessHazardTolerability, TOLERABILITY_LABELS } from "./hazardLog.js";

export { TOLERABILITY_LABELS };

export const ASSESSMENT_STATUSES = Object.freeze(["DRAFT", "MITIGATION", "VERIFICATION", "PENDING_APPROVAL", "APPROVED"]);

export const ASSESSMENT_STATUS_LABELS = Object.freeze({
  DRAFT: "Draft",
  MITIGATION: "Mitigation in progress",
  VERIFICATION: "Verification",
  PENDING_APPROVAL: "Awaiting approval",
  APPROVED: "Approved"
});

const ASSESSMENT_TRANSITIONS = Object.freeze({
  DRAFT: ["MITIGATION"],
  MITIGATION: ["VERIFICATION"],
  VERIFICATION: ["PENDING_APPROVAL", "MITIGATION"],
  PENDING_APPROVAL: ["APPROVED", "MITIGATION"],
  APPROVED: ["MITIGATION"]
});

export const MITIGATION_STATUSES = Object.freeze(["OPEN", "IMPLEMENTED", "EFFECTIVE", "NOT_EFFECTIVE"]);

export const MITIGATION_STATUS_LABELS = Object.freeze({
  OPEN: "Open",
  IMPLEMENTED: "Implemented — awaiting verification",
  EFFECTIVE: "Verified effective",
  NOT_EFFECTIVE: "Verified not effective"
});

const MITIGATION_TRANSITIONS = Object.freeze({
  OPEN: ["IMPLEMENTED"],
  IMPLEMENTED: ["EFFECTIVE", "NOT_EFFECTIVE"],
  NOT_EFFECTIVE: ["IMPLEMENTED"],
  EFFECTIVE: []
});

export const MANAGER_ROLES = Object.freeze(["admin", "safety_manager"]);

const TOLERABILITY_RANK = Object.freeze({ ACCEPTABLE: 1, TOLERABLE: 2, UNACCEPTABLE: 3, INTOLERABLE: 4 });

export function isRiskManager(role) {
  return MANAGER_ROLES.includes(String(role || "").trim().toLowerCase());
}

export function canAssessmentTransition(from, to) {
  return Boolean(ASSESSMENT_TRANSITIONS[from]?.includes(to));
}

export function canMitigationTransition(from, to) {
  return Boolean(MITIGATION_TRANSITIONS[from]?.includes(to));
}

/** Scores one stage of a risk item; returns null when the stage is not scored yet. */
export function scoreStage(item, stage) {
  const l = item?.[`${stage}_likelihood`], s = item?.[`${stage}_severity`];
  if (l == null || s == null || l === "" || s === "") return null;
  return assessHazardTolerability(l, s);
}

/** The worst (highest) tolerability across items for one stage, as RiskPlus "Highest ... Risk". */
export function highestRisk(items, stage) {
  let worst = null;
  for (const item of items || []) {
    const scored = scoreStage(item, stage);
    if (!scored) continue;
    if (!worst || TOLERABILITY_RANK[scored.tolerability] > TOLERABILITY_RANK[worst.tolerability]
      || (scored.tolerability === worst.tolerability && scored.score > worst.score)) worst = scored;
  }
  return worst;
}

/** A risk item needs mitigation unless its current risk is already Acceptable. */
export function itemNeedsMitigation(item) {
  const current = scoreStage(item, "current");
  return !current || current.tolerability !== "ACCEPTABLE";
}

function text(value) {
  return String(value ?? "").trim();
}

/**
 * Checks whether the assessment may move to `to`. `items` carry their `mitigations`.
 * Returns { allowed, reason }.
 */
export function checkAssessmentTransition({ assessment, items, to, role, userId, input = {} }) {
  if (!canAssessmentTransition(assessment.status, to)) {
    return { allowed: false, reason: `Cannot move an assessment from ${assessment.status} to ${to}.` };
  }
  const manager = isRiskManager(role);
  const owner = Boolean(userId) && assessment.risk_owner_id === userId;
  const mitigations = (items || []).flatMap((i) => i.mitigations || []);

  if (to === "APPROVED") {
    if (!manager && !owner) return { allowed: false, reason: "Only the risk owner or a safety manager can approve." };
  } else if (!manager) {
    return { allowed: false, reason: "Only a safety manager or admin can move the assessment." };
  }

  if (assessment.status === "DRAFT" && to === "MITIGATION") {
    if (!(items || []).length) return { allowed: false, reason: "Add at least one risk item." };
    const unscored = items.find((i) => !scoreStage(i, "initial") || !scoreStage(i, "current"));
    if (unscored) return { allowed: false, reason: "Every risk item needs an initial and current risk score." };
    const unmitigated = items.find((i) => itemNeedsMitigation(i) && !(i.mitigations || []).length);
    if (unmitigated) return { allowed: false, reason: "Every risk item that is not Acceptable needs at least one mitigation." };
    if (!assessment.risk_owner_id) return { allowed: false, reason: "Assign a risk owner." };
  }

  if (to === "VERIFICATION" && mitigations.some((m) => m.status === "OPEN")) {
    return { allowed: false, reason: "All mitigations must be implemented first." };
  }

  if (to === "PENDING_APPROVAL") {
    if (mitigations.some((m) => m.status !== "EFFECTIVE")) {
      return { allowed: false, reason: "All mitigations must be verified effective." };
    }
    if ((items || []).some((i) => !scoreStage(i, "target"))) {
      return { allowed: false, reason: "Every risk item needs a target risk score." };
    }
  }

  if (to === "APPROVED") {
    const target = highestRisk(items, "target");
    if (target && (target.tolerability === "UNACCEPTABLE" || target.tolerability === "INTOLERABLE")) {
      return { allowed: false, reason: `Target risk is still ${TOLERABILITY_LABELS[target.tolerability]}: it cannot be approved.` };
    }
    if (target?.tolerability === "TOLERABLE" && !text(input.approval_note)) {
      return { allowed: false, reason: "Tolerable residual risk needs a documented acceptance note." };
    }
    if (!input.review_date) return { allowed: false, reason: "Set the next review date." };
  }

  if (to === "MITIGATION" && ["PENDING_APPROVAL", "VERIFICATION"].includes(assessment.status) && !text(input.comment)) {
    return { allowed: false, reason: "Give a reason for sending the assessment back." };
  }

  return { allowed: true, reason: "" };
}

/** Whether this user may move the mitigation to `to`. */
export function checkMitigationTransition({ mitigation, to, role, userId, assessmentStatus, input = {} }) {
  if (!canMitigationTransition(mitigation.status, to)) {
    return { allowed: false, reason: `Cannot move a mitigation from ${mitigation.status} to ${to}.` };
  }
  if (!["MITIGATION", "VERIFICATION"].includes(assessmentStatus)) {
    return { allowed: false, reason: "Mitigations can only be updated while the assessment is in mitigation or verification." };
  }
  const manager = isRiskManager(role);
  const responsible = Boolean(userId) && mitigation.responsible_id === userId;
  if (to === "IMPLEMENTED") {
    if (!manager && !responsible) return { allowed: false, reason: "Only the responsible person can report implementation." };
    if (!text(input.response)) return { allowed: false, reason: "Describe what was implemented." };
  } else {
    if (!manager) return { allowed: false, reason: "Only a safety manager or admin can verify a mitigation." };
    if (!text(input.verification_note)) return { allowed: false, reason: "Record the verification evidence." };
  }
  return { allowed: true, reason: "" };
}

export function isReviewOverdue(assessment, now = new Date()) {
  if (assessment.status !== "APPROVED" || !assessment.review_date) return false;
  const due = new Date(`${assessment.review_date}T23:59:59.999`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}

export function isMitigationOverdue(mitigation, now = new Date()) {
  if (!mitigation.due_date || mitigation.status === "EFFECTIVE" || mitigation.status === "IMPLEMENTED") return false;
  const due = new Date(`${mitigation.due_date}T23:59:59.999`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}
