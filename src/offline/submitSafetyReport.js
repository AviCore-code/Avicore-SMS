import { queueSafetyReport } from "./offlineReportQueue";

function isNetworkFailure(error) {
  const message = String(error?.message || "").toLowerCase();

  return (
    !navigator.onLine ||
    error instanceof TypeError ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("load failed")
  );
}

export async function submitSafetyReport({
  supabase,
  reportPayload,
}) {
  /*
   * Production safety_reports schema:
   * report_no
   * report_type
   * department
   * title
   * event_date
   * event_time
   * likelihood
   * severity
   * risk_score
   * status
   * submitted_at
   *
   * Do not send risk_level because it is not a production column.
   */

  const preparedPayload = {
    ...reportPayload,
    submitted_at:
      reportPayload.submitted_at || new Date().toISOString(),
  };

  if (!navigator.onLine) {
    const queued = await queueSafetyReport(preparedPayload);

    return {
      mode: "offline",
      queued: true,
      localId: queued.local_id,
      message:
        "Report saved offline. It will sync automatically when the connection returns.",
    };
  }

  try {
    const { data, error } = await supabase
      .from("safety_reports")
      .insert(preparedPayload)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return {
      mode: "online",
      queued: false,
      data,
      message: "Safety report submitted successfully.",
    };
  } catch (error) {
    if (!isNetworkFailure(error)) {
      throw error;
    }

    const queued = await queueSafetyReport(
      preparedPayload,
      error?.message || "Server unavailable"
    );

    return {
      mode: "offline-fallback",
      queued: true,
      localId: queued.local_id,
      message:
        "Server unavailable. Report saved offline and will sync automatically.",
    };
  }
}
