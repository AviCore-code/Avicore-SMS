import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { listReports, updateReportStatus } from "../services/reportService.js";
import { areAllCapaActionsComplete } from "../domain/workflow.js";
import { listHazardsForReport } from "../services/hazardLogService.js";

function TolerabilityBadge({ tolerability }) {
  if (!tolerability) return <span className="workflow-status">Not assessed</span>;
  return <span className={`risk-badge risk-${tolerability.toLowerCase()}`}>{tolerability}</span>;
}

// Read-only cross-reference: shows which hazards this report's corrective actions are
// meant to control, and where each hazard currently stands in the Hazard and Threat Log
// (Further Mitigation, revised tolerability, risk acceptance). This closes the visibility
// loop between "we completed the CAPA action" and "the hazard register reflects it" without
// duplicating data entry — updating the hazard's own Risk Assessment still happens in the
// Hazard and Threat Log page.
function LinkedHazardStatusPanel({ reportId }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    listHazardsForReport(reportId)
      .then((data) => { if (active) setLinks(data); })
      .catch((e) => { if (active) setError(e.message || "Unable to load linked hazards."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reportId]);

  if (loading) return null;
  if (error) return <div className="error-message">{error}</div>;
  if (!links.length) return null;

  return (
    <section className="panel hazard-link-panel spacing-top">
      <h2>Hazards This CAPA Addresses</h2>
      <p className="hazard-link-hint">Linked from the Hazard and Threat Log. Completing the actions below does not close these automatically — update Further Mitigation and record risk acceptance in the Hazard and Threat Log once the corrective action is verified effective.</p>
      <ul className="hazard-link-list">
        {links.map((l) => {
          const h = l.hazard_threat_log;
          const assessment = h?.hazard_risk_assessment;
          const tolerability = assessment?.revised_tolerability || assessment?.current_tolerability;
          const needsAcceptance = tolerability && tolerability !== "ACCEPTABLE" && !assessment?.accepted_by;
          return (
            <li key={l.id}>
              <div>
                <strong>{h?.hazard_no}</strong> — {h?.hazard_description}
                {assessment?.further_mitigation && <small className="hazard-link-note">Further mitigation on file: {assessment.further_mitigation}</small>}
                {needsAcceptance && <small className="hazard-link-note hazard-flag">Risk acceptance still pending on this hazard</small>}
              </div>
              <div className="hazard-link-meta">
                <TolerabilityBadge tolerability={tolerability} />
                <span className="workflow-status">{h?.status}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function Capa() {
  const [reports, setReports] = useState([]);
  const [reportId, setReportId] = useState("");
  const [actions, setActions] = useState([]);
  const [form, setForm] = useState({ action: "", owner_email: "", due_date: "" });
  const [selectedReport, setSelectedReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => { listReports().then((r) => setReports(r.filter((x) => ["CAPA", "EFFECTIVENESS_CHECK"].includes(x.status)))); }, []);

  async function loadActions(id) {
    setReportId(id);
    setSelectedReport(reports.find((report) => report.id === id) || null);
    if (!id) return setActions([]);
    const { data, error: loadError } = await supabase.from("capa_actions").select("*").eq("report_id", id).order("created_at");
    if (loadError) return setError(loadError.message);
    setActions(data || []);
  }

  async function add(event) {
    event.preventDefault();
    const { error } = await supabase.from("capa_actions").insert({ report_id: reportId, ...form });
    if (error) return setError(error.message);
    setForm({ action: "", owner_email: "", due_date: "" });
    await loadActions(reportId);
  }

  async function complete(id) {
    const { error: updateError } = await supabase.from("capa_actions").update({ status: "COMPLETED", completed_at: new Date().toISOString() }).eq("id", id);
    if (updateError) return setError(updateError.message);
    await loadActions(reportId);
  }

  async function startEffectivenessCheck() {
    if (!areAllCapaActionsComplete(actions)) return setError("Complete every CAPA action before effectiveness review.");
    try { setError(""); await updateReportStatus(reportId, "CAPA", "EFFECTIVENESS_CHECK", "CAPA_ACTIONS_COMPLETED"); setSelectedReport((report) => ({ ...report, status: "EFFECTIVENESS_CHECK" })); await loadActions(reportId); }
    catch (err) { setError(err?.message || "Unable to start effectiveness review."); }
  }

  async function recordEffectiveness(effective) {
    try { setError(""); await updateReportStatus(reportId, "EFFECTIVENESS_CHECK", effective ? "CLOSED" : "CAPA", effective ? "CAPA_EFFECTIVE_AND_CLOSED" : "CAPA_INEFFECTIVE_REOPENED"); setReportId(""); setSelectedReport(null); setActions([]); }
    catch (err) { setError(err?.message || "Unable to record effectiveness."); }
  }

  return (
    <>
      <div className="page-heading"><div><h1>CAPA</h1><p>Corrective and preventive actions</p></div></div>
      {error && <div className="error-message">{error}</div>}
      <section className="panel"><label>Report<select value={reportId} onChange={(e) => loadActions(e.target.value)}><option value="">Select report</option>{reports.map((r) => <option key={r.id} value={r.id}>{r.report_no} — {r.title}</option>)}</select></label></section>
      {reportId && <form className="panel form-grid spacing-top" onSubmit={add}><label className="full">Action<input value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} required /></label><label>Owner email<input type="email" value={form.owner_email} onChange={(e) => setForm({ ...form, owner_email: e.target.value })} required /></label><label>Due date<input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} required /></label><div className="form-actions full"><button>Add Action</button></div></form>}
      {reportId && <section className="panel spacing-top"><div className="table-wrap"><table><thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>{actions.map((a) => <tr key={a.id}><td>{a.action}</td><td>{a.owner_email}</td><td>{a.due_date}</td><td>{a.status}</td><td>{a.status !== "COMPLETED" && <button onClick={() => complete(a.id)}>Complete</button>}</td></tr>)}</tbody></table></div></section>}
      {reportId && <LinkedHazardStatusPanel reportId={reportId} />}
      {selectedReport?.status === "CAPA" && <section className="panel spacing-top"><h2>CAPA completion gate</h2><p>All assigned actions must be completed before effectiveness verification.</p><button onClick={startEffectivenessCheck} disabled={!areAllCapaActionsComplete(actions)}>Start Effectiveness Check</button></section>}
      {selectedReport?.status === "EFFECTIVENESS_CHECK" && <section className="panel spacing-top"><h2>Effectiveness review</h2><p>Verify evidence and confirm whether the corrective actions control the hazard.</p><div className="queue-actions"><button className="danger" onClick={() => recordEffectiveness(false)}>Ineffective — Reopen CAPA</button><button onClick={() => recordEffectiveness(true)}>Effective — Close Report</button></div></section>}
    </>
  );
}
