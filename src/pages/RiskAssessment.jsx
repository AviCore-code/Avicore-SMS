import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { LIKELIHOOD_SCALE, SEVERITY_SCALE } from "../domain/hazardLog.js";
import {
  ASSESSMENT_STATUS_LABELS, MITIGATION_STATUS_LABELS, TOLERABILITY_LABELS,
  checkAssessmentTransition, checkMitigationTransition, highestRisk, isMitigationOverdue,
  isReviewOverdue, isRiskManager, itemNeedsMitigation, scoreStage
} from "../domain/riskAssessment.js";
import {
  addMitigation, createAssessment, deleteItem, deleteMitigation, listActiveProfiles, listAssessmentHistory,
  listAssessments, listOpenFindings, listRecentReports, saveItem, searchOpenHazards, transitionAssessment, transitionMitigation
} from "../services/riskAssessmentService.js";
import { listOpenChanges } from "../services/mocService.js";
import { listBowtiesForAssessment } from "../services/bowtieService.js";

const STAGES = [["initial", "Initial (no controls)"], ["current", "Current (existing controls)"], ["target", "Target (after mitigation)"]];
const EMPTY_ASSESSMENT = { title: "", summary: "", department: "", source_type: "PROACTIVE", source_report_id: "", source_moc_id: "", source_finding_id: "", source_ref: "", risk_owner_id: "" };
const EMPTY_ITEM = { hazard_id: "", hazard: "", consequence: "", existing_controls: "", initial_likelihood: "", initial_severity: "", current_likelihood: "", current_severity: "", target_likelihood: "", target_severity: "" };
const EMPTY_MITIGATION = { action: "", responsible_id: "", due_date: "" };

// Which next steps to offer for an assessment, and the input each needs.
const NEXT_STEPS = {
  DRAFT: [{ to: "MITIGATION", label: "Start mitigation" }],
  MITIGATION: [{ to: "VERIFICATION", label: "Send to verification" }],
  VERIFICATION: [{ to: "PENDING_APPROVAL", label: "Submit for approval" }, { to: "MITIGATION", label: "Back to mitigation", fields: ["comment"], danger: true }],
  PENDING_APPROVAL: [{ to: "APPROVED", label: "Approve", fields: ["approval_note", "review_date"] }, { to: "MITIGATION", label: "Send back", fields: ["comment"], danger: true }],
  APPROVED: [{ to: "MITIGATION", label: "Start periodic review (new revision)", fields: ["comment"] }]
};

function RiskBadge({ scored }) {
  if (!scored) return <span className="workflow-status">—</span>;
  return <span className={`risk-badge risk-${scored.tolerability.toLowerCase()}`}>{TOLERABILITY_LABELS[scored.tolerability]} ({scored.score})</span>;
}

function ScoreSelect({ label, value, scale, onChange, disabled }) {
  return (
    <label>{label}
      <select value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {scale.map((s) => <option key={s.value} value={s.value}>{s.value} — {s.label}</option>)}
      </select>
    </label>
  );
}

