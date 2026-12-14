import { supabase } from "../lib/supabase.js";

export async function listProcessing() {
  const { data, error } = await supabase.from("report_processing").select("*");
  if (error) throw error;
  return data || [];
}

export async function listMyAllocations(userId) {
  if (!userId) return [];
  const { data, error } = await supabase.from("report_allocations").select("report_id,role").eq("user_id", userId);
  if (error) throw error;
  return data || [];
}

export async function getProcessingBundle(reportId) {
  const [processing, allocations, outgoing, incoming] = await Promise.all([
    supabase.from("report_processing").select("*").eq("report_id", reportId).maybeSingle(),
    supabase.from("report_allocations").select("id,user_id,role,allocated_at").eq("report_id", reportId).order("allocated_at"),
    supabase.from("report_links").select("id,note,report:safety_reports!report_links_related_report_id_fkey(id,report_no,title,status)").eq("report_id", reportId),
    supabase.from("report_links").select("id,note,report:safety_reports!report_links_report_id_fkey(id,report_no,title,status)").eq("related_report_id", reportId)
  ]);
  for (const r of [processing, allocations, outgoing, incoming]) if (r.error) throw r.error;
  const links = [...(outgoing.data || []), ...(incoming.data || [])].filter((l) => l.report);
  return { processing: processing.data || null, allocations: allocations.data || [], links };
}

// One processing row per report: update it if it exists, otherwise create it.
async function saveProcessing(reportId, patch) {
  const { data: existing, error: readError } = await supabase.from("report_processing").select("report_id").eq("report_id", reportId).maybeSingle();
  if (readError) throw readError;
  const { error } = existing
    ? await supabase.from("report_processing").update(patch).eq("report_id", reportId)
    : await supabase.from("report_processing").insert({ report_id: reportId, ...patch });
  if (error) throw error;
}

export function saveCaaDecision(reportId, input) {
  return saveProcessing(reportId, {
    caa_decision: input.caa_decision,
    caa_decision_note: input.caa_decision_note?.trim() || null,
    ...(input.caa_decision === "NOT_REPORTABLE" ? { caa_submitted_at: null, caa_reference: null } : {})
  });
}

export function saveCaaSubmission(reportId, input) {
  return saveProcessing(reportId, { caa_submitted_at: input.caa_submitted_at, caa_reference: input.caa_reference.trim() });
}

export function saveEvaluation(reportId, input) {
  return saveProcessing(reportId, {
    evaluated_likelihood: Number(input.evaluated_likelihood),
    evaluated_severity: Number(input.evaluated_severity),
    evaluation_note: input.evaluation_note?.trim() || null
  });
}

export async function addAllocation(reportId, userId, role) {
  const { error } = await supabase.from("report_allocations").insert({ report_id: reportId, user_id: userId, role });
  if (error) throw error;
}

export async function removeAllocation(id) {
  const { error } = await supabase.from("report_allocations").delete().eq("id", id);
  if (error) throw error;
}

export async function addLink(reportId, relatedReportId, note) {
  const { error } = await supabase.from("report_links").insert({ report_id: reportId, related_report_id: relatedReportId, note: note?.trim() || null });
  if (error) throw error;
}

export async function removeLink(id) {
  const { error } = await supabase.from("report_links").delete().eq("id", id);
  if (error) throw error;
}

export async function listReportsForLinking() {
  const { data, error } = await supabase.from("safety_reports").select("id,report_no,title").order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  return data || [];
}

export async function listPeople() {
  const { data, error } = await supabase.rpc("rp_directory");
  if (error) throw error;
  return data || [];
}
