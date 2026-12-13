import React, { createContext, useContext } from "react";
import { supabase } from "../lib/supabase";
import { useOfflineReportSync } from "../offline/useOfflineReportSync";
import OfflineSyncBanner from "./OfflineSyncBanner";

const OfflineSyncContext = createContext(null);

export function OfflineSyncProvider({ children }) {
  const sync = useOfflineReportSync(supabase);

  return (
    <OfflineSyncContext.Provider value={sync}>
      <OfflineSyncBanner
        isOnline={sync.isOnline}
        pendingCount={sync.pendingCount}
        isSyncing={sync.isSyncing}
        onSync={sync.runSync}
      />
      {children}
    </OfflineSyncContext.Provider>
  );
}

export function useOfflineSyncStatus() {
  const value = useContext(OfflineSyncContext);

  if (!value) {
    throw new Error(
      "useOfflineSyncStatus must be used inside OfflineSyncProvider"
    );
  }

  return value;
}
