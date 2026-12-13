export function normalizeSafetyReport(formData, currentUser) {
  const likelihood = Number(formData.likelihood || 0);
  const severity = Number(formData.severity || 0);

  return {
    report_no: formData.report_no || null,
    report_type: formData.report_type || "",
    department: formData.department || "",
    title: formData.title || "",
    description: formData.description || "",
    event_date: formData.event_date || null,
    event_time: formData.event_time || null,

    // Production schema
    likelihood,
    severity,
    risk_score: likelihood * severity,

    status: formData.status || "SUBMITTED",
    submitted_at: new Date().toISOString(),

    // Optional fields. Remove any field not present in your table.
    aircraft_registration: formData.aircraft_registration || null,
    location: formData.location || null,
    submitted_by: currentUser?.id || null,
    reporter_email: currentUser?.email || null,
  };
}
