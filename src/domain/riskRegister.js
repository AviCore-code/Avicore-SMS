// Risk Register: the Hazard Log grouped the way iQSMS groups its register, with
// each hazard's undesirable event, owner and its avoidance (preventive) and
// recovery controls. Same rules in supabase/v7_20_risk_register.sql.
import { barrierHealth } from "./bowtie.js";

export const REGISTER_GROUPS = Object.freeze({
  FLIGHT_OPS: { label: "Flight Ops", register: "AVIATION" },
  GROUND_OPS: { label: "Ground Ops", register: "AVIATION" },
  ENGINEERING: { label: "Engineering & Maintenance", register: "AVIATION" },
  GENERAL_HSE: { label: "General HSE", register: "HSE" },
  ENVIRONMENT: { label: "Environment Aspect", register: "HSE" },
  RISK_OPPORTUNITY: { label: "Risk & Opportunities", register: null }
});

export const CONTROL_KINDS = Object.freeze({ PREVENTIVE: "Avoidance (preventive)", RECOVERY: "Recovery" });

export const CONTROL_EFFECTIVENESS = Object.freeze({
  NOT_ASSESSED: "Not assessed",
  EFFECTIVE: "Effective",
  PARTIAL: "Partially effective",
  INEFFECTIVE: "Ineffective"
});

export const REGISTER_EDITOR_ROLES = Object.freeze(["admin", "safety_manager", "gate_keeper"]);

export function isRegisterEditor(role) {
  return REGISTER_EDITOR_ROLES.includes(String(role || "").toLowerCase());
}

/** Groups that fit a register; Risk & Opportunities fits both. */
export function groupsForRegister(register) {
  return Object.entries(REGISTER_GROUPS)
    .filter(([, g]) => !g.register || g.register === register)
    .map(([key, g]) => ({ key, label: g.label }));
}

export function groupFitsRegister(group, register) {
  const g = REGISTER_GROUPS[group];
  return Boolean(g) && (!g.register || g.register === register);
}

export function defaultGroup(register) {
  return register === "HSE" ? "GENERAL_HSE" : "FLIGHT_OPS";
}

export function controlProblems(input) {
  const problems = [];
  if (!CONTROL_KINDS[input?.kind]) problems.push("Choose avoidance or recovery.");
  if (!String(input?.description || "").trim()) problems.push("Describe the control.");
  return problems;
}

/** Rating a control needs evidence, as with bow tie barriers. */
export function ratingProblems(input) {
  const problems = [];
  if (!CONTROL_EFFECTIVENESS[input?.effectiveness] || input.effectiveness === "NOT_ASSESSED") problems.push("Choose how effective the control is.");
  if (!String(input?.effectiveness_note || "").trim()) problems.push("Record the evidence for the rating.");
  return problems;
}

export function canRateControl(control, role, userId) {
  return isRegisterEditor(role) || (Boolean(userId) && control?.owner_id === userId);
}

/**
 * Health of a hazard's controls: counts per side, and whether a side has no
 * effective control (a gap). A hazard with no controls at all is a gap on both sides.
 */
export function controlCoverage(controls) {
  const sides = { PREVENTIVE: { total: 0, effective: 0, weak: 0 }, RECOVERY: { total: 0, effective: 0, weak: 0 } };
  for (const c of controls || []) {
    const side = sides[c.kind];
    if (!side) continue;
    side.total += 1;
    const level = barrierHealth({ effectiveness: c.effectiveness || "NOT_ASSESSED" }, []).level;
    if (level === "HEALTHY") side.effective += 1;
    if (level === "DEGRADED" || level === "WEAK") side.weak += 1;
  }
  return {
    ...sides,
    gaps: Object.entries(sides).filter(([, s]) => s.effective === 0).map(([k]) => k),
    weak: sides.PREVENTIVE.weak + sides.RECOVERY.weak
  };
}

/** Count hazards per group, with how many are open, high risk or have control gaps. */
export function groupSummary(hazards, controlsByHazard = {}) {
  const out = Object.fromEntries(Object.keys(REGISTER_GROUPS).map((k) => [k, { open: 0, highRisk: 0, gaps: 0 }]));
  for (const h of hazards || []) {
    const g = out[h.register_group];
    if (!g || h.status === "CLOSED") continue;
    g.open += 1;
    const ra = Array.isArray(h.hazard_risk_assessment) ? h.hazard_risk_assessment[0] : h.hazard_risk_assessment;
    const live = ra?.revised_tolerability || ra?.current_tolerability;
    if (live === "INTOLERABLE" || live === "UNACCEPTABLE") g.highRisk += 1;
    if (controlCoverage(controlsByHazard[h.id]).gaps.length) g.gaps += 1;
  }
  return out;
}
