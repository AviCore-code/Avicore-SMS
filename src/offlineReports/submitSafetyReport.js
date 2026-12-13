import { savePendingReport } from "./offlineReportDb";

function isNetworkFailure(error) {
  const text = String(error?.message || error || "").toLowerCase();

  return (
    !navigator.onLine ||
    text.includes("failed to fetch") ||
    text.includes("networkerror") ||
    text.includes("network request failed") ||
    text.includes("load failed")
  );
}

async function insertReportOnline(supabase, reportData) {
  const { data, error } = await supabase
    .from("safety_reports")
    .insert(reportData)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function submitSafetyReport({
  supabase,
  reportData,
}) {
  if (!navigator.onLine) {
    const offlineRecord = await savePendingReport(reportData);

    return {
      mode: "offline",
      queued: true,
      localId: offlineRecord.local_id,
      data: offlineRecord,
    };
  }

  try {
    const inserted = await insertReportOnline(supabase, reportData);

    return {
      mode: "online",
      queued: false,
      data: inserted,
    };
  } catch (error) {
    if (!isNetworkFailure(error)) {
      throw error;
    }

    const offlineRecord = await savePendingReport(reportData);

    return {
      mode: "offline-fallback",
      queued: true,
      localId: offlineRecord.local_id,
      data: offlineRecord,
      originalError: error,
    };
  }
}
