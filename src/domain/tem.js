// Threat and Error Management (TEM) classification for occurrence reports.
//
// Follows the TEM model in ICAO Doc 9803 (LOSA) and ICAO Annex 1 / Doc 9868: a
// threat is something outside the crew's influence that increases operational
// complexity; an error is a crew action or inaction that deviates from intention or
// expectation; an undesired aircraft state (UAS) is a crew-induced aircraft position,
// speed, attitude or configuration that reduces safety margins. The categories are
// adapted for offshore helicopter operations (helideck, sea state, AFCS, flotation).
//
// The reporter's view is stored in safety_reports.form_data.tem. The investigator's
// validated view is stored in investigations.tem_assessment (supabase/v7_10_tem.sql);
// analysis prefers the validated view when it exists.

export const TEM_ITEM_KINDS = Object.freeze(["threats", "errors", "uas"]);

export const THREAT_CATEGORIES = Object.freeze({
  ENVIRONMENTAL: {
    label: "Environmental threat",
    types: [
      "Weather (wind, turbulence, visibility, CB)",
      "Helideck / landing site (motion, obstruction, turbulence)",
      "Sea state",
      "Terrain / obstacles",
      "ATC / offshore radio",
      "Other traffic",
      "Bird / wildlife",
      "Aerodrome / heliport facilities",
      "Night / low light"
    ]
  },
  ORGANISATIONAL: {
    label: "Organisational threat",
    types: [
      "Operational / time pressure",
      "Aircraft malfunction / MEL item",
      "Maintenance event",
      "Ground handling / refuelling",
      "Passengers / cargo / dangerous goods",
      "Documentation / manuals / charts",
      "Dispatch / flight planning",
      "Crew scheduling / fatigue",
      "Customer / client requirement"
    ]
  }
});

export const ERROR_CATEGORIES = Object.freeze({
  AIRCRAFT_HANDLING: {
    label: "Aircraft handling error",
    types: [
      "Manual handling / flight controls",
      "Automation (AFCS / FMS) use",
      "Systems / radio / instruments",
      "Ground / helideck operations"
    ]
  },
  PROCEDURAL: {
    label: "Procedural error",
    types: [
      "SOP / checklist",
      "Callouts",
      "Briefings",
      "Documentation (tech log, W&B, flight plan)",
      "Pilot monitoring duties"
    ]
  },
  COMMUNICATION: {
    label: "Communication error",
    types: [
      "Crew to ATC / offshore radio",
      "Pilot to pilot",
      "Crew to ground / deck crew",
      "Crew to passengers"
    ]
  }
});

export const UAS_CATEGORIES = Object.freeze({
  AIRCRAFT_HANDLING: {
    label: "Aircraft handling UAS",
    types: [
      "Vertical / lateral / speed deviation",
      "Unstable approach",
      "Abnormal attitude / loss of visual references",
      "Hard / off-spot landing",
      "Engine / rotor / transmission limit exceedance"
    ]
  },
  GROUND_NAVIGATION: {
    label: "Ground navigation UAS",
    types: ["Wrong helideck / landing site", "Wrong taxiway / runway / parking"]
  },
  CONFIGURATION: {
    label: "Aircraft configuration UAS",
    types: ["Incorrect AFCS mode", "Incorrect systems configuration", "Fuel configuration", "Flotation / emergency equipment"]
  }
});

const CATEGORIES_BY_KIND = Object.freeze({ threats: THREAT_CATEGORIES, errors: ERROR_CATEGORIES, uas: UAS_CATEGORIES });

export const MANAGEMENT_OUTCOMES = Object.freeze({
  MANAGED: "Managed",
  MISMANAGED: "Mismanaged",
  NOT_DETECTED: "Not detected"
});

// What a crew error led to.
export const ERROR_OUTCOMES = Object.freeze({
  INCONSEQUENTIAL: "Inconsequential",
  ADDITIONAL_ERROR: "Led to additional error",
  UAS: "Led to undesired aircraft state"
});

export const COUNTERMEASURES = Object.freeze({
  BRIEFING: "Briefing / planning",
  CONTINGENCY: "Contingency management",
  MONITOR_CROSSCHECK: "Monitoring / cross-checking",
  WORKLOAD: "Workload management",
  AUTOMATION: "Automation management",
  EVALUATION: "Evaluation / modification of plans",
  ASSERTIVENESS: "Inquiry / assertiveness",
  COMMUNICATION: "Communication / CRM"
});

export function categoriesFor(kind) {
  const categories = CATEGORIES_BY_KIND[kind];
  if (!categories) throw new Error(`Unknown TEM item kind: ${kind}`);
  return categories;
}

