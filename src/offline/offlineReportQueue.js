import {
  addPendingReport,
  countPendingReports,
  deletePendingReport,
  getPendingReports,
  updatePendingReport,
} from "./offlineReportDb";

export const OFFLINE_REPORT_EVENT = "avicore-offline-report-change";

function notifyQueueChanged() {
  window.dispatchEvent(new CustomEvent(OFFLINE_REPORT_EVENT));
}

export async function queueSafetyReport(payload, errorMessage = null) {
  const record = await addPendingReport({
    payload,
    sync_status: "pending",
    sync_attempts: 0,
    last_error: errorMessage,
  });

  notifyQueueChanged();
  return record;
}

export async function getOfflineQueueCount() {
  return countPendingReports();
}

export async function syncPendingSafetyReports(supabase) {
  if (!navigator.onLine) {
    return {
      synced: 0,
      failed: 0,
      remaining: await countPendingReports(),
    };
  }

  const reports = await getPendingReports();
  let synced = 0;
  let failed = 0;

  for (const report of reports) {
    try {
      await updatePendingReport(report.local_id, {
        sync_status: "syncing",
        sync_attempts: (report.sync_attempts || 0) + 1,
        last_error: null,
      });

      const payload = {
        ...report.payload,

        // Local-only fields must never be sent to Supabase.
        local_id: undefined,
        sync_status: undefined,
        offline_created_at: undefined,
      };

      const { data, error } = await supabase
        .from("safety_reports")
        .insert(payload)
        .select()
        .single();

      if (error) {
        throw error;
      }

      await deletePendingReport(report.local_id);
      synced += 1;

      console.info("Offline report synced:", {
        localId: report.local_id,
        serverId: data?.id,
      });
    } catch (error) {
      failed += 1;

      await updatePendingReport(report.local_id, {
        sync_status: "failed",
        last_error: error?.message || "Unknown synchronization error",
      });

      console.error("Offline report sync failed:", report.local_id, error);
    }
  }

  notifyQueueChanged();

  return {
    synced,
    failed,
    remaining: await countPendingReports(),
  };
}
