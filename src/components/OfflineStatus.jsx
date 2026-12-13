import React from "react";
import { useOfflineSync } from "../offline/useOfflineSync";
import "./OfflineStatus.css";

export default function OfflineStatus({ supabase }) {
  const {
    isOnline,
    pendingCount,
    isSyncing,
    syncNow,
  } = useOfflineSync(supabase);

  return (
    <div
      className={`offline-status ${isOnline ? "online" : "offline"}`}
      role="status"
      aria-live="polite"
    >
      <span className="offline-status__dot" />

      <span>
        {isOnline ? "Online" : "Offline"}
        {pendingCount > 0 ? ` • ${pendingCount} pending` : ""}
      </span>

      {isOnline && pendingCount > 0 && (
        <button
          type="button"
          onClick={syncNow}
          disabled={isSyncing}
        >
          {isSyncing ? "Syncing…" : "Sync now"}
        </button>
      )}
    </div>
  );
}
