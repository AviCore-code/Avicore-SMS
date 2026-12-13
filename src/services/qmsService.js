import { supabase } from "../lib/supabase.js";

function clean(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

export async function listAudits() {
  const { data, error } = await supabase
    .from("qms_audits")
    .select("*")
    .order("planned_date", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return data || [];
}

export async function createAudit(payload) {
  const { data, error } = await supabase
    .from("qms_audits")
    .insert({
      title: clean(payload.title),
      audit_type: payload.audit_type || "AUDIT",
      audit_area: clean(payload.audit_area),
      regulation: clean(payload.regulation),
      auditee_department: clean(payload.auditee_department),
      lead_auditor_id: payload.lead_auditor_id || null,
      planned_date: payload.planned_date || null,
      scope: clean(payload.scope)
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateAuditStatus(id, status, extra = {}) {
  const patch = { status };
  if (status === "IN_PROGRESS" && !extra.performed_date) patch.performed_date = new Date().toISOString().slice(0, 10);
  if (extra.summary !== undefined) patch.summary = clean(extra.summary);
  const { data, error } = await supabase.from("qms_audits").update(patch).eq("id", id).select("*").single();
  if (error) throw error;
  return data;
}

export async function listFindings() {
  const { data, error } = await supabase
    .from("qms_findings")
    .select("*, qms_audits(audit_no,title)")
    .order("due_date", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return data || [];
}

export async function createFinding(payload) {
  const { data, error } = await supabase
    .from("qms_findings")
    .insert({
      audit_id: payload.audit_id || null,
      paragraph: clean(payload.paragraph),
      description: clean(payload.description),
      classification: payload.classification,
      level: Number(payload.level),
      auditee_id: payload.auditee_id || null,
      auditee_department: clean(payload.auditee_department),
      due_date: payload.due_date || null
    })
    .select("*, qms_audits(audit_no,title)")
    .single();
  if (error) throw error;
  return data;
}

// Moves a finding to `to`, writing the fields that step needs. The database trigger
// re-checks the transition, the actor and the required fields.
export async function transitionFinding(finding, to, input = {}) {
  const patch = { state: to };
  if (to === "CAP_SUBMITTED") {
    patch.root_cause = clean(input.root_cause);
    patch.corrective_action_plan = clean(input.corrective_action_plan);
    patch.cap_due_date = input.cap_due_date || null;
  }
  if (to === "IMPLEMENTED") patch.implementation_note = clean(input.implementation_note);
  if (input.auditor_comment !== undefined) patch.auditor_comment = clean(input.auditor_comment);
  if (to === "CLOSED") patch.verification_note = clean(input.verification_note);

  const { data, error } = await supabase
    .from("qms_findings")
    .update(patch)
    .eq("id", finding.id)
    .eq("state", finding.state)
    .select("*, qms_audits(audit_no,title)")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This finding was changed by someone else. Refresh and try again.");
  return data;
}

export async function listFindingHistory(findingId) {
  const { data, error } = await supabase
    .from("qms_finding_history")
    .select("*")
    .eq("finding_id", findingId)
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
