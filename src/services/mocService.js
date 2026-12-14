import { supabase } from "../lib/supabase.js";
import { templateTasks } from "../domain/moc.js";

const CHANGE_SELECT = "*, moc_tasks(*), risk_assessments:risk_assessments!risk_assessments_source_moc_id_fkey(id,assessment_no,revision,title,status,risk_assessment_items(initial_likelihood,initial_severity,current_likelihood,current_severity,target_likelihood,target_severity))";

function clean(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function boolOrNull(value) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

// Flattens the nested select into { ...change, tasks, assessments: [{ ...assessment, items }] }.
function shape(row) {
  if (!row) return row;
  const { moc_tasks, risk_assessments, ...rest } = row;
  const tasks = [...(moc_tasks || [])].sort((a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at)));
  const assessments = (risk_assessments || []).map(({ risk_assessment_items, ...a }) => ({ ...a, items: risk_assessment_items || [] }));
  return { ...rest, tasks, assessments };
}

export async function listChanges() {
  const { data, error } = await supabase.from("moc_changes").select(CHANGE_SELECT).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(shape);
}

export async function getChangeSummary(id) {
  const { data, error } = await supabase.from("moc_changes").select("id,moc_no,title,status").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

/** Open changes a risk assessment can be linked to. */
export async function listOpenChanges() {
  const { data, error } = await supabase
    .from("moc_changes")
    .select("id,moc_no,title,status")
    .in("status", ["DRAFT", "RISK_ASSESSMENT", "PENDING_APPROVAL"])
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

function changePayload(payload) {
  return {
    title: clean(payload.title),
    change_type: payload.change_type,
    description: clean(payload.description),
    reason: clean(payload.reason),
    scope: clean(payload.scope),
    affected_departments: clean(payload.affected_departments),
    owner_id: payload.owner_id || null,
    approver_id: payload.approver_id || null,
    planned_date: payload.planned_date || null,
    safety_impact: boolOrNull(payload.safety_impact),
    no_impact_justification: clean(payload.no_impact_justification)
  };
}

/** Creates the change and seeds its checklist from the change-type template. */
export async function createChange(payload) {
  const { data, error } = await supabase.from("moc_changes").insert(changePayload(payload)).select("id").single();
  if (error) throw error;
  const tasks = templateTasks(payload.change_type).map((t, i) => ({ moc_id: data.id, title: t.title, department: t.department, sort_order: i + 1 }));
  if (tasks.length) {
    const { error: taskError } = await supabase.from("moc_tasks").insert(tasks);
    if (taskError) throw taskError;
  }
  return data;
}

export async function updateChange(id, payload) {
  const { error } = await supabase.from("moc_changes").update(changePayload(payload)).eq("id", id);
  if (error) throw error;
}

export async function transitionChange(change, to, input = {}) {
  const patch = { status: to, status_comment: clean(input.comment) };
  if (change.status === "PENDING_APPROVAL" && to === "IMPLEMENTATION") patch.approval_note = clean(input.approval_note);
  if (to === "CLOSED") patch.effectiveness_note = clean(input.effectiveness_note);
  const { data, error } = await supabase
    .from("moc_changes")
    .update(patch)
    .eq("id", change.id)
    .eq("status", change.status)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This change was updated by someone else. Refresh and try again.");
}

export async function addTask(mocId, payload) {
  const { error } = await supabase.from("moc_tasks").insert({
    moc_id: mocId,
    title: clean(payload.title),
    department: clean(payload.department),
    assignee_id: payload.assignee_id || null,
    due_date: payload.due_date || null,
    sort_order: Date.now() % 2147483647
  });
  if (error) throw error;
}

export async function updateTask(id, payload) {
  const { error } = await supabase
    .from("moc_tasks")
    .update({ title: clean(payload.title), department: clean(payload.department), assignee_id: payload.assignee_id || null, due_date: payload.due_date || null })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteTask(id) {
  const { error } = await supabase.from("moc_tasks").delete().eq("id", id);
  if (error) throw error;
}

export async function transitionTask(task, to, input = {}) {
  const { data, error } = await supabase
    .from("moc_tasks")
    .update({ status: to, completion_note: to === "OPEN" ? task.completion_note : clean(input.completion_note) })
    .eq("id", task.id)
    .eq("status", task.status)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This task was updated by someone else. Refresh and try again.");
}

export async function listChangeHistory(mocId) {
  const { data, error } = await supabase.from("moc_history").select("*").eq("moc_id", mocId).order("changed_at", { ascending: true });
  if (error) throw error;
  return data || [];
}
