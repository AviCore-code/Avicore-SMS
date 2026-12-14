import { supabase } from "../lib/supabase.js";

const CASE_SELECT = "*, safety_reports(id,report_no,title,report_type,status,form_data,description,risk,event_date), investigation_recommendations(*)";

function clean(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function shape(row) {
  if (!row) return row;
  const { safety_reports, investigation_recommendations, ...rest } = row;
  const recommendations = [...(investigation_recommendations || [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return { ...rest, report: safety_reports || null, recommendations };
}

export async function listInvestigations() {
  const { data, error } = await supabase.from("investigations").select(CASE_SELECT).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(shape);
}

export async function getInvestigation(id) {
  const { data, error } = await supabase.from("investigations").select(CASE_SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return shape(data);
}

/** Reports the Gate Keeper sent to investigation that have no case yet. */
export async function listReportsAwaitingInvestigation() {
  const [{ data: reports, error }, { data: cases, error: caseError }] = await Promise.all([
    supabase.from("safety_reports").select("id,report_no,title,report_type,risk,event_date,submitted_at").eq("status", "INVESTIGATION").order("submitted_at", { ascending: true }),
    supabase.from("investigations").select("report_id")
  ]);
  if (error) throw error;
  if (caseError) throw caseError;
  const opened = new Set((cases || []).map((c) => c.report_id));
  return (reports || []).filter((r) => !opened.has(r.id));
}

export async function openInvestigation({ report_id, lead_investigator_id, due_date }) {
  const { data, error } = await supabase
    .from("investigations")
    .insert({ report_id, lead_investigator_id: lead_investigator_id || null, due_date: due_date || null })
    .select("id")
    .single();
  if (error) throw error;
  return data;
}

export async function saveInvestigation(id, input) {
  const patch = {
    summary: clean(input.summary),
    method: input.method || null,
    immediate_cause: clean(input.immediate_cause),
    contributing_factors: clean(input.contributing_factors),
    root_cause: clean(input.root_cause),
    factor_categories: Array.isArray(input.factor_categories) ? input.factor_categories : [],
    no_recommendation_reason: clean(input.no_recommendation_reason)
  };
  if ("tem_assessment" in input) patch.tem_assessment = input.tem_assessment;
  const { error } = await supabase.from("investigations").update(patch).eq("id", id);
  if (error) throw error;
}

export async function assignInvestigation(id, { lead_investigator_id, due_date }) {
  const { error } = await supabase
    .from("investigations")
    .update({ lead_investigator_id: lead_investigator_id || null, due_date: due_date || null })
    .eq("id", id);
  if (error) throw error;
}

/** Status change guarded by the current status, so two people cannot move it at once. */
export async function moveInvestigation(id, from, to, { review_comment } = {}) {
  const patch = { status: to };
  if (review_comment !== undefined) patch.review_comment = clean(review_comment);
  const { data, error } = await supabase.from("investigations").update(patch).eq("id", id).eq("status", from).select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This investigation was changed by someone else. Refresh and try again.");
}

export async function listInvestigationHistory(id) {
  const { data, error } = await supabase.from("investigation_history").select("*").eq("investigation_id", id).order("created_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function addRecommendation(investigationId, { recommendation, owner_id, due_date }) {
  const { error } = await supabase.from("investigation_recommendations").insert({
    investigation_id: investigationId,
    recommendation: clean(recommendation),
    owner_id: owner_id || null,
    due_date: due_date || null
  });
  if (error) throw error;
}

export async function updateRecommendation(id, { owner_id, due_date }) {
  const { error } = await supabase.from("investigation_recommendations").update({ owner_id: owner_id || null, due_date: due_date || null }).eq("id", id);
  if (error) throw error;
}

export async function decideRecommendation(id, status) {
  const { data, error } = await supabase.from("investigation_recommendations").update({ status }).eq("id", id).eq("status", "PROPOSED").select("id").maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This recommendation was already decided. Refresh and try again.");
}

export async function deleteRecommendation(id) {
  const { error } = await supabase.from("investigation_recommendations").delete().eq("id", id);
  if (error) throw error;
}

export async function listPeople() {
  const { data, error } = await supabase.from("profiles").select("id,full_name,department,role").eq("is_active", true).order("full_name", { ascending: true });
  if (error) throw error;
  return data || [];
}