function ItemForm({ initial, onSave, onCancel, targetOnly }) {
  const [form, setForm] = useState(initial);
  const [hazardQuery, setHazardQuery] = useState("");
  const [hazards, setHazards] = useState([]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (targetOnly) return undefined;
    let active = true;
    const timer = setTimeout(() => { searchOpenHazards(hazardQuery).then((h) => { if (active) setHazards(h); }).catch(() => {}); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [hazardQuery, targetOnly]);

  function pickHazard(id) {
    const h = hazards.find((x) => x.id === id);
    set({ hazard_id: id, hazard: h && !form.hazard ? `${h.hazard_no} ${h.hazard_description}` : form.hazard });
  }

  return (
    <form className="panel quality-form ra-item-form" onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
      {!targetOnly && (
        <>
          <label>Link to Hazard Log (optional)
            <input placeholder="Search hazard no. or description..." value={hazardQuery} onChange={(e) => setHazardQuery(e.target.value)} />
            <select value={form.hazard_id || ""} onChange={(e) => pickHazard(e.target.value)}>
              <option value="">Not linked</option>
              {hazards.map((h) => <option key={h.id} value={h.id}>{h.hazard_no} — {h.hazard_description}</option>)}
              {form.hazard_id && !hazards.some((h) => h.id === form.hazard_id) && <option value={form.hazard_id}>Currently linked hazard</option>}
            </select>
          </label>
          <label>Hazard<input required value={form.hazard} onChange={(e) => set({ hazard: e.target.value })} /></label>
          <label className="full">Consequence (worst credible outcome)<textarea required rows="2" value={form.consequence} onChange={(e) => set({ consequence: e.target.value })} /></label>
          <label className="full">Existing controls<textarea rows="2" value={form.existing_controls || ""} onChange={(e) => set({ existing_controls: e.target.value })} /></label>
        </>
      )}
      {STAGES.filter(([stage]) => !targetOnly || stage === "target").map(([stage, label]) => (
        <fieldset key={stage} className="full hazard-risk-block">
          <legend>{label}</legend>
          <ScoreSelect label="Likelihood" value={form[`${stage}_likelihood`]} scale={LIKELIHOOD_SCALE} onChange={(v) => set({ [`${stage}_likelihood`]: v })} />
          <ScoreSelect label="Severity" value={form[`${stage}_severity`]} scale={SEVERITY_SCALE} onChange={(v) => set({ [`${stage}_severity`]: v })} />
          <div className="hazard-risk-result">Result <RiskBadge scored={scoreStage(form, stage)} /></div>
        </fieldset>
      ))}
      <div className="form-actions full"><button>Save risk item</button><button type="button" className="secondary" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function MitigationRow({ mitigation, assessment, role, userId, personName, canEditStructure, onChanged, onError }) {
  const [action, setAction] = useState(null);
  const [value, setValue] = useState("");
  const options = [
    { to: "IMPLEMENTED", label: "Report implemented", field: "response", fieldLabel: "What was implemented" },
    { to: "EFFECTIVE", label: "Verify effective", field: "verification_note", fieldLabel: "Verification evidence" },
    { to: "NOT_EFFECTIVE", label: "Not effective", field: "verification_note", fieldLabel: "Why it is not effective", danger: true }
  ].filter((o) => checkMitigationTransition({ mitigation, to: o.to, role, userId, assessmentStatus: assessment.status, input: { response: "x", verification_note: "x" } }).allowed);

  async function submit(e) {
    e.preventDefault();
    const input = { [action.field]: value };
    const check = checkMitigationTransition({ mitigation, to: action.to, role, userId, assessmentStatus: assessment.status, input });
    if (!check.allowed) { onError(check.reason); return; }
    try { await transitionMitigation(mitigation, action.to, input); setAction(null); setValue(""); onChanged(); }
    catch (err) { onError(err.message || "Unable to update mitigation."); }
  }

  return (
    <li className="ra-mitigation">
      <div>
        <strong>{mitigation.mitigation_no}</strong> {mitigation.action}
        <small>{personName(mitigation.responsible_id) || "Unassigned"}{mitigation.due_date ? ` · due ${mitigation.due_date}` : ""}{isMitigationOverdue(mitigation) ? " · OVERDUE" : ""}</small>
        {mitigation.response && <small>Response: {mitigation.response}</small>}
        {mitigation.verification_note && <small>Verification: {mitigation.verification_note}</small>}
      </div>
      <div className="ra-mitigation-actions">
        <span className="workflow-status">{MITIGATION_STATUS_LABELS[mitigation.status]}</span>
        {!action && options.map((o) => <button key={o.to} type="button" className={o.danger ? "danger" : ""} onClick={() => setAction(o)}>{o.label}</button>)}
        {canEditStructure && mitigation.status === "OPEN" && !action && (
          <button type="button" className="link-button" onClick={() => deleteMitigation(mitigation.id).then(onChanged).catch((e) => onError(e.message))}>Remove</button>
        )}
      </div>
      {action && (
        <form className="ra-inline-form" onSubmit={submit}>
          <label>{action.fieldLabel}<textarea rows="2" value={value} onChange={(e) => setValue(e.target.value)} /></label>
          <button>{action.label}</button>
          <button type="button" className="secondary" onClick={() => setAction(null)}>Cancel</button>
        </form>
      )}
    </li>
  );
}

function AssessmentDetail({ assessment, role, userId, people, onChanged, onError }) {
  const manager = isRiskManager(role);
  const editable = manager && !["PENDING_APPROVAL", "APPROVED"].includes(assessment.status);
  const canEditStructure = manager && ["DRAFT", "MITIGATION"].includes(assessment.status);
  const [editingItem, setEditingItem] = useState(null);
  const [mitigationFor, setMitigationFor] = useState(null);
  const [mitigationForm, setMitigationForm] = useState(EMPTY_MITIGATION);
  const [step, setStep] = useState(null);
  const [stepInput, setStepInput] = useState({});
  const [history, setHistory] = useState([]);
  const [bowties, setBowties] = useState([]);
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";

  useEffect(() => { listBowtiesForAssessment(assessment.id).then(setBowties).catch(() => setBowties([])); }, [assessment.id]);

  useEffect(() => {
    listAssessmentHistory(assessment.id).then(setHistory).catch(() => setHistory([]));
    setStep(null); setStepInput({}); setEditingItem(null); setMitigationFor(null);
  }, [assessment.id, assessment.status, assessment.revision]);

  const steps = (NEXT_STEPS[assessment.status] || []).filter((s) => {
    const probe = checkAssessmentTransition({ assessment: { ...assessment, risk_owner_id: assessment.risk_owner_id }, items: assessment.items, to: s.to, role, userId, input: { comment: "x", approval_note: "x", review_date: "2099-01-01" } });
    return probe.allowed || (manager && !/^Only/.test(probe.reason));
  });

  async function runStep(e) {
    e.preventDefault();
    const check = checkAssessmentTransition({ assessment, items: assessment.items, to: step.to, role, userId, input: stepInput });
    if (!check.allowed) { onError(check.reason); return; }
    try { await transitionAssessment(assessment, step.to, stepInput); onChanged(); }
    catch (err) { onError(err.message || "Unable to update assessment."); }
  }

  async function saveRiskItem(form) {
    try { await saveItem(assessment.id, form); setEditingItem(null); onChanged(); }
    catch (err) { onError(err.message || "Unable to save risk item."); }
  }

  async function saveMitigation(e) {
    e.preventDefault();
    try { await addMitigation(mitigationFor, mitigationForm); setMitigationFor(null); setMitigationForm(EMPTY_MITIGATION); onChanged(); }
    catch (err) { onError(err.message || "Unable to add mitigation."); }
  }

  return (
    <div className="panel quality-detail ra-detail">
      <h2>{assessment.assessment_no} rev {assessment.revision} — {assessment.title}</h2>
      <dl>
        <dt>Status</dt><dd>{ASSESSMENT_STATUS_LABELS[assessment.status]}{assessment.status_comment ? ` — ${assessment.status_comment}` : ""}</dd>
        <dt>Risk owner</dt><dd>{personName(assessment.risk_owner_id) || (assessment.risk_owner_id === userId ? "You" : "Not assigned")}</dd>
        <dt>Source</dt><dd>{assessment.source_type === "REPORT" && assessment.safety_reports
          ? <Link to={`/reports/${assessment.safety_reports.id}`}>{assessment.safety_reports.report_no} {assessment.safety_reports.title}</Link>
          : assessment.source_type === "MOC" && assessment.moc_changes
            ? <Link to={`/moc?open=${assessment.moc_changes.id}`}>Change {assessment.moc_changes.moc_no} {assessment.moc_changes.title}</Link>
            : assessment.source_type === "FINDING" && assessment.qms_findings
              ? <Link to={`/quality?open=${assessment.qms_findings.id}`}>Finding {assessment.qms_findings.finding_no}</Link>
              : `${assessment.source_type}${assessment.source_ref ? ` · ${assessment.source_ref}` : ""}`}</dd>
        {assessment.summary && <><dt>Scope</dt><dd>{assessment.summary}</dd></>}
        {assessment.review_date && <><dt>Next review</dt><dd>{assessment.review_date}{isReviewOverdue(assessment) ? " · OVERDUE" : ""}</dd></>}
        {assessment.approval_note && <><dt>Risk acceptance</dt><dd>{assessment.approval_note}</dd></>}
        {bowties.length > 0 && <><dt>Bow ties</dt><dd>{bowties.map((b) => <Link key={b.id} className="qrh-hazard-chip" to={`/bowtie?open=${b.id}`}>{b.bowtie_no} {b.title}</Link>)}</dd></>}
      </dl>

      <h3>Risk items</h3>
      <ul className="ra-items">
        {assessment.items.map((item) => (
          <li key={item.id}>
            <div className="ra-item-head">
              <div>
                <strong>{item.hazard}</strong>
                {item.hazard_threat_log && <Link className="qrh-hazard-chip" to="/hazard-log" title={item.hazard_threat_log.hazard_description}>{item.hazard_threat_log.hazard_no}</Link>}
                <small>Consequence: {item.consequence}</small>
                {item.existing_controls && <small>Existing controls: {item.existing_controls}</small>}
              </div>
              <div className="ra-scores">
                {STAGES.map(([stage, label]) => <div key={stage}><small>{label.split(" ")[0]}</small><RiskBadge scored={scoreStage(item, stage)} /></div>)}
              </div>
            </div>
            {editingItem?.id === item.id && <ItemForm initial={editingItem} targetOnly={!canEditStructure} onSave={saveRiskItem} onCancel={() => setEditingItem(null)} />}
            <ul className="ra-mitigations">
              {item.mitigations.map((m) => <MitigationRow key={m.id} mitigation={m} assessment={assessment} role={role} userId={userId} personName={personName} canEditStructure={canEditStructure} onChanged={onChanged} onError={onError} />)}
              {!item.mitigations.length && <li className="dashboard-empty">{itemNeedsMitigation(item) ? "No mitigation yet — this risk is not Acceptable." : "Acceptable with existing controls."}</li>}
            </ul>
            {mitigationFor === item.id && (
              <form className="ra-inline-form" onSubmit={saveMitigation}>
                <label>Mitigation action<textarea required rows="2" value={mitigationForm.action} onChange={(e) => setMitigationForm({ ...mitigationForm, action: e.target.value })} /></label>
                <label>Responsible<select required value={mitigationForm.responsible_id} onChange={(e) => setMitigationForm({ ...mitigationForm, responsible_id: e.target.value })}><option value="">— select —</option>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.department ? ` (${p.department})` : ""}</option>)}</select></label>
                <label>Due date<input type="date" value={mitigationForm.due_date} onChange={(e) => setMitigationForm({ ...mitigationForm, due_date: e.target.value })} /></label>
                <button>Add mitigation</button><button type="button" className="secondary" onClick={() => setMitigationFor(null)}>Cancel</button>
              </form>
            )}
            {editable && !editingItem && mitigationFor !== item.id && (
              <div className="form-actions">
                <button type="button" className="secondary" onClick={() => setEditingItem({ ...EMPTY_ITEM, ...item })}>{canEditStructure ? "Edit item" : "Set target risk"}</button>
                {canEditStructure && <button type="button" className="secondary" onClick={() => setMitigationFor(item.id)}>+ Mitigation</button>}
                {canEditStructure && <button type="button" className="link-button" onClick={() => deleteItem(item.id).then(onChanged).catch((e) => onError(e.message))}>Remove item</button>}
              </div>
            )}
          </li>
        ))}
        {!assessment.items.length && <li className="dashboard-empty">No risk items yet.</li>}
      </ul>
      {canEditStructure && !editingItem && <button type="button" onClick={() => setEditingItem({ ...EMPTY_ITEM })}>+ Add risk item</button>}
      {editingItem && !editingItem.id && <ItemForm initial={editingItem} onSave={saveRiskItem} onCancel={() => setEditingItem(null)} />}

      {steps.length > 0 && !step && (
        <div className="form-actions ra-steps">
          {steps.map((s) => <button key={s.to} type="button" className={s.danger ? "danger" : ""} onClick={() => setStep(s)}>{s.label}</button>)}
        </div>
      )}
      {step && (
        <form className="quality-form ra-step-form" onSubmit={runStep}>
          {(step.fields || []).includes("approval_note") && <label className="full">Risk acceptance note (required if residual risk is Tolerable)<textarea rows="3" value={stepInput.approval_note || ""} onChange={(e) => setStepInput({ ...stepInput, approval_note: e.target.value })} /></label>}
          {(step.fields || []).includes("review_date") && <label>Next review date<input type="date" required value={stepInput.review_date || ""} onChange={(e) => setStepInput({ ...stepInput, review_date: e.target.value })} /></label>}
          {(step.fields || []).includes("comment") && <label className="full">Reason / comment<textarea rows="2" value={stepInput.comment || ""} onChange={(e) => setStepInput({ ...stepInput, comment: e.target.value })} /></label>}
          <div className="form-actions full"><button>{step.label}</button><button type="button" className="secondary" onClick={() => setStep(null)}>Cancel</button></div>
        </form>
      )}

      {history.length > 0 && (
        <ol className="quality-history">
          {history.map((h) => <li key={h.id}><small>{new Date(h.changed_at).toLocaleString()}</small> rev {h.revision}: {h.from_state || h.from_status ? `${h.from_status} → ` : ""}{h.to_status}{h.comment ? ` — ${h.comment}` : ""}</li>)}
        </ol>
      )}
    </div>
  );
}

export default function RiskAssessment() {
  const { profile, user } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const manager = isRiskManager(role);
  const [searchParams] = useSearchParams();
  const reportFromLink = searchParams.get("report");
  const mocFromLink = searchParams.get("moc");
  const findingFromLink = searchParams.get("finding");
  const openFromLink = searchParams.get("open");

  const [assessments, setAssessments] = useState([]);
  const [people, setPeople] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [changes, setChanges] = useState([]);
  const [showForm, setShowForm] = useState(Boolean(reportFromLink || mocFromLink || findingFromLink));
  const [form, setForm] = useState(
    reportFromLink ? { ...EMPTY_ASSESSMENT, source_type: "REPORT", source_report_id: reportFromLink }
      : mocFromLink ? { ...EMPTY_ASSESSMENT, source_type: "MOC", source_moc_id: mocFromLink }
        : findingFromLink ? { ...EMPTY_ASSESSMENT, source_type: "FINDING", source_finding_id: findingFromLink }
          : EMPTY_ASSESSMENT
  );
  const [findings, setFindings] = useState([]);
  const [selectedId, setSelectedId] = useState(openFromLink);
  const [filter, setFilter] = useState({ search: "", status: openFromLink ? "ALL" : "ACTIVE" });

  async function refresh() {
    setLoading(true); setError("");
    try { setAssessments(await listAssessments()); }
    catch (e) { setError(e.message || "Unable to load risk assessments."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); listActiveProfiles().then(setPeople).catch(() => setPeople([])); }, []);
  useEffect(() => {
    if (!manager || !showForm) return;
    listRecentReports().then(setReports).catch(() => setReports([]));
    listOpenChanges().then(setChanges).catch(() => setChanges([]));
    listOpenFindings().then(setFindings).catch(() => setFindings([]));
  }, [manager, showForm]);

  const myMitigations = useMemo(() => assessments.flatMap((a) => a.items.flatMap((i) => i.mitigations)).filter((m) => m.responsible_id === user?.id && ["OPEN", "NOT_EFFECTIVE"].includes(m.status)).length, [assessments, user?.id]);

  const metrics = useMemo(() => ({
    active: assessments.filter((a) => a.status !== "APPROVED").length,
    awaiting: assessments.filter((a) => a.status === "PENDING_APPROVAL").length,
    reviewOverdue: assessments.filter((a) => isReviewOverdue(a)).length,
    highCurrent: assessments.filter((a) => ["UNACCEPTABLE", "INTOLERABLE"].includes(highestRisk(a.items, "current")?.tolerability)).length
  }), [assessments]);

  const visible = useMemo(() => assessments.filter((a) => {
    const text = `${a.assessment_no} ${a.title} ${a.department || ""} ${a.summary || ""}`.toLowerCase();
    if (!text.includes(filter.search.toLowerCase())) return false;
    if (filter.status === "ACTIVE") return a.status !== "APPROVED";
    if (filter.status === "MINE") return a.risk_owner_id === user?.id || a.items.some((i) => i.mitigations.some((m) => m.responsible_id === user?.id));
    if (filter.status === "REVIEW_DUE") return isReviewOverdue(a);
    return filter.status === "ALL" || a.status === filter.status;
  }), [assessments, filter, user?.id]);

  const selected = assessments.find((a) => a.id === selectedId) || null;
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";

  async function submit(e) {
    e.preventDefault();
    try { const created = await createAssessment(form); setForm(EMPTY_ASSESSMENT); setShowForm(false); setSelectedId(created.id); refresh(); }
    catch (err) { setError(err.message || "Unable to create assessment."); }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">RISK MANAGEMENT</p>
          <h1>Risk Assessment</h1>
          <p>Assess hazards, plan and verify mitigations, and approve the residual risk (CAAT 5x5 matrix).</p>
        </div>
        {manager && <button onClick={() => setShowForm((v) => !v)}>+ New assessment</button>}
      </div>

      <section className="quality-metrics">
        <article><span>Active assessments</span><strong>{metrics.active}</strong></article>
        <article className="warning"><span>Unacceptable current risk</span><strong>{metrics.highCurrent}</strong></article>
        <article><span>Awaiting approval</span><strong>{metrics.awaiting}</strong></article>
        <article className={metrics.reviewOverdue ? "warning" : "success"}><span>Review overdue</span><strong>{metrics.reviewOverdue}</strong></article>
      </section>
      {myMitigations > 0 && <div className="ra-my-tasks">You have {myMitigations} mitigation{myMitigations > 1 ? "s" : ""} to implement. <button type="button" className="link-button" onClick={() => setFilter({ ...filter, status: "MINE" })}>Show mine</button></div>}

      {error && <div className="error-message">{error}</div>}

      {showForm && manager && (
        <form className="panel quality-form" onSubmit={submit}>
          <label>Title<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label>Department<input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></label>
          <label>Source
            <select value={form.source_type} onChange={(e) => setForm({ ...form, source_type: e.target.value })}>
              <option value="PROACTIVE">Proactive (planned activity)</option>
              <option value="REPORT">Safety report</option>
              <option value="HAZARD">Hazard Log review</option>
              <option value="FINDING">Audit finding</option>
              <option value="MOC">Management of change</option>
            </select>
          </label>
          {form.source_type === "MOC" && <label>Change request<select required value={form.source_moc_id} onChange={(e) => setForm({ ...form, source_moc_id: e.target.value })}><option value="">— select —</option>{changes.map((c) => <option key={c.id} value={c.id}>{c.moc_no} {c.title}</option>)}{form.source_moc_id && !changes.some((c) => c.id === form.source_moc_id) && <option value={form.source_moc_id}>Linked change</option>}</select></label>}
          {form.source_type === "FINDING" && <label>Audit finding<select required value={form.source_finding_id} onChange={(e) => setForm({ ...form, source_finding_id: e.target.value })}><option value="">— select —</option>{findings.map((f) => <option key={f.id} value={f.id}>{f.finding_no} {String(f.description || "").slice(0, 60)}</option>)}{form.source_finding_id && !findings.some((f) => f.id === form.source_finding_id) && <option value={form.source_finding_id}>Linked finding</option>}</select></label>}
          {["MOC", "FINDING"].includes(form.source_type) ? null : form.source_type === "REPORT"
            ? <label>Report<select required value={form.source_report_id} onChange={(e) => setForm({ ...form, source_report_id: e.target.value })}><option value="">— select —</option>{reports.map((r) => <option key={r.id} value={r.id}>{r.report_no} {r.title}</option>)}{form.source_report_id && !reports.some((r) => r.id === form.source_report_id) && <option value={form.source_report_id}>Linked report</option>}</select></label>
            : <label>Reference (optional)<input value={form.source_ref} placeholder="e.g. finding number" onChange={(e) => setForm({ ...form, source_ref: e.target.value })} /></label>}
          <label>Risk owner<select value={form.risk_owner_id} onChange={(e) => setForm({ ...form, risk_owner_id: e.target.value })}><option value="">— select —</option>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.department ? ` (${p.department})` : ""}</option>)}</select></label>
          <label className="full">Scope / summary<textarea rows="3" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
          <div className="form-actions full"><button>Create assessment</button></div>
        </form>
      )}

      <section className="panel quality-register">
        <div className="quality-filter">
          <input placeholder="Search assessment, department or scope..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="ACTIVE">All active</option>
            <option value="MINE">Mine (owner / responsible)</option>
            <option value="REVIEW_DUE">Review overdue</option>
            {Object.entries(ASSESSMENT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Assessment</th><th>Risk owner</th><th>Initial</th><th>Current</th><th>Target</th><th>Review</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id} className={a.id === selectedId ? "selected" : ""} style={{ cursor: "pointer" }} onClick={() => setSelectedId(a.id === selectedId ? null : a.id)}>
                  <td><strong>{a.assessment_no} rev {a.revision}</strong><small>{a.title}</small></td>
                  <td>{personName(a.risk_owner_id) || "—"}</td>
                  <td><RiskBadge scored={highestRisk(a.items, "initial")} /></td>
                  <td><RiskBadge scored={highestRisk(a.items, "current")} /></td>
                  <td><RiskBadge scored={highestRisk(a.items, "target")} /></td>
                  <td>{a.review_date ? (isReviewOverdue(a) ? <span className="hazard-flag">{a.review_date}</span> : a.review_date) : "—"}</td>
                  <td><span className="workflow-status">{ASSESSMENT_STATUS_LABELS[a.status]}</span></td>
                </tr>
              ))}
              {!visible.length && <tr><td colSpan="7" className="dashboard-empty">{loading ? "Loading..." : "No matching risk assessments."}</td></tr>}
            </tbody>
          </table>
        </div>
        {selected && <AssessmentDetail assessment={selected} role={role} userId={user?.id} people={people} onChanged={refresh} onError={setError} />}
      </section>
    </>
  );
}
