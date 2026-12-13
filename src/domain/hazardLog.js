// Domain logic for the Hazard and Threat Log module.
//
// Schema and vocabulary mirror UOA's actual production hazard registers exactly (as
// supplied in "UOA Hazard log 2026 1.xlsx") rather than a generic invented layout:
//   - AVIATION register: ICAO Doc 9859-aligned hazard taxonomy (Hazard No. HA-#, Type of
//     Operation, Activity Area such as FLT/ENG).
//   - HSE register: ISO 17776 / ISO 45001-aligned hazard taxonomy, grouped under 34
//     numbered hazard categories (Hazard No. HH-<category>.<sequence>, e.g. HH-6.03).
// Both registers share one set of tracking fields: hazard description, sources of harm,
// applicability, date registered, target review date, date review completed, status
// (Open/Closed) and remark. This matches CAAT SMS Manual and ICAO Annex 19 / Doc 9859
// expectations for a hazard identification register that is periodically reviewed for
// continued applicability.
//
// Where a specific hazard needs formal Safety Risk Management (SRM) treatment, this
// module supports attaching an optional risk assessment (see the *RiskAssessment
// functions below) matching the organisation's own reference hazard log template:
// Associated Risk (consequence), Existing Mitigation, Current Level of Risk, Further
// Mitigation, Revised Level of Risk, Action By and When. This is intentionally NOT the
// same scoring model as domain/risk.js (which bands occurrence reports as a simple
// likelihood*severity >= threshold into LOW/MEDIUM/HIGH) — the hazard log instead uses a
// fixed, asymmetric 5x5 Severity x Likelihood tolerability matrix that a single score
// threshold cannot express.
//
// The matrix itself is CAAT's own 5x5 risk matrix (CAAT-GM-SMO-SMSCO Rev.00, Table 3 —
// "Example of a safety risk matrix"), giving 4 tolerability bands: Intolerable /
// Unacceptable / Tolerable / Acceptable. This replaced the organisation's original 3-band
// template matrix (Unacceptable / Review / Acceptable) in v7.8, aligning AviCore directly
// with CAAT's guidance material rather than a variant. It must stay in sync with
// supabase/v7_8_caat_risk_matrix.sql (hazard_risk_tolerability_matrix).

export const HAZARD_REGISTERS = Object.freeze(["AVIATION", "HSE"]);

export const HAZARD_REGISTER_LABELS = Object.freeze({
  AVIATION: "Aviation Hazard Log",
  HSE: "HSE Hazard Log (ISO 17776 / ISO 45001)"
});

// The 34 ISO 17776 hazard categories used to build HSE Hazard No.s (HH-<no>.<seq>).
// Mirrors supabase/v7_6_hazard_threat_log.sql (hse_hazard_categories) exactly.
export const HSE_HAZARD_CATEGORIES = Object.freeze([
  { no: 1, name: "Hydrocarbons" },
  { no: 2, name: "Refined Hydrocarbons" },
  { no: 3, name: "Other flammable materials" },
  { no: 4, name: "Explosives" },
  { no: 5, name: "Pressure Hazards" },
  { no: 6, name: "Differences in height" },
  { no: 7, name: "Objects under induced stress" },
  { no: 8, name: "Dynamic situation hazards" },
  { no: 9, name: "Environmental Hazards" },
  { no: 10, name: "Hot surfaces" },
  { no: 11, name: "Hot fluids" },
  { no: 12, name: "Cold surfaces" },
  { no: 13, name: "Cold fluids" },
  { no: 14, name: "Open flame" },
  { no: 15, name: "Electricity" },
  { no: 16, name: "Electromagnetic radiation" },
  { no: 17, name: "Ionising radiation - open source" },
  { no: 18, name: "Ionising radiation - closed source" },
  { no: 19, name: "Asphyxiates" },
  { no: 20, name: "Toxic gas" },
  { no: 21, name: "Toxic liquid" },
  { no: 22, name: "Toxic solid" },
  { no: 23, name: "Corrosive substances" },
  { no: 24, name: "Biological hazards" },
  { no: 25, name: "Ergonomic hazards" },
  { no: 26, name: "Psychological hazards" },
  { no: 27, name: "Security-related Hazards" },
  { no: 28, name: "Use of Natural Resources" },
  { no: 29, name: "Medical" },
  { no: 30, name: "Noise" },
  { no: 31, name: "Entrapment" },
  { no: 32, name: "Social Factors" },
  { no: 33, name: "Leadership" },
  { no: 34, name: "Culture" }
]);

export function hseCategoryName(no) {
  return HSE_HAZARD_CATEGORIES.find((c) => c.no === Number(no))?.name || "";
}

export const HAZARD_STATUSES = Object.freeze(["OPEN", "CLOSED"]);

/**
 * A hazard is due for review once target_review_date has passed and it has not yet had
 * its review completed and is still Open. Matches the "Target Date Review" /
 * "Date Review Completed" pattern already used in the real register.
 */
