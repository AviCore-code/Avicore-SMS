import React, { useEffect } from "react";
import { supabase } from "../lib/supabase";
import OfflineQueueStatus from "../components/OfflineQueueStatus";
import { installAutomaticReportSync } from "../offlineReports/syncPendingReports";

export default function AppSyncExample({ children }) {
  useEffect(() => {
    const uninstall = installAutomaticReportSync(supabase);
    return uninstall;
  }, []);

  return (
    <>
      <OfflineQueueStatus supabase={supabase} />
      {children}
    </>
  );
}
