import { createSafetyReport } from "./services/safetyReportService";

async function handleSubmit(event) {
  event.preventDefault();

  if (isSubmitting) return;

  setIsSubmitting(true);
  setErrorMessage("");

  try {
    const savedReport = await createSafetyReport(supabase, form);

    alert(`Report ${savedReport.report_no} submitted successfully.`);
    navigate("/reports");
  } catch (error) {
    console.error("Submit report error:", error);
    setErrorMessage(error.message || "Unable to submit report.");
  } finally {
    setIsSubmitting(false);
  }
}