export function isHazardReviewOverdue(hazard, now = new Date()) {
  if (!hazard.target_review_date || hazard.status === "CLOSED") return false;
  if (hazard.date_review_completed) return false;
  const due = new Date(`${hazard.target_review_date}T23:59:59.999`);
  return !Number.isNaN(due.getTime()) && due.getTime() < now.getTime();
}

// --- Optional per-hazard risk assessment (SRM treatment) -------------------------------

// Severity scale (organisation reference template).
export const SEVERITY_SCALE = Object.freeze([
  { value: 5, label: "Catastrophic", meaning: "Results in an accident, death or equipment destroyed" },
  { value: 4, label: "Hazardous", meaning: "Serious injury or major equipment damage" },
  { value: 3, label: "Major", meaning: "Serious incident or injury" },
  { value: 2, label: "Minor", meaning: "Results in a minor incident" },
  { value: 1, label: "Negligible", meaning: "Nuisance of little consequence" }
]);

// Likelihood scale (organisation reference template).
export const LIKELIHOOD_SCALE = Object.freeze([
  { value: 5, label: "Frequent", meaning: "Likely to occur many times (has occurred frequently)" },
  { value: 4, label: "Occasional", meaning: "Likely to occur sometimes (has occurred infrequently)" },
  { value: 3, label: "Remote", meaning: "Unlikely to occur but possible (has occurred rarely)" },
  { value: 2, label: "Improbable", meaning: "Very unlikely to occur (not known to have occurred)" },
  { value: 1, label: "Extremely Improbable", meaning: "Almost inconceivable that the event will occur" }
]);

export function severityLabel(value) {
  return SEVERITY_SCALE.find((s) => s.value === Number(value))?.label || "";
}

export function likelihoodLabel(value) {
  return LIKELIHOOD_SCALE.find((l) => l.value === Number(value))?.label || "";
}

// Tolerability matrix: Likelihood (row) x Severity (col, 5=Catastrophic/A ..
// 1=Negligible/E) -> Intolerable / Unacceptable / Tolerable / Acceptable. Mirrors CAAT-GM-
// SMO-SMSCO Rev.00, Table 3 exactly. Must match supabase/v7_8_caat_risk_matrix.sql
// (hazard_risk_tolerability_matrix) exactly.
const TOLERABILITY_MATRIX = Object.freeze({
  5: { 5: "INTOLERABLE", 4: "INTOLERABLE", 3: "INTOLERABLE", 2: "TOLERABLE", 1: "TOLERABLE" },
  4: { 5: "UNACCEPTABLE", 4: "UNACCEPTABLE", 3: "TOLERABLE", 2: "TOLERABLE", 1: "TOLERABLE" },
  3: { 5: "UNACCEPTABLE", 4: "TOLERABLE", 3: "TOLERABLE", 2: "TOLERABLE", 1: "ACCEPTABLE" },
  2: { 5: "TOLERABLE", 4: "TOLERABLE", 3: "TOLERABLE", 2: "ACCEPTABLE", 1: "ACCEPTABLE" },
  1: { 5: "TOLERABLE", 4: "ACCEPTABLE", 3: "ACCEPTABLE", 2: "ACCEPTABLE", 1: "ACCEPTABLE" }
});

export const TOLERABILITY_LABELS = Object.freeze({
  INTOLERABLE: "Intolerable",
  UNACCEPTABLE: "Unacceptable",
  TOLERABLE: "Tolerable",
  ACCEPTABLE: "Acceptable"
});

export function assessHazardTolerability(likelihood, severity) {
  const l = Number(likelihood), s = Number(severity);
  if (!Number.isInteger(l) || !Number.isInteger(s) || l < 1 || l > 5 || s < 1 || s > 5) {
    throw new RangeError("likelihood and severity must each be an integer from 1 to 5.");
  }
  const tolerability = TOLERABILITY_MATRIX[l][s];
  return { score: l * s, tolerability };
}

export function assessCurrentHazardRisk(likelihood, severity) {
  return assessHazardTolerability(likelihood, severity);
}

export function assessRevisedHazardRisk(likelihood, severity) {
  if (likelihood == null || severity == null || likelihood === "" || severity === "") {
    return null;
  }
  return assessHazardTolerability(likelihood, severity);
}

/**
 * A risk assessment whose live tolerability (revised if assessed, otherwise current) is
 * TOLERABLE, UNACCEPTABLE or INTOLERABLE requires documented risk acceptance before the
 * parent hazard can be closed — only ACCEPTABLE closes freely. Matches the database
 * trigger enforce_hazard_log_closure_acceptance() in v7_8_caat_risk_matrix.sql.
 */
export function requiresRiskAcceptance(assessment) {
  if (!assessment) return false;
  const tolerability = assessment.revised_tolerability || assessment.current_tolerability;
  return tolerability === "TOLERABLE" || tolerability === "UNACCEPTABLE" || tolerability === "INTOLERABLE";
}

export function canCloseHazard(hazard, assessment) {
  if (!requiresRiskAcceptance(assessment)) return true;
  return Boolean(assessment.accepted_by || assessment.accepted_at);
}
