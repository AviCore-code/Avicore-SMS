import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listReports, updateReportStatus } from "../services/reportService.js";
import { reportAge } from "../domain/reportProcessing.js";

export default function ReviewQueue() {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");

  async function load() {
    try { setReports((await listReports()).filter((r) => r.status === "GATEKEEPER_REVIEW").sort((a, b) => String(a.submitted_at || a.created_at).localeCompare(String(b.submitted_at || b.created_at)))); }
    catch (err) { setError(err?.message || "Unable to load review queue."); }
  }

  useEffect(() => { load(); }, []);

  async function accept(report) {
    try { setError(""); await updateReportStatus(report.id, report.status, "INVESTIGATION", "GATEKEEPER_ACCEPTED"); await load(); }
    catch (err) { setError(err?.message || "Unable to accept report."); }
  }

  async function reject(report) {
    const reason=window.prompt("Reason for rejection / closure");
    if (!reason?.trim()) return;
    try { setError(""); await updateReportStatus(report.id, report.status, "CLOSED", `GATEKEEPER_REJECTED: ${reason.trim()}`); await load(); }
    catch (err) { setError(err?.message || "Unable to reject report."); }
  }

  return (
    <>
      <div className="page-heading"><div><h1>Gate Keeper Review</h1><p>{reports.length} report(s) pending</p></div></div>
      {error && <div className="error-message">{error}</div>}
      <div className="queue-grid">
        {reports.map((r) => <article className="panel queue-card" key={r.id}><div><span>{r.report_no}</span>{reportAge(r) && <span className={`age-badge ${reportAge(r).band}`}>Waiting {reportAge(r).label}</span>}<h2><Link to={`/reports/${r.id}`}>{r.title}</Link></h2><p>{r.report_type||r.category||"Uncategorised"} · {r.location}</p></div><span className={`risk ${(r.risk||"LOW").toLowerCase()}`}>{r.risk||"LOW"}</span><div className="queue-actions"><button className="danger" onClick={() => reject(r)}>Reject</button><button onClick={() => accept(r)}>Accept & Assign</button></div></article>)}
      </div>
    </>
  );
}
