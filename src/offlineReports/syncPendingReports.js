import {
  deletePendingReport,
  getPendingReports,
  updatePendingReport,
} from "./offlineReportDb";

let syncRunning = false;

export async function syncPendingReports(supabase) {
  if (syncRunning || !navigator.onLine) {
    return {
      skipped: true,
      reason: syncRunning ? "already-running" : "offline",
    };
  }

  syncRunning = true;

  const result = {
    total: 0,
    synced: 0,
    failed: 0,
    errors: [],
  };

  try {
    const pendingReports = await getPendingReports();
    result.total = pendingReports.length;

    for (const record of pendingReports) {
      try {
        await updatePendingReport(record.local_id, {
          sync_status: "syncing",
          sync_attempts: Number(record.sync_attempts || 0) + 1,
          last_error: null,
        });

        const { error } = await supabase
          .from("safety_reports")
          .insert(record.payload);

        if (error) {
          throw error;
        }

        await deletePendingReport(record.local_id);
        result.synced += 1;
      } catch (error) {
        result.failed += 1;
        result.errors.push({
          local_id: record.local_id,
          message: error?.message || String(error),
        });

        await updatePendingReport(record.local_id, {
          sync_status: "failed",
          last_error: error?.message || String(error),
        });
      }
    }

    window.dispatchEvent(
      new CustomEvent("avicore-sync-complete", {
        detail: result,
      })
    );

    return result;
  } finally {
    syncRunning = false;
  }
}

export function installAutomaticReportSync(supabase) {
  const runSync = () => {
    syncPendingReports(supabase).catch((error) => {
      console.error("AviCore offline sync failed:", error);
    });
  };

  window.addEventListener("online", runSync);

  if (navigator.onLine) {
    window.setTimeout(runSync, 1000);
  }

  return () => {
    window.removeEventListener("online", runSync);
  };
}
