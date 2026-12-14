// The My work queries, shared by the web app and the email notifier.
// Each query is limited by the database's access rules for whoever "client" is
// signed in as, so a person only receives rows they are allowed to see. A failing
// source is skipped rather than hiding the whole list. No browser imports here.
async function rows(promise) {
  const { data, error } = await promise;
  if (error) return { rows: [], failed: true };
  return { rows: data || [], failed: false };
}

export async function loadMyWorkWith(client) {
  const sources = {
    reports: client.from("safety_reports").select("id,report_no,title,status,submitted_at,created_at").neq("status", "CLOSED"),
    processing: client.from("report_processing").select("report_id,caa_decision,caa_due_at,caa_submitted_at,evaluated_likelihood"),
    allocations: client.from("report_allocations").select("report_id,user_id,role,safety_reports(id,report_no,title,status,submitted_at,created_at)"),
    investigations: client.from("investigations").select("id,investigation_no,status,lead_investigator_id,due_date,safety_reports:report_id(report_no)").in("status", ["OPEN", "IN_PROGRESS", "PENDING_REVIEW"]),
    capaActions: client.from("capa_actions").select("id,action,owner_email,due_date,status").neq("status", "COMPLETED"),
    findings: client.from("qms_findings").select("id,finding_no,description,state,auditee_id,due_date,cap_due_date").neq("state", "CLOSED"),
    assessments: client.from("risk_assessments").select("id,assessment_no,title,status,risk_owner_id,review_date,risk_assessment_items(risk_mitigations(id,action,responsible_id,status,due_date))"),
    changes: client.from("moc_changes").select("id,moc_no,title,status,owner_id,approver_id,planned_date,moc_tasks(id,title,assignee_id,status,due_date)").in("status", ["PENDING_APPROVAL", "IMPLEMENTATION", "POST_REVIEW"]),
    hazardControls: client.from("hazard_controls").select("id,description,owner_id,effectiveness,hazard_threat_log(id,hazard_no,status)").eq("effectiveness", "NOT_ASSESSED"),
    losaDrafts: client.from("losa_observations").select("id,observation_no,observer_id,observed_on,status").eq("status", "DRAFT"),
    barriers: client.from("bowtie_barriers").select("id,description,owner_id,effectiveness,bowties(id,bowtie_no,status)").eq("effectiveness", "NOT_ASSESSED"),
    documents: client.from("documents").select("id,document_no,title,status,folder_id,requires_acknowledgement,audience:document_audience(kind,value),current:document_revisions!documents_current_revision_fk(id,revision_no)").eq("status", "ACTIVE"),
    folders: client.from("document_folders").select("id,requires_acknowledgement"),
    acknowledgements: client.from("document_acknowledgements").select("revision_id")
  };
  const names = Object.keys(sources);
  const results = await Promise.all(names.map((n) => rows(sources[n])));
  const data = {};
  const failed = [];
  names.forEach((n, i) => { data[n] = results[i].rows; if (results[i].failed) failed.push(n); });
  return { data, failed };
}
