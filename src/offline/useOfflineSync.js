import { useCallback, useEffect, useState } from "react";
import { getPendingQueue } from "./offlineDb";
import { syncOfflineQueue } from "./syncEngine";

export function useOfflineSync(supabase) {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const refreshPendingCount = useCallback(async () => {
    const rows = await getPendingQueue();
    setPendingCount(rows.length);
  }, []);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) return;

    setIsSyncing(true);
    try {
      await syncOfflineQueue(supabase);
      await refreshPendingCount();
    } finally {
      setIsSyncing(false);
    }
  }, [refreshPendingCount, supabase]);

  useEffect(() => {
    const onlineHandler = async () => {
      setIsOnline(true);
      await syncNow();
    };

    const offlineHandler = () => setIsOnline(false);

    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);

    refreshPendingCount();
    if (navigator.onLine) syncNow();

    return () => {
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
    };
  }, [refreshPendingCount, syncNow]);

  return {
    isOnline,
    pendingCount,
    isSyncing,
    syncNow,
    refreshPendingCount,
  };
}
