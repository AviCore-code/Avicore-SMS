import { supabase } from "../lib/supabase.js";

// Each query is limited by the database's access rules, so a person only
// receives rows they are allowed to see. A failing source is skipped rather
// than hiding the whole list.
async function rows(promise) {
  const { data, error } = await promise;
  if (error) return { rows: [], failed: true };
  return { rows: data || [], failed: false };
}

export async function loadMyWork() {
  const sources = {
    reports: supabase.from("safety_reports").select("id,report_no,title,status").eq("status", "GATEKEEPER_REVIEW"),
    investigations: supabase.from("investigations").select("id,investigation_no,status,lead_investigator_id,due_date,safety_reports:report_id(report_no)").in("status", ["OPEN", "IN_PROGRESS", "PENDING_REVIEW"]),
    capaActions: supabase.from("capa_actions").select("id,action,owner_email,due_date,status").neq("status", "COMPLETED"),
    findings: supabase.from("qms_findings").select("id,finding_no,description,state,auditee_id,due_date,cap_due_date").neq("state", "CLOSED"),
    assessments: supabase.from("risk_assessments").select("id,assessment_no,title,status,risk_owner_id,review_date,risk_assessment_items(risk_mitigations(id,action,responsible_id,status,due_date))"),
    changes: supabase.from("moc_changes").select("id,moc_no,title,status,owner_id,approver_id,planned_date,moc_tasks(id,title,assignee_id,status,due_date)").in("status", ["PENDING_APPROVAL", "IMPLEMENTATION", "POST_REVIEW"]),
    barriers: supabase.from("bowtie_barriers").select("id,description,owner_id,effectiveness,bowties(id,bowtie_no,status)").eq("effectiveness", "NOT_ASSESSED"),
    documents: supabase.from("documents").select("id,document_no,title,status,folder_id,requires_acknowledgement,audience:document_audience(kind,value),current:document_revisions!documents_current_revision_fk(id,revision_no)").eq("status", "ACTIVE"),
    folders: supabase.from("document_folders").select("id,requires_acknowledgement"),
    acknowledgements: supabase.from("document_acknowledgements").select("revision_id")
  };
  const names = Object.keys(sources);
  const results = await Promise.all(names.map((n) => rows(sources[n])));
  const data = {};
  const failed = [];
  names.forEach((n, i) => { data[n] = results[i].rows; if (results[i].failed) failed.push(n); });
  return { data, failed };
}