export function emptyTem() {
  return { threats: [], errors: [], uas: [], countermeasures: [] };
}

export function emptyTemItem(kind) {
  const category = Object.keys(categoriesFor(kind))[0];
  const item = { category, type: "", management: "MANAGED", note: "" };
  if (kind === "errors") item.outcome = "INCONSEQUENTIAL";
  return item;
}

export function hasTemContent(tem) {
  return Boolean(tem) && TEM_ITEM_KINDS.some((kind) => Array.isArray(tem[kind]) && tem[kind].length > 0);
}

/**
 * Returns a list of problems that make a TEM record incomplete or inconsistent.
 * An empty list means the record can be saved.
 */
export function validateTem(tem) {
  const problems = [];
  if (!tem) return problems;
  for (const kind of TEM_ITEM_KINDS) {
    const categories = categoriesFor(kind);
    (tem[kind] || []).forEach((item, index) => {
      const where = `${kind} #${index + 1}`;
      const category = categories[item.category];
      if (!category) { problems.push(`${where}: unknown category.`); return; }
      if (!item.type) problems.push(`${where}: select a type.`);
      else if (!category.types.includes(item.type)) problems.push(`${where}: type does not belong to ${category.label}.`);
      if (!MANAGEMENT_OUTCOMES[item.management]) problems.push(`${where}: select how it was managed.`);
      if (kind === "errors" && !ERROR_OUTCOMES[item.outcome]) problems.push(`${where}: select the outcome.`);
    });
  }
  const errorsLeadingToUas = (tem.errors || []).filter((e) => e.outcome === "UAS").length;
  if (errorsLeadingToUas > 0 && !(tem.uas || []).length) {
    problems.push("An error is marked as leading to an undesired aircraft state: add the UAS.");
  }
  for (const code of tem.countermeasures || []) {
    if (!COUNTERMEASURES[code]) problems.push(`Unknown countermeasure: ${code}.`);
  }
  return problems;
}

/** Keeps only known fields, trims notes and drops empty rows. */
export function normalizeTem(tem) {
  const out = emptyTem();
  if (!tem) return out;
  for (const kind of TEM_ITEM_KINDS) {
    out[kind] = (tem[kind] || [])
      .filter((item) => item && item.type)
      .map((item) => {
        const clean = { category: item.category, type: item.type, management: item.management, note: String(item.note || "").trim() };
        if (kind === "errors") clean.outcome = item.outcome;
        return clean;
      });
  }
  out.countermeasures = [...new Set((tem.countermeasures || []).filter((code) => COUNTERMEASURES[code]))];
  return out;
}

/** The TEM record to analyse for one report: the investigator's if present, else the reporter's. */
export function effectiveTem(report) {
  const inv = Array.isArray(report?.investigations) ? report.investigations[0] : report?.investigations;
  if (hasTemContent(inv?.tem_assessment)) return { tem: inv.tem_assessment, validated: true };
  if (hasTemContent(report?.form_data?.tem)) return { tem: report.form_data.tem, validated: false };
  return { tem: null, validated: false };
}

function bump(map, key) {
  map[key] = (map[key] || 0) + 1;
}

/**
 * Aggregates TEM across reports for the dashboard: counts per category and type,
 * mismanaged counts, and how many reports progressed threat -> error -> UAS.
 */
export function summarizeTem(reports) {
  const summary = {
    reportsWithTem: 0,
    validatedReports: 0,
    byKind: { threats: {}, errors: {}, uas: {} },
    byType: { threats: {}, errors: {}, uas: {} },
    mismanaged: { threats: 0, errors: 0, uas: 0 },
    totals: { threats: 0, errors: 0, uas: 0 },
    errorToUas: 0,
    countermeasures: {}
  };
  for (const report of reports || []) {
    const { tem, validated } = effectiveTem(report);
    if (!hasTemContent(tem)) continue;
    summary.reportsWithTem += 1;
    if (validated) summary.validatedReports += 1;
    for (const kind of TEM_ITEM_KINDS) {
      for (const item of tem[kind] || []) {
        summary.totals[kind] += 1;
        bump(summary.byKind[kind], item.category);
        bump(summary.byType[kind], item.type);
        if (item.management === "MISMANAGED" || item.management === "NOT_DETECTED") summary.mismanaged[kind] += 1;
      }
    }
    if ((tem.errors || []).some((e) => e.outcome === "UAS") && (tem.uas || []).length) summary.errorToUas += 1;
    for (const code of tem.countermeasures || []) bump(summary.countermeasures, code);
  }
  return summary;
}

export function topEntries(counts, limit = 5) {
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit);
}
