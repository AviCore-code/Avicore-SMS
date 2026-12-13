import React, { useState } from "react";
import { submitSafetyReportOfflineFirst } from "./offlineSafetyReportService";
import OfflineStatus from "../components/OfflineStatus";
import { supabase } from "../lib/supabase";

export default function OfflineUsageExample() {
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (formValues) => {
    setSaving(true);

    try {
      const result = await submitSafetyReportOfflineFirst({
        supabase,
        report: {
          ...formValues,
          status: formValues.status || "submitted",
          submitted_at: new Date().toISOString(),
        },
      });

      if (result.queued) {
        alert("Saved offline. The report will sync when internet returns.");
      } else {
        alert("Report submitted successfully.");
      }
    } catch (error) {
      console.error(error);
      alert(error.message || "Unable to save report.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <OfflineStatus supabase={supabase} />
      {/* Call handleSubmit(formValues) from your existing form */}
      <button disabled={saving} onClick={() => handleSubmit({
        title: "Offline test report",
        event_date: new Date().toISOString().slice(0, 10),
        department: "Flight Operations",
        report_type: "Hazard",
      })}>
        {saving ? "Saving..." : "Create offline test report"}
      </button>
    </>
  );
}
