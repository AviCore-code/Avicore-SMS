import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { normalizeSafetyReport } from "../offlineReports/normalizeSafetyReport";
import { submitSafetyReport } from "../offlineReports/submitSafetyReport";

export default function NewSafetyReportSubmitExample({
  formData,
  currentUser,
}) {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting) return;

    setSubmitting(true);
    setMessage("");
    setErrorMessage("");

    try {
      const reportData = normalizeSafetyReport(formData, currentUser);

      const result = await submitSafetyReport({
        supabase,
        reportData,
      });

      if (result.queued) {
        setMessage(
          "Report saved offline. It will upload automatically after reconnection."
        );

        window.setTimeout(() => {
          navigate("/reports", { replace: true });
        }, 1200);

        return;
      }

      setMessage("Safety report submitted successfully.");

      window.setTimeout(() => {
        navigate("/reports", { replace: true });
      }, 800);
    } catch (error) {
      console.error("Submit safety report failed:", error);

      setErrorMessage(
        error?.message || "Unable to submit the safety report."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* Put your existing report fields here */}

      {message && (
        <div
          style={{
            padding: 12,
            marginBottom: 12,
            borderRadius: 8,
            background: "#ecfdf5",
            color: "#166534",
          }}
        >
          {message}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            padding: 12,
            marginBottom: 12,
            borderRadius: 8,
            background: "#fef2f2",
            color: "#991b1b",
          }}
        >
          {errorMessage}
        </div>
      )}

      <button type="submit" disabled={submitting}>
        {submitting ? "SAVING..." : "SUBMIT REPORT"}
      </button>
    </form>
  );
}
