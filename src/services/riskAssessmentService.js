import { supabase } from "../lib/supabase.js";

const ASSESSMENT_SELECT = "*, safety_reports:source_report_id(id,report_no,title), moc_changes:source_moc_id(id,moc_no,title,status), qms_findings:source_finding_id(id,finding_no,description), risk_assessment_items(*, hazard_threat_log:hazard_id(id,hazard_no,hazard_description), risk_mitigations(*))";

function clean(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function intOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

// Flattens the nested select into { ...assessment, items: [{ ...item, mitigations }] }.
function shape(row) {
  if (!row) return row;
  const items = [...(row.risk_assessment_items || [])]
    .sort((a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at)))
    .map(({ risk_mitigations, ...item }) => ({ ...item, mitigations: [...(risk_mitigations || [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) }));
  const { risk_assessment_items, ...rest } = row;
  return { ...rest, items };
}

export async function listAssessments() {
  const { data, error } = await supabase.from("risk_assessments").select(ASSESSMENT_SELECT).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(shape);
}

export async function listAssessmentsForReport(reportId) {
  const { data, error } = await supabase
    .from("risk_assessments")
    .select("id,assessment_no,revision,title,status,review_date")
    .eq("source_report_id", reportId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listAssessmentsForFinding(findingId) {
  const { data, error } = await supabase
    .from("risk_assessments")
    .select("id,assessment_no,revision,title,status,review_date")
    .eq("source_finding_id", findingId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listOpenFindings() {
  const { data, error } = await supabase.from("qms_findings").select("id,finding_no,description,state").neq("state", "CLOSED").order("finding_no", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function listAssessmentsForHazard(hazardId) {
  const { data, error } = await supabase
    .from("risk_assessment_items")
    .select("id, risk_assessments(id,assessment_no,revision,title,status)")
    .eq("hazard_id", hazardId);
  if (error) throw error;
  const seen = new Map();
  for (const row of data || []) if (row.risk_assessments) seen.set(row.risk_assessments.id, row.risk_assessments);
  return [...seen.values()];
}

export async function createAssessment(payload) {
  const { data, error } = await supabase
    .from("risk_assessments")
    .insert({
      title: clean(payload.title),
      summary: clean(payload.summary),
      department: clean(payload.department),
      source_type: payload.source_type || "PROACTIVE",
      source_report_id: payload.source_type === "REPORT" ? payload.source_report_id || null : null,
      source_moc_id: payload.source_type === "MOC" ? payload.source_moc_id || null : null,
      source_finding_id: payload.source_type === "FINDING" ? payload.source_finding_id || null : null,
      source_ref: clean(payload.source_ref),
      risk_owner_id: payload.risk_owner_id || null
    })
    .select("id")
    .single();
  if (error) throw error;
  return data;
}

export async function updateAssessmentDetails(id, payload) {
  const { error } = await supabase
    .from("risk_assessments")
    .update({ title: clean(payload.title), summary: clean(payload.summary), department: clean(payload.department), risk_owner_id: payload.risk_owner_id || null })
    .eq("id", id);
  if (error) throw error;
}

export async function transitionAssessment(assessment, to, input = {}) {
  const patch = { status: to, status_comment: clean(input.comment) };
  if (to === "APPROVED") {
    patch.approval_note = clean(input.approval_note);
    patch.review_date = input.review_date || null;
  }
  const { data, error } = await supabase
    .from("risk_assessments")
    .update(patch)
    .eq("id", assessment.id)
    .eq("status", assessment.status)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This assessment was changed by someone else. Refresh and try again.");
}

function itemPayload(payload) {
  return {
    hazard_id: payload.hazard_id || null,
    hazard: clean(payload.hazard),
    consequence: clean(payload.consequence),
    existing_controls: clean(payload.existing_controls),
    initial_likelihood: intOrNull(payload.initial_likelihood),
    initial_severity: intOrNull(payload.initial_severity),
    current_likelihood: intOrNull(payload.current_likelihood),
    current_severity: intOrNull(payload.current_severity),
    target_likelihood: intOrNull(payload.target_likelihood),
    target_severity: intOrNull(payload.target_severity)
  };
}

export async function saveItem(assessmentId, payload) {
  const record = itemPayload(payload);
  const query = payload.id
    ? supabase.from("risk_assessment_items").update(record).eq("id", payload.id)
    : supabase.from("risk_assessment_items").insert({ ...record, assessment_id: assessmentId, sort_order: Date.now() % 2147483647 });
  const { error } = await query;
  if (error) throw error;
}

export async function deleteItem(id) {
  const { error } = await supabase.from("risk_assessment_items").delete().eq("id", id);
  if (error) throw error;
}

export async function addMitigation(itemId, payload) {
  const { error } = await supabase.from("risk_mitigations").insert({
    item_id: itemId,
    action: clean(payload.action),
    responsible_id: payload.responsible_id || null,
    due_date: payload.due_date || null
  });
  if (error) throw error;
}

export async function deleteMitigation(id) {
  const { error } = await supabase.from("risk_mitigations").delete().eq("id", id);
  if (error) throw error;
}

export async function transitionMitigation(mitigation, to, input = {}) {
  const patch = { status: to };
  if (to === "IMPLEMENTED") patch.response = clean(input.response);
  else patch.verification_note = clean(input.verification_note);
  const { data, error } = await supabase
    .from("risk_mitigations")
    .update(patch)
    .eq("id", mitigation.id)
    .eq("status", mitigation.status)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This mitigation was changed by someone else. Refresh and try again.");
}

export async function listAssessmentHistory(assessmentId) {
  const { data, error } = await supabase
    .from("risk_assessment_history")
    .select("*")
    .eq("assessment_id", assessmentId)
    .order("changed_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function listActiveProfiles() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id,full_name,department,role")
    .eq("is_active", true)
    .order("full_name", { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function searchOpenHazards(query) {
  let q = supabase.from("hazard_threat_log").select("id,hazard_no,hazard_description,register").eq("status", "OPEN").order("hazard_no").limit(20);
  const term = String(query || "").trim();
  if (term) q = q.or(`hazard_no.ilike.%${term.replace(/[%,()]/g, "")}%,hazard_description.ilike.%${term.replace(/[%,()]/g, "")}%`);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function listRecentReports() {
  const { data, error } = await supabase
    .from("safety_reports")
    .select("id,report_no,title,status")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data || [];
}
