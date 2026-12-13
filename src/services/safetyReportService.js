export async function getNextReportNumber(supabase) {
  const { data, error } = await supabase.rpc("next_report_number");

  if (error) {
    throw new Error(error.message || "Unable to generate report number.");
  }

  return data;
}

export function buildSafetyReportPayload(form, reportNo) {
  return {
    report_no: reportNo,
    report_type: form.report_type || null,
    department: form.department || null,
    aircraft: form.aircraft || null,
    location: form.location || null,
    title: form.title || null,
    description: form.description || null,
    event_date: form.event_date || null,
    event_time: form.event_time || null,
    likelihood: form.likelihood || null,
    severity: form.severity || null,
    risk_score:
      form.risk_score === "" || form.risk_score == null
        ? null
        : Number(form.risk_score),
    immediate_action: form.immediate_action || null,
    reporter_name: form.reporter_name || null,
    reporter_email: form.reporter_email || null,
    attachment_url: form.attachment_url || null,
    status: form.status || "Submitted",
    submitted_at: new Date().toISOString(),
  };
}

export async function createSafetyReport(supabase, form) {
  const reportNo = await getNextReportNumber(supabase);
  const payload = buildSafetyReportPayload(form, reportNo);

  const { data, error } = await supabase
    .from("safety_reports")
    .insert(payload)
    .select()
    .single();

  if (error) {
    throw new Error(error.message || "Unable to submit safety report.");
  }

  return data;
}
