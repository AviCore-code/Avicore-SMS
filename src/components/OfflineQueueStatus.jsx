import React, { useCallback, useEffect, useState } from "react";
import { getPendingReportCount } from "../offlineReports/offlineReportDb";
import { syncPendingReports } from "../offlineReports/syncPendingReports";

export default function OfflineQueueStatus({ supabase }) {
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshCount = useCallback(async () => {
    try {
      setPendingCount(await getPendingReportCount());
    } catch (error) {
      console.error("Unable to read offline queue:", error);
    }
  }, []);

  useEffect(() => {
    refreshCount();

    window.addEventListener("avicore-offline-queue-changed", refreshCount);
    window.addEventListener("avicore-sync-complete", refreshCount);
    window.addEventListener("online", refreshCount);
    window.addEventListener("offline", refreshCount);

    return () => {
      window.removeEventListener("avicore-offline-queue-changed", refreshCount);
      window.removeEventListener("avicore-sync-complete", refreshCount);
      window.removeEventListener("online", refreshCount);
      window.removeEventListener("offline", refreshCount);
    };
  }, [refreshCount]);

  async function handleSyncNow() {
    if (!navigator.onLine || syncing) return;

    setSyncing(true);

    try {
      await syncPendingReports(supabase);
      await refreshCount();
    } finally {
      setSyncing(false);
    }
  }

  if (pendingCount === 0 && navigator.onLine) {
    return null;
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 14px",
        background: navigator.onLine ? "#eff6ff" : "#fff7ed",
        border: navigator.onLine
          ? "1px solid #bfdbfe"
          : "1px solid #fed7aa",
        borderRadius: 10,
        marginBottom: 16,
      }}
    >
      <div>
        <strong>
          {navigator.onLine ? "Pending synchronization" : "Offline mode"}
        </strong>
        <div style={{ fontSize: 13, marginTop: 2 }}>
          {pendingCount} safety report{pendingCount === 1 ? "" : "s"} waiting
          to upload
        </div>
      </div>

      {navigator.onLine && pendingCount > 0 && (
        <button type="button" onClick={handleSyncNow} disabled={syncing}>
          {syncing ? "SYNCING..." : "SYNC NOW"}
        </button>
      )}
    </div>
  );
}
