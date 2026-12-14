import { supabase } from "../lib/supabase.js";

// Rows for the module overview cards. Each query is limited by the database's
// access rules; a module the person cannot read simply counts as empty.
async function rows(query, name, failed) {
  const { data, error } = await query;
  if (error) { failed.push(name); return []; }
  return data || [];
}

export async function loadModuleOverview() {
  const failed = [];
  const q = {
    reports: supabase.from("safety_reports").select("id,status,submitted_at,created_at").neq("status", "CLOSED"),
    processing: supabase.from("report_processing").select("report_id,caa_decision,caa_due_at,caa_submitted_at"),
    investigations: supabase.from("investigations").select("id,status,due_date"),
    findings: supabase.from("qms_findings").select("id,state,level,due_date"),
    audits: supabase.from("qms_audits").select("id,status"),
    assessments: supabase.from("risk_assessments").select("id,status,review_date,risk_assessment_items(initial_likelihood,initial_severity,current_likelihood,current_severity,target_likelihood,target_severity)"),
    hazards: supabase.from("hazard_threat_log").select("id,status,register_group,target_review_date,date_review_completed,hazard_risk_assessment(current_tolerability,revised_tolerability)"),
    hazardControls: supabase.from("hazard_controls").select("hazard_id,kind,effectiveness"),
    losa: supabase.from("losa_observations").select("status,phases,tem,crm_ratings"),
    changes: supabase.from("moc_changes").select("id,status,planned_date"),
    bowties: supabase.from("bowties").select("id,status,review_date"),
    barriers: supabase.from("bowtie_barriers").select("id,bowtie_id,effectiveness"),
    barrierEvents: supabase.from("bowtie_barrier_events").select("barrier_id,outcome"),
    documents: supabase.from("documents").select("id,status,current:document_revisions!documents_current_revision_fk(valid_from,expires_on)")
  };
  const names = Object.keys(q);
  const results = await Promise.all(names.map((n) => rows(q[n], n, failed)));
  const data = Object.fromEntries(names.map((n, i) => [n, results[i]]));
  return { data, failed };
}
