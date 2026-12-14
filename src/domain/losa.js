// LOSA (Line Operations Safety Audit) observations: Threat and Error Management
// recorded by a trained observer on a normal flight (ICAO Doc 9803), not after an
// incident. Observations are de-identified: no crew names, and each observer sees
// only their own; the safety office (admin, safety_manager) analyses all of them.
// The same rules are enforced by supabase/v7_21_losa.sql.
import { COUNTERMEASURES, TEM_ITEM_KINDS, emptyTem, hasTemContent, normalizeTem, summarizeTem, validateTem } from "./tem.js";

export const LOSA_ANALYST_ROLES = Object.freeze(["admin", "safety_manager"]);

export function isLosaAnalyst(role) {
  return LOSA_ANALYST_ROLES.includes(String(role || "").toLowerCase());
}

export const FLIGHT_PHASES = Object.freeze({
  PRE_DEPARTURE: "Pre-departure / planning",
  START_TAKEOFF: "Start-up, taxi and take-off",
  CLIMB_CRUISE: "Climb and cruise",
  DESCENT_APPROACH: "Descent and approach",
  LANDING: "Landing (helideck / airfield)",
  TURNAROUND: "Rotors-running turnaround / shutdown"
});

export const OPERATION_TYPES = Object.freeze({
  CREW_CHANGE: "Offshore crew change",
  CARGO: "Offshore cargo / utility",
  MEDEVAC_SAR: "Medevac / SAR",
  TRAINING: "Training / check flight",
  FERRY: "Ferry / positioning",
  OTHER: "Other"
});

// The LOSA behavioural marker scale, applied to the same countermeasures the TEM
// record uses, so observed crew performance and reported countermeasures line up.
export const CRM_RATINGS = Object.freeze({
  1: "Poor",
  2: "Marginal",
  3: "Good",
  4: "Outstanding"
});

export const CRM_MARKERS = COUNTERMEASURES;

export function emptyObservation() {
  return { observed_on: "", operation_type: "CREW_CHANGE", aircraft_type: "", route: "", phases: [], tem: emptyTem(), crm_ratings: {}, notes: "" };
}

/**
 * Problems that stop an observation being saved (or, with submit, sent to the
 * safety office). An empty list means it can go ahead.
 */
export function observationProblems(obs, { submit = false, today = new Date().toISOString().slice(0, 10) } = {}) {
  const problems = [];
  if (!obs?.observed_on) problems.push("Give the date of the observed flight.");
  else if (String(obs.observed_on).slice(0, 10) > today) problems.push("The observed flight cannot be in the future.");
  if (!OPERATION_TYPES[obs?.operation_type]) problems.push("Choose the type of operation.");
  const phases = obs?.phases || [];
  if (phases.some((p) => !FLIGHT_PHASES[p])) problems.push("Unknown flight phase.");
  for (const [code, value] of Object.entries(obs?.crm_ratings || {})) {
    if (!CRM_MARKERS[code]) problems.push(`Unknown crew performance marker: ${code}.`);
    else if (!CRM_RATINGS[value]) problems.push(`Rate ${CRM_MARKERS[code]} from 1 to 4.`);
  }
  problems.push(...validateTem(obs?.tem));
  if (submit) {
    if (!phases.length) problems.push("Tick the flight phases you observed.");
    const unrated = Object.keys(CRM_MARKERS).filter((code) => !CRM_RATINGS[obs?.crm_ratings?.[code]]);
    if (unrated.length) problems.push(`Rate every crew performance marker (${unrated.length} left).`);
  }
  return problems;
}

/** Cleans a form into what is stored: known fields only, no empty TEM rows. */
export function normalizeObservation(obs) {
  const ratings = {};
  for (const code of Object.keys(CRM_MARKERS)) {
    const value = Number(obs?.crm_ratings?.[code]);
    if (CRM_RATINGS[value]) ratings[code] = value;
  }
  return {
    observed_on: obs?.observed_on || null,
    operation_type: obs?.operation_type || null,
    aircraft_type: String(obs?.aircraft_type || "").trim() || null,
    route: String(obs?.route || "").trim() || null,
    phases: [...new Set((obs?.phases || []).filter((p) => FLIGHT_PHASES[p]))],
    tem: normalizeTem(obs?.tem),
    crm_ratings: ratings,
    notes: String(obs?.notes || "").trim() || null
  };
}

export function canEditObservation(obs, userId) {
  return Boolean(obs) && obs.status === "DRAFT" && Boolean(userId) && obs.observer_id === userId;
}

const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const perFlight = (n, flights) => (flights ? Math.round((n / flights) * 10) / 10 : 0);

/**
 * LOSA programme figures from submitted observations: how often flights meet
 * threats, errors and UAS, how well they are managed, and crew marker averages.
 */
export function summarizeLosa(observations) {
  const submitted = (observations || []).filter((o) => o.status === "SUBMITTED");
  const tem = summarizeTem(submitted.map((o) => ({ form_data: { tem: o.tem } })));
  const flights = submitted.length;
  const withKind = (kind) => submitted.filter((o) => (o.tem?.[kind] || []).length > 0).length;
  const markers = {};
  for (const code of Object.keys(CRM_MARKERS)) {
    const values = submitted.map((o) => Number(o.crm_ratings?.[code])).filter((v) => CRM_RATINGS[v]);
    markers[code] = { average: values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null, poor: values.filter((v) => v <= 2).length };
  }
  const byPhase = {};
  for (const o of submitted) for (const p of o.phases || []) byPhase[p] = (byPhase[p] || 0) + 1;
  return {
    flights,
    flightsWithThreats: pct(withKind("threats"), flights),
    flightsWithErrors: pct(withKind("errors"), flights),
    flightsWithUas: pct(withKind("uas"), flights),
    threatsPerFlight: perFlight(tem.totals.threats, flights),
    errorsPerFlight: perFlight(tem.totals.errors, flights),
    mismanagedThreats: pct(tem.mismanaged.threats, tem.totals.threats),
    mismanagedErrors: pct(tem.mismanaged.errors, tem.totals.errors),
    errorToUas: tem.errorToUas,
    noTem: submitted.filter((o) => !hasTemContent(o.tem)).length,
    markers,
    byPhase,
    tem
  };
}

export { TEM_ITEM_KINDS };
