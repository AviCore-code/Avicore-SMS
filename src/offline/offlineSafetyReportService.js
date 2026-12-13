import { addToSyncQueue } from "./offlineDb";

export async function submitSafetyReportOfflineFirst({
  supabase,
  report,
}) {
  if (!report?.title || !report?.event_date) {
    throw new Error("Title and event date are required.");
  }

  const payload = {
    ...report,
    created_at: report.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (navigator.onLine) {
    const { data, error } = await supabase
      .from("safety_reports")
      .insert(payload)
      .select()
      .single();

    if (!error) {
      return {
        mode: "online",
        queued: false,
        data,
      };
    }

    // Network-like failures fall back to local queue.
    const message = String(error.message || "").toLowerCase();
    const isNetworkFailure =
      message.includes("fetch") ||
      message.includes("network") ||
      message.includes("failed to fetch");

    if (!isNetworkFailure) throw error;
  }

  const queueId = await addToSyncQueue({
    table: "safety_reports",
    action: "insert",
    payload,
  });

  return {
    mode: "offline",
    queued: true,
    queueId,
    data: payload,
  };
}
