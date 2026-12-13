import React from "react";

export default function OfflineSyncBanner({
  isOnline,
  pendingCount,
  isSyncing,
  onSync,
}) {
  if (isOnline && pendingCount === 0) return null;

  const background = isOnline ? "#eff6ff" : "#7c2d12";
  const color = isOnline ? "#1e3a8a" : "#ffffff";

  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 16px",
        background,
        color,
        fontSize: 13,
        fontWeight: 700,
        boxShadow: "0 1px 4px rgba(0,0,0,0.15)",
      }}
    >
      <div>
        {!isOnline
          ? `OFFLINE MODE — ${pendingCount} report(s) waiting to sync`
          : isSyncing
            ? `SYNCING — uploading ${pendingCount} pending report(s)`
            : `${pendingCount} report(s) pending synchronization`}
      </div>

      {isOnline && pendingCount > 0 && (
        <button
          type="button"
          onClick={onSync}
          disabled={isSyncing}
          style={{
            border: 0,
            borderRadius: 8,
            padding: "7px 12px",
            cursor: isSyncing ? "not-allowed" : "pointer",
            fontWeight: 800,
          }}
        >
          {isSyncing ? "SYNCING..." : "SYNC NOW"}
        </button>
      )}
    </div>
  );
}
