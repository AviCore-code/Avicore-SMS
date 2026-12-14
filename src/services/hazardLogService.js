import { supabase } from "../lib/supabase.js";

function cleanText(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function toIntOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function listHazards(register) {
  let query = supabase
    .from("hazard_threat_log")
    .select("*, hazard_risk_assessment(*)")
    .order("hazard_no", { ascending: true });

  if (register) query = query.eq("register", register);

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function getHazard(id) {
  const { data, error } = await supabase
    .from("hazard_threat_log")
    .select("*, hazard_risk_assessment(*)")
    .eq("id", id)
    .single();

  if (error) throw error;
  return data;
}

function buildHazardPayload(payload) {
  return {
    register: payload.register,
    register_group: payload.register_group || null,
    top_event: cleanText(payload.top_event),
    owner_id: payload.owner_id || null,
    hazard_no: cleanText(payload.hazard_no),
    hazard_description: cleanText(payload.hazard_description),
    type_of_operation: cleanText(payload.type_of_operation),
    activity_area: cleanText(payload.activity_area),
    hse_category_no: toIntOrNull(payload.hse_category_no),
    sources_of_harm: cleanText(payload.sources_of_harm),
    applicable_in_operation: Boolean(payload.applicable_in_operation),
    date_register: payload.date_register || null,
    target_review_date: payload.target_review_date || null,
    date_review_completed: payload.date_review_completed || null,
    remark: cleanText(payload.remark),
    is_confidential: Boolean(payload.is_confidential)
  };
}

export async function createHazard(payload) {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;

  const databasePayload = {
    ...buildHazardPayload(payload),
    status: "OPEN",
    created_by: userData?.user?.id || null
  };

  const { data, error } = await supabase
    .from("hazard_threat_log")
    .insert(databasePayload)
    .select("*, hazard_risk_assessment(*)")
    .single();

  if (error) throw error;
  return data;
}

export async function updateHazard(id, payload) {
  const { data, error } = await supabase
    .from("hazard_threat_log")
    .update(buildHazardPayload(payload))
    .eq("id", id)
    .select("*, hazard_risk_assessment(*)")
    .single();

  if (error) throw error;
  return data;
}

export async function setHazardStatus(id, status) {
  const { data, error } = await supabase
    .from("hazard_threat_log")
    .update({ status })
    .eq("id", id)
    .select("*, hazard_risk_assessment(*)")
    .single();

  if (error) throw error;
  return data;
}

export async function deleteHazard(id) {
  const { error } = await supabase
    .from("hazard_threat_log")
    .delete()
    .eq("id", id);

  if (error) throw error;
  return true;
}

function buildAssessmentPayload(payload) {
  return {
    consequence_description: cleanText(payload.consequence_description),
    existing_mitigation: cleanText(payload.existing_mitigation),
    current_likelihood: Number(payload.current_likelihood),
    current_severity: Number(payload.current_severity),
    further_mitigation: cleanText(payload.further_mitigation),
    revised_likelihood: toIntOrNull(payload.revised_likelihood),
    revised_severity: toIntOrNull(payload.revised_severity),
    action_by: cleanText(payload.action_by),
    action_due_date: payload.action_due_date || null
  };
}

export async function saveHazardRiskAssessment(hazardId, payload) {
  const { data, error } = await supabase
    .from("hazard_risk_assessment")
    .upsert({ hazard_id: hazardId, ...buildAssessmentPayload(payload) }, { onConflict: "hazard_id" })
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function acceptHazardRisk(hazardId, note) {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;

  const { data, error } = await supabase
    .from("hazard_risk_assessment")
    .update({
      accepted_by: userData?.user?.id || null,
      accepted_at: new Date().toISOString(),
      acceptance_note: cleanText(note)
    })
    .eq("hazard_id", hazardId)
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function deleteHazardRiskAssessment(hazardId) {
  const { error } = await supabase
    .from("hazard_risk_assessment")
    .delete()
    .eq("hazard_id", hazardId);

  if (error) throw error;
  return true;
}

// --- Occurrence report <-> hazard linkage (v7.7) --------------------------------------
// One hazard may be substantiated by more than one occurrence report over time; this is
// itself a safety signal (a recurring hazard should be reviewed/escalated), so links are
// modelled many-to-many via hazard_report_link rather than a single column.

export async function listHazardsForReport(reportId) {
  const { data, error } = await supabase
    .from("hazard_report_link")
    .select("id, link_note, linked_at, hazard_threat_log(id, register, hazard_no, hazard_description, status, hazard_risk_assessment(current_tolerability, revised_tolerability))")
    .eq("report_id", reportId)
    .order("linked_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function listReportsForHazard(hazardId) {
  const { data, error } = await supabase
    .from("hazard_report_link")
    .select("id, link_note, linked_at, safety_reports(id, report_no, title, status, event_date)")
    .eq("hazard_id", hazardId)
    .order("linked_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function linkReportToHazard(hazardId, reportId, note) {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;

  const { data, error } = await supabase
    .from("hazard_report_link")
    .insert({
      hazard_id: hazardId,
      report_id: reportId,
      link_note: cleanText(note),
      linked_by: userData?.user?.id || null
    })
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function unlinkReportFromHazard(linkId) {
  const { error } = await supabase
    .from("hazard_report_link")
    .delete()
    .eq("id", linkId);

  if (error) throw error;
  return true;
}

// --- Auto-suggested hazard matches for a report's QRH classification (v7.8) ------------
// The reporter's QRH selection (group/section/topic) is compared against each OPEN
// Aviation hazard's activity_area/hazard_description/sources_of_harm by keyword overlap.
// This is a *suggestion* only — the reviewer still has to confirm the link (see
// linkReportToHazard); nothing here writes to hazard_report_link on its own.

const STOP_WORDS = new Set(["and", "the", "for", "with", "from", "into", "over", "after", "during", "when", "on", "in", "of", "to", "a", "an"]);

function keywordsFrom(...texts) {
  const words = texts
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  return [...new Set(words)];
}

/**
 * Scores every OPEN Aviation hazard against the keywords of a report's QRH
 * classification (section label + topic + CAS message caption/meaning) and the report's
 * own description. Returns the top matches with a 0-1 relevance score, highest first.
 * Matching is deliberately simple (keyword overlap, no fuzzy/semantic matching) so a
 * safety manager can see exactly why a hazard was suggested.
 */
export async function suggestHazardsForReport({ qrhGroupLabel, qrhSectionLabel, qrhTopic, qrhCasCaption, qrhCasMeaning, description } = {}, limit = 5) {
  const queryWords = keywordsFrom(qrhSectionLabel, qrhTopic, qrhCasCaption, qrhCasMeaning, description);
  if (!queryWords.length) return [];

  const { data, error } = await supabase
    .from("hazard_threat_log")
    .select("id, register, hazard_no, hazard_description, activity_area, sources_of_harm, status")
    .eq("register", "AVIATION")
    .eq("status", "OPEN");

  if (error) throw error;

  const scored = (data || []).map((hazard) => {
    const hazardWords = keywordsFrom(hazard.activity_area, hazard.hazard_description, hazard.sources_of_harm);
    const matched = queryWords.filter((w) => hazardWords.includes(w));
    const score = matched.length / queryWords.length;
    return { ...hazard, matchScore: score, matchedTerms: matched };
  });

  return scored
    .filter((h) => h.matchScore > 0)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, limit);
}

/**
 * Lightweight search across the hazard register for the "link to existing hazard" picker.
 * Keeps the query small (id/hazard_no/description/register only) since this is used in a
 * live-typing autocomplete, not the full register view.
 */
export async function searchHazards(query, limit = 15) {
  let request = supabase
    .from("hazard_threat_log")
    .select("id, register, hazard_no, hazard_description")
    .order("hazard_no", { ascending: true })
    .limit(limit);

  if (query) {
    request = request.or(`hazard_no.ilike.%${query}%,hazard_description.ilike.%${query}%`);
  }

  const { data, error } = await request;
  if (error) throw error;
  return data || [];
}
