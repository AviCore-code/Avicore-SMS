import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { submitSafetyReport } from "../offline/submitSafetyReport";
import { useOfflineSyncStatus } from "../components/OfflineSyncProvider";

export default function NewSafetyReportSubmitExample() {
  const navigate = useNavigate();
  const { refreshCount } = useOfflineSyncStatus();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // Replace this sample state with the state already used by your form.
  const [form, setForm] = useState({
    report_no: "",
    report_type: "Hazard",
    department: "Ground Operations",
    title: "",
    description: "",
    event_date: "",
    event_time: "",
    likelihood: "Possible",
    severity: "Minor",
    risk_score: 6,
    status: "Submitted",
  });

  async function handleSubmit(event) {
    event.preventDefault();

    if (isSubmitting) return;

    setIsSubmitting(true);
    setMessage("");
    setErrorMessage("");

    try {
      // IMPORTANT:
      // Only include columns that actually exist in your Supabase table.
      const reportPayload = {
        report_no: form.report_no || null,
        report_type: form.report_type,
        department: form.department,
        title: form.title,
        description: form.description,
        event_date: form.event_date || null,
        event_time: form.event_time || null,
        likelihood: form.likelihood,
        severity: form.severity,
        risk_score: Number(form.risk_score || 0),
        status: form.status || "Submitted",
        submitted_at: new Date().toISOString(),
      };

      const result = await submitSafetyReport({
        supabase,
        reportPayload,
      });

      await refreshCount();
      setMessage(result.message);

      if (result.queued) {
        // Let the user see the offline-success message before navigating.
        window.setTimeout(() => {
          navigate("/reports", {
            replace: true,
            state: {
              offlineSaved: true,
              localId: result.localId,
            },
          });
        }, 1000);
      } else {
        navigate("/reports", {
          replace: true,
          state: {
            submitted: true,
            report: result.data,
          },
        });
      }
    } catch (error) {
      console.error("Submit report failed:", error);
      setErrorMessage(
        error?.message || "Unable to submit the safety report."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* Keep all of your existing form fields here. */}

      {message && (
        <div
          style={{
            marginBottom: 12,
            padding: 12,
            borderRadius: 8,
            background: "#ecfdf5",
            color: "#166534",
            fontWeight: 700,
          }}
        >
          {message}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            marginBottom: 12,
            padding: 12,
            borderRadius: 8,
            background: "#fef2f2",
            color: "#991b1b",
            fontWeight: 700,
          }}
        >
          {errorMessage}
        </div>
      )}

      <button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "SAVING..." : "SUBMIT REPORT"}
      </button>
    </form>
  );
}
