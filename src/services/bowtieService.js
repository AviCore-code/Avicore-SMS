import { supabase } from "../lib/supabase.js";

const BOWTIE_SELECT = "*, hazard_threat_log:hazard_id(id,hazard_no,hazard_description), risk_assessments:risk_assessment_id(id,assessment_no,revision,title,status), bowtie_threats(*), bowtie_consequences(*), bowtie_barriers(*, bowtie_barrier_events(*, safety_reports:report_id(id,report_no,title)))";

function clean(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function intOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

const bySort = (a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at));

// Flattens the nested select into { ...bowtie, threats, consequences, barriers, eventsByBarrier }.
function shape(row) {
  if (!row) return row;
  const { bowtie_threats, bowtie_consequences, bowtie_barriers, ...rest } = row;
  const eventsByBarrier = {};
  const barriers = [...(bowtie_barriers || [])].sort(bySort).map(({ bowtie_barrier_events, ...b }) => {
    eventsByBarrier[b.id] = [...(bowtie_barrier_events || [])].sort((x, y) => String(y.recorded_at).localeCompare(String(x.recorded_at)));
    return b;
  });
  return {
    ...rest,
    threats: [...(bowtie_threats || [])].sort(bySort),
    consequences: [...(bowtie_consequences || [])].sort(bySort),
    barriers,
    eventsByBarrier
  };
}

export async function listBowties() {
  const { data, error } = await supabase.from("bowties").select(BOWTIE_SELECT).order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(shape);
}

function bowtiePayload(p) {
  return {
    title: clean(p.title),
    process: p.process,
    hazard: clean(p.hazard),
    hazard_id: p.hazard_id || null,
    top_event: clean(p.top_event),
    risk_assessment_id: p.risk_assessment_id || null,
    owner_id: p.owner_id || null,
    review_date: p.review_date || null
  };
}

export async function createBowtie(payload) {
  const { data, error } = await supabase.from("bowties").insert(bowtiePayload(payload)).select("id").single();
  if (error) throw error;
  return data;
}

export async function updateBowtie(id, payload) {
  const { error } = await supabase.from("bowties").update(bowtiePayload(payload)).eq("id", id);
  if (error) throw error;
}

export async function transitionBowtie(bowtie, to, input = {}) {
  const patch = { status: to, status_comment: to === "ACTIVE" ? null : clean(input.comment) };
  if (to === "ACTIVE" && input.review_date) patch.review_date = input.review_date;
  const { data, error } = await supabase
    .from("bowties")
    .update(patch)
    .eq("id", bowtie.id)
    .eq("status", bowtie.status)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This bow tie was changed by someone else. Refresh and try again.");
}

export async function addThreat(bowtieId, description) {
  const { error } = await supabase.from("bowtie_threats").insert({ bowtie_id: bowtieId, description: clean(description), sort_order: Date.now() % 2147483647 });
  if (error) throw error;
}

export async function addConsequence(bowtieId, description, severity) {
  const { error } = await supabase.from("bowtie_consequences").insert({ bowtie_id: bowtieId, description: clean(description), severity: intOrNull(severity), sort_order: Date.now() % 2147483647 });
  if (error) throw error;
}

export async function deletePart(table, id) {
  if (!["bowtie_threats", "bowtie_consequences", "bowtie_barriers"].includes(table)) throw new Error("Unknown part.");
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw error;
}

export async function addBarrier(bowtieId, payload) {
  const preventive = payload.side === "PREVENTIVE";
  const { error } = await supabase.from("bowtie_barriers").insert({
    bowtie_id: bowtieId,
    side: payload.side,
    threat_id: preventive ? payload.line_id : null,
    consequence_id: preventive ? null : payload.line_id,
    description: clean(payload.description),
    barrier_type: payload.barrier_type || "PROCEDURE",
    owner_id: payload.owner_id || null,
    sort_order: Date.now() % 2147483647
  });
  if (error) throw error;
}

export async function assessBarrier(barrier, input) {
  const { error } = await supabase
    .from("bowtie_barriers")
    .update({ effectiveness: input.effectiveness, assessment_note: clean(input.assessment_note) })
    .eq("id", barrier.id);
  if (error) throw error;
}

export async function recordBarrierEvent(barrierId, input) {
  const { error } = await supabase.from("bowtie_barrier_events").insert({
    barrier_id: barrierId,
    report_id: input.report_id || null,
    outcome: input.outcome,
    note: clean(input.note)
  });
  if (error) throw error;
}

export async function deleteBarrierEvent(id) {
  const { error } = await supabase.from("bowtie_barrier_events").delete().eq("id", id);
  if (error) throw error;
}

export async function listBowtieHistory(bowtieId) {
  const { data, error } = await supabase.from("bowtie_history").select("*").eq("bowtie_id", bowtieId).order("changed_at", { ascending: true });
  if (error) throw error;
  return data || [];
}

/** Barrier performance recorded against one safety report (for the report page). */
export async function listBarrierEventsForReport(reportId) {
  const { data, error } = await supabase
    .from("bowtie_barrier_events")
    .select("id,outcome,note,recorded_at, bowtie_barriers(id,barrier_no,description,side, bowties(id,bowtie_no,title))")
    .eq("report_id", reportId)
    .order("recorded_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

/** Bow ties that support one risk assessment. */
export async function listBowtiesForAssessment(assessmentId) {
  const { data, error } = await supabase.from("bowties").select("id,bowtie_no,title,status").eq("risk_assessment_id", assessmentId);
  if (error) throw error;
  return data || [];
}

/** Bow ties that analyse one hazard (for the Hazard Log). */
export async function listBowtiesForHazard(hazardId) {
  const { data, error } = await supabase.from("bowties").select("id,bowtie_no,title,status").eq("hazard_id", hazardId);
  if (error) throw error;
  return data || [];
}

export async function listAssessmentOptions() {
  const { data, error } = await supabase.from("risk_assessments").select("id,assessment_no,revision,title,status").order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return data || [];
}
