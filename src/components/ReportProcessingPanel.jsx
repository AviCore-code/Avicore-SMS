import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { assessRisk } from "../domain/risk.js";
import {
  ALLOCATION_ROLES, CAA_DECISIONS, CAAT_DEADLINE_HOURS, caaDecisionProblems, caaStatus, caaSubmissionProblems,
  evaluationProblems, processingRights, reportAge
} from "../domain/reportProcessing.js";
import {
  addAllocation, addLink, getProcessingBundle, listPeople, listReportsForLinking, removeAllocation, removeLink,
  saveCaaDecision, saveCaaSubmission, saveEvaluation
} from "../services/reportProcessingService.js";

const SCALE = [1, 2, 3, 4, 5];

export default function ReportProcessingPanel({ report, role, userId }) {
  const [bundle, setBundle] = useState(null);
  const [people, setPeople] = useState([]);
  const [reports, setReports] = useState([]);
  const [error, setError] = useState("");
  const [allocForm, setAllocForm] = useState({ user_id: "", role: "RISK_EVALUATOR" });
  const [linkForm, setLinkForm] = useState({ related_report_id: "", note: "" });
  const [decision, setDecision] = useState(null);
  const [submission, setSubmission] = useState(null);
  const [evaluation, setEvaluation] = useState(null);

  async function load() {
    try { setBundle(await getProcessingBundle(report.id)); }
    catch (e) { setError(e?.message || "Unable to load report processing."); }
  }
  useEffect(() => { load(); }, [report.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const rights = processingRights(role, userId, bundle?.allocations);
  useEffect(() => {
    if (!rights.allocate) return;
    listPeople().then(setPeople).catch(() => setPeople([]));
    listReportsForLinking().then((rows) => setReports(rows.filter((r) => r.id !== report.id))).catch(() => setReports([]));
  }, [rights.allocate, report.id]);

  if (!bundle) return error ? <div className="error-message">{error}</div> : null;

  const p = bundle.processing;
  const caa = caaStatus(p, report);
  const age = reportAge(report);
  const name = (id) => id === userId ? "You" : (people.find((x) => x.id === id)?.full_name || "Assigned person");
  const evaluated = p?.evaluated_likelihood && p?.evaluated_severity ? assessRisk(p.evaluated_likelihood, p.evaluated_severity) : null;

  async function run(action, problems, done) {
    if (problems?.length) { setError(problems.join(" ")); return; }
    try { setError(""); await action(); done?.(); await load(); }
    catch (e) { setError(e?.message || "Unable to save."); }
  }

  return (
    <section className="panel hazard-link-panel report-processing">
      <div className="panel-header">
        <div>
          <h2>Report processing</h2>
          <p>Who handles this report, CAAT reporting and the evaluated risk.</p>
        </div>
        {age && <span className={`age-badge ${age.band}`}>Waiting {age.label}</span>}
      </div>
      {error && <div className="error-message">{error}</div>}

      <div className="processing-grid">
        <div>
          <h3>Allocated people</h3>
          <ul className="ra-mitigations">
            {bundle.allocations.map((a) => (
              <li key={a.id}>
                <strong>{ALLOCATION_ROLES[a.role]}</strong> · {name(a.user_id)}
                {rights.allocate && <> <button type="button" className="link-button" onClick={() => run(() => removeAllocation(a.id))}>Remove</button></>}
              </li>
            ))}
            {!bundle.allocations.length && <li className="dashboard-empty">Nobody allocated yet.</li>}
          </ul>
          {rights.allocate && (
            <div className="processing-inline">
              <select value={allocForm.role} onChange={(e) => setAllocForm({ ...allocForm, role: e.target.value })}>
                {Object.entries(ALLOCATION_ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <select value={allocForm.user_id} onChange={(e) => setAllocForm({ ...allocForm, user_id: e.target.value })}>
                <option value="">Choose a person…</option>
                {people.map((x) => <option key={x.id} value={x.id}>{x.full_name}{x.department ? ` · ${x.department}` : ""}</option>)}
              </select>
              <button type="button" disabled={!allocForm.user_id} onClick={() => run(() => addAllocation(report.id, allocForm.user_id, allocForm.role), null, () => setAllocForm({ ...allocForm, user_id: "" }))}>Allocate</button>
            </div>
          )}
          <p className="moc-hint">Allocated people can open this report even when it is confidential.</p>
        </div>

        <div>
          <h3>CAAT reporting</h3>
          <p>
            <span className={caa.overdue ? "hazard-flag" : "workflow-status"}>{caa.label}</span>
            {caa.due && !["submitted", "not_reportable"].includes(caa.key) && <> · due {caa.due.toLocaleString()}</>}
          </p>
          {p?.caa_decision_note && <p className="pre-line"><small>{p.caa_decision_note}</small></p>}
          {rights.caa && !decision && !submission && (
            <div className="form-actions">
              <button type="button" className="secondary" onClick={() => setDecision({ caa_decision: p?.caa_decision === "PENDING" || !p ? "REPORTABLE" : p.caa_decision, caa_decision_note: p?.caa_decision_note || "" })}>{p?.caa_decision && p.caa_decision !== "PENDING" ? "Change decision" : "Decide"}</button>
              {p?.caa_decision === "REPORTABLE" && !p.caa_submitted_at && <button type="button" onClick={() => setSubmission({ caa_submitted_at: new Date().toISOString().slice(0, 10), caa_reference: "" })}>Record sent to CAAT</button>}
            </div>
          )}
          {decision && (
            <div className="quality-form">
              <label>Decision
                <select value={decision.caa_decision} onChange={(e) => setDecision({ ...decision, caa_decision: e.target.value })}>
                  {["REPORTABLE", "NOT_REPORTABLE"].map((k) => <option key={k} value={k}>{CAA_DECISIONS[k]}</option>)}
                </select>
              </label>
              <label className="full">{decision.caa_decision === "NOT_REPORTABLE" ? "Reason it is not reportable" : "Note (optional)"}<textarea rows="2" value={decision.caa_decision_note} onChange={(e) => setDecision({ ...decision, caa_decision_note: e.target.value })} /></label>
              <div className="form-actions full">
                <button type="button" onClick={() => run(() => saveCaaDecision(report.id, decision), caaDecisionProblems(decision), () => setDecision(null))}>Save decision</button>
                <button type="button" className="secondary" onClick={() => setDecision(null)}>Cancel</button>
              </div>
            </div>
          )}
          {submission && (
            <div className="quality-form">
              <label>Date sent<input type="date" value={submission.caa_submitted_at} onChange={(e) => setSubmission({ ...submission, caa_submitted_at: e.target.value })} /></label>
              <label>CAAT reference<input value={submission.caa_reference} onChange={(e) => setSubmission({ ...submission, caa_reference: e.target.value })} /></label>
              <div className="form-actions full">
                <button type="button" onClick={() => run(() => saveCaaSubmission(report.id, submission), caaSubmissionProblems(p, submission), () => setSubmission(null))}>Save</button>
                <button type="button" className="secondary" onClick={() => setSubmission(null)}>Cancel</button>
              </div>
            </div>
          )}
          <p className="moc-hint">Reportable occurrences are due {CAAT_DEADLINE_HOURS} hours after the report was submitted.</p>
        </div>

        <div>
          <h3>Evaluated risk</h3>
          <p>
            Reporter: {report.risk_score ? `${report.risk_score} (${report.risk || "—"})` : "not given"}
            {" · "}Evaluated: {evaluated ? <span className={`risk ${evaluated.level.toLowerCase()}`}>{evaluated.score} · {evaluated.level}</span> : "not yet"}
          </p>
          {p?.evaluation_note && <p className="pre-line"><small>{p.evaluation_note}</small></p>}
          {rights.evaluate && !evaluation && <button type="button" className="secondary" onClick={() => setEvaluation({ evaluated_likelihood: p?.evaluated_likelihood || report.likelihood || "", evaluated_severity: p?.evaluated_severity || report.severity || "", evaluation_note: p?.evaluation_note || "" })}>{evaluated ? "Re-evaluate" : "Evaluate risk"}</button>}
          {evaluation && (
            <div className="quality-form">
              <label>Likelihood<select value={evaluation.evaluated_likelihood} onChange={(e) => setEvaluation({ ...evaluation, evaluated_likelihood: e.target.value })}><option value="">—</option>{SCALE.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <label>Severity<select value={evaluation.evaluated_severity} onChange={(e) => setEvaluation({ ...evaluation, evaluated_severity: e.target.value })}><option value="">—</option>{SCALE.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
              <label className="full">Reasoning<textarea rows="2" value={evaluation.evaluation_note} onChange={(e) => setEvaluation({ ...evaluation, evaluation_note: e.target.value })} /></label>
              <div className="form-actions full">
                <button type="button" onClick={() => run(() => saveEvaluation(report.id, evaluation), evaluationProblems(evaluation), () => setEvaluation(null))}>Save evaluation</button>
                <button type="button" className="secondary" onClick={() => setEvaluation(null)}>Cancel</button>
              </div>
            </div>
          )}
        </div>

        <div>
          <h3>Related reports</h3>
          <ul className="ra-mitigations">
            {bundle.links.map((l) => (
              <li key={l.id}>
                <Link to={`/reports/${l.report.id}`}>{l.report.report_no} · {l.report.title}</Link>{l.note ? ` — ${l.note}` : ""}
                {rights.link && <> <button type="button" className="link-button" onClick={() => run(() => removeLink(l.id))}>Remove</button></>}
              </li>
            ))}
            {!bundle.links.length && <li className="dashboard-empty">No related reports.</li>}
          </ul>
          {rights.link && (
            <div className="processing-inline">
              <select value={linkForm.related_report_id} onChange={(e) => setLinkForm({ ...linkForm, related_report_id: e.target.value })}>
                <option value="">Choose a report…</option>
                {reports.filter((r) => !bundle.links.some((l) => l.report.id === r.id)).map((r) => <option key={r.id} value={r.id}>{r.report_no} · {r.title}</option>)}
              </select>
              <input placeholder="Why related (optional)" value={linkForm.note} onChange={(e) => setLinkForm({ ...linkForm, note: e.target.value })} />
              <button type="button" disabled={!linkForm.related_report_id} onClick={() => run(() => addLink(report.id, linkForm.related_report_id, linkForm.note), null, () => setLinkForm({ related_report_id: "", note: "" }))}>Link</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
