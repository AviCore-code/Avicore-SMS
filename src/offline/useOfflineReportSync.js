import { useCallback, useEffect, useState } from "react";
import {
  getOfflineQueueCount,
  OFFLINE_REPORT_EVENT,
  syncPendingSafetyReports,
} from "./offlineReportQueue";

export function useOfflineReportSync(supabase) {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState(null);

  const refreshCount = useCallback(async () => {
    const count = await getOfflineQueueCount();
    setPendingCount(count);
  }, []);

  const runSync = useCallback(async () => {
    if (!navigator.onLine || isSyncing) return;

    setIsSyncing(true);

    try {
      const result = await syncPendingSafetyReports(supabase);
      setLastSyncResult(result);
      await refreshCount();
    } finally {
      setIsSyncing(false);
    }
  }, [supabase, isSyncing, refreshCount]);

  useEffect(() => {
    refreshCount();

    const handleOnline = async () => {
      setIsOnline(true);
      await runSync();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleQueueChange = () => {
      refreshCount();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(OFFLINE_REPORT_EVENT, handleQueueChange);

    if (navigator.onLine) {
      runSync();
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(
        OFFLINE_REPORT_EVENT,
        handleQueueChange
      );
    };
  }, [refreshCount, runSync]);

  return {
    isOnline,
    pendingCount,
    isSyncing,
    lastSyncResult,
    runSync,
    refreshCount,
  };
}
