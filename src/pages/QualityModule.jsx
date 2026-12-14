import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { ASSESSMENT_STATUS_LABELS } from "../domain/riskAssessment.js";
import { listAssessmentsForFinding } from "../services/riskAssessmentService.js";
import {
  AUDIT_TYPES, AUDIT_TYPE_LABELS, FINDING_CLASSIFICATIONS, FINDING_CLASSIFICATION_LABELS,
  FINDING_LEVELS, FINDING_LEVEL_LABELS, FINDING_STATE_LABELS, canAuditTransition, canCloseAudit,
  DEFAULT_CAP_DAYS, capSubmissionDueDate, checkFindingAction, daysUntilDue, defaultFindingDueDate, isAuditor, isCapOverdue, isFindingOverdue
} from "../domain/qms.js";
import { AUDIT_REGULATIONS, AUDITED_ORGANISATIONS, DEPARTMENTS } from "../config/organisation.js";
import {
  createAudit, createFinding, listActiveProfiles, listAudits, listFindingHistory, listFindings,
  transitionFinding, updateAuditStatus
} from "../services/qmsService.js";

const EMPTY_AUDIT = { title: "", audit_type: "AUDIT", audit_area: "", regulation: "", auditee_department: "", lead_auditor_id: "", planned_date: "", scope: "" };
const EMPTY_FINDING = { audit_id: "", paragraph: "", description: "", classification: "NOT_CONFORM", level: "2", auditee_id: "", auditee_department: "", due_date: "" };

// The next steps offered for a finding in each state, with the input each step needs.
const FINDING_ACTIONS = {
  OPEN: [{ to: "CAP_SUBMITTED", label: "Submit corrective action plan", fields: ["root_cause", "corrective_action_plan", "cap_due_date"] }],
  CAP_SUBMITTED: [
    { to: "CAP_ACCEPTED", label: "Accept CAP", fields: ["auditor_comment"] },
    { to: "OPEN", label: "Reject CAP", fields: ["auditor_comment"], danger: true }
  ],
  CAP_ACCEPTED: [{ to: "IMPLEMENTED", label: "Report implementation", fields: ["implementation_note"] }],
  IMPLEMENTED: [
    { to: "CLOSED", label: "Verify & close", fields: ["verification_note"] },
    { to: "CAP_ACCEPTED", label: "Verification failed", fields: ["auditor_comment"], danger: true }
  ],
  CLOSED: []
};

const FIELD_LABELS = {
  root_cause: "Root cause",
  corrective_action_plan: "Corrective action plan",
  cap_due_date: "Planned completion date",
  implementation_note: "Implementation note / evidence",
  auditor_comment: "Auditor comment / reason",
  verification_note: "Verification evidence"
};

function dueBadge(finding) {
  if (finding.state === "CLOSED") return <span className="workflow-status">Closed</span>;
  const days = daysUntilDue(finding);
  if (days === null) return "—";
  if (isFindingOverdue(finding)) return <span className="hazard-flag">Overdue {Math.abs(days)}d</span>;
  if (isCapOverdue(finding)) return <span className="hazard-flag">CAP late (due {capSubmissionDueDate(finding)})</span>;
  return <span>{finding.due_date}<small>{days}d left</small></span>;
}

function FindingRiskPanel({ finding, auditor }) {
  const [assessments, setAssessments] = useState([]);
  useEffect(() => { listAssessmentsForFinding(finding.id).then(setAssessments).catch(() => setAssessments([])); }, [finding.id]);
  if (!assessments.length && !(auditor && finding.state !== "CLOSED")) return null;
  return (
    <>
      <h3>Risk assessment</h3>
      <ul className="ra-mitigations">
        {assessments.map((a) => <li key={a.id}><Link to={`/risk-assessment?open=${a.id}`}>{a.assessment_no} rev {a.revision} — {a.title}</Link> · {ASSESSMENT_STATUS_LABELS[a.status]}</li>)}
        {!assessments.length && <li className="dashboard-empty">No risk assessment linked to this finding.</li>}
      </ul>
      {auditor && finding.state !== "CLOSED" && <Link className="button-link" to={`/risk-assessment?finding=${finding.id}`}>+ Start risk assessment for this finding</Link>}
    </>
  );
}

function FindingDetail({ finding, role, userId, onChanged, onError }) {
  const [history, setHistory] = useState([]);
  const [action, setAction] = useState(null);
  const [input, setInput] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listFindingHistory(finding.id).then(setHistory).catch(() => setHistory([]));
    setAction(null);
    setInput({});
  }, [finding.id, finding.state]);

  const actions = (FINDING_ACTIONS[finding.state] || []).filter(
    (a) => checkFindingAction({ role, userId, finding, to: a.to, input: { root_cause: "x", corrective_action_plan: "x", implementation_note: "x", auditor_comment: "x", verification_note: "x" } }).allowed
  );

  async function submit(e) {
    e.preventDefault();
    const check = checkFindingAction({ role, userId, finding, to: action.to, input });
    if (!check.allowed) { onError(check.reason); return; }
    setBusy(true);
    try { await transitionFinding(finding, action.to, input); onChanged(); }
    catch (err) { onError(err.message || "Unable to update finding."); }
    finally { setBusy(false); }
  }

  return (
    <div className="panel quality-detail">
      <h2>{finding.finding_no} — {FINDING_STATE_LABELS[finding.state]}</h2>
      <dl>
        <dt>Audit</dt><dd>{finding.qms_audits ? `${finding.qms_audits.audit_no} ${finding.qms_audits.title}` : "Ad hoc finding"}</dd>
        <dt>Paragraph</dt><dd>{finding.paragraph || "—"}</dd>
        <dt>Finding</dt><dd>{finding.description}</dd>
        <dt>Classification</dt><dd>{FINDING_CLASSIFICATION_LABELS[finding.classification]} · {FINDING_LEVEL_LABELS[finding.level]}</dd>
        {finding.root_cause && <><dt>Root cause</dt><dd>{finding.root_cause}</dd></>}
        {finding.corrective_action_plan && <><dt>Corrective action plan</dt><dd>{finding.corrective_action_plan}{finding.cap_due_date ? ` (by ${finding.cap_due_date})` : ""}</dd></>}
        {finding.implementation_note && <><dt>Implementation</dt><dd>{finding.implementation_note}</dd></>}
        {finding.auditor_comment && <><dt>Auditor comment</dt><dd>{finding.auditor_comment}</dd></>}
        {finding.verification_note && <><dt>Verification</dt><dd>{finding.verification_note}</dd></>}
      </dl>

      <FindingRiskPanel finding={finding} auditor={isAuditor(role)} />

      {actions.length > 0 && !action && (
        <div className="form-actions">
          {actions.map((a) => <button key={a.to} type="button" className={a.danger ? "danger" : ""} onClick={() => setAction(a)}>{a.label}</button>)}
        </div>
      )}

      {action && (
        <form className="quality-form" onSubmit={submit}>
          {action.fields.map((field) => (
            <label key={field} className={field === "cap_due_date" ? "" : "full"}>
              {FIELD_LABELS[field]}
              {field === "cap_due_date"
                ? <input type="date" value={input[field] || ""} onChange={(e) => setInput({ ...input, [field]: e.target.value })} />
                : <textarea rows="3" value={input[field] || ""} onChange={(e) => setInput({ ...input, [field]: e.target.value })} />}
            </label>
          ))}
          <div className="form-actions full">
            <button type="submit" disabled={busy}>{action.label}</button>
            <button type="button" className="secondary" onClick={() => setAction(null)}>Cancel</button>
          </div>
        </form>
      )}

      {history.length > 0 && (
        <ol className="quality-history">
          {history.map((h) => <li key={h.id}><small>{new Date(h.changed_at).toLocaleString()}</small> {h.from_state ? `${h.from_state} → ` : ""}{h.to_state}{h.comment ? ` — ${h.comment}` : ""}</li>)}
        </ol>
      )}
    </div>
  );
}

export default function QualityModule() {
  const { profile, user } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const auditor = isAuditor(role);

  const [tab, setTab] = useState("findings");
  const [audits, setAudits] = useState([]);
  const [findings, setFindings] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [auditForm, setAuditForm] = useState(EMPTY_AUDIT);
  const [findingForm, setFindingForm] = useState(EMPTY_FINDING);
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState(params.get("open"));
  const [filters, setFilters] = useState({ search: "", state: params.get("open") ? "ALL" : "ACTIVE", level: "ALL" });

  async function refresh() {
    setLoading(true); setError("");
    try {
      const [a, f] = await Promise.all([listAudits(), listFindings()]);
      setAudits(a); setFindings(f);
    } catch (e) { setError(e.message || "Unable to load quality records."); }
    finally { setLoading(false); }
  }

  useEffect(() => { refresh(); }, []);
  useEffect(() => { if (auditor) listActiveProfiles().then(setPeople).catch(() => setPeople([])); }, [auditor]);

  const metrics = useMemo(() => ({
    open: findings.filter((f) => f.state !== "CLOSED").length,
    overdue: findings.filter((f) => isFindingOverdue(f)).length,
    planned: audits.filter((a) => a.status === "PLANNED" || a.status === "IN_PROGRESS").length,
    closed: findings.filter((f) => f.state === "CLOSED").length
  }), [audits, findings]);

  const visibleFindings = useMemo(() => findings.filter((f) => {
    const text = `${f.finding_no} ${f.description} ${f.paragraph || ""} ${f.auditee_department || ""} ${f.qms_audits?.title || ""}`.toLowerCase();
    if (!text.includes(filters.search.toLowerCase())) return false;
    if (filters.level !== "ALL" && String(f.level) !== filters.level) return false;
    if (filters.state === "ACTIVE") return f.state !== "CLOSED";
    if (filters.state === "OVERDUE") return isFindingOverdue(f);
    if (filters.state === "MINE") return f.auditee_id === user?.id && f.state !== "CLOSED";
    return filters.state === "ALL" || f.state === filters.state;
  }), [findings, filters, user?.id]);

  const visibleAudits = useMemo(() => audits.filter((a) =>
    `${a.audit_no} ${a.title} ${a.audit_area || ""} ${a.regulation || ""} ${a.auditee_department || ""}`.toLowerCase().includes(filters.search.toLowerCase())
  ), [audits, filters.search]);

  const selected = findings.find((f) => f.id === selectedId) || null;
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";

  async function submitAudit(e) {
    e.preventDefault();
    try { await createAudit(auditForm); setAuditForm(EMPTY_AUDIT); setShowForm(false); refresh(); }
    catch (err) { setError(err.message || "Unable to save audit."); }
  }

  async function submitFinding(e) {
    e.preventDefault();
    try {
      const created = await createFinding({ ...findingForm, due_date: findingForm.due_date || defaultFindingDueDate(findingForm.level) });
      setFindingForm(EMPTY_FINDING); setShowForm(false); setSelectedId(created.id); refresh();
    } catch (err) { setError(err.message || "Unable to save finding."); }
  }

  async function moveAudit(audit, status) {
    try { await updateAuditStatus(audit.id, status); refresh(); }
    catch (err) { setError(err.message || "Unable to update audit."); }
  }

  function pickAuditee(id) {
    const person = people.find((p) => p.id === id);
    setFindingForm({ ...findingForm, auditee_id: id, auditee_department: person?.department || findingForm.auditee_department });
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">QUALITY ASSURANCE</p>
          <h1>Quality & Audit Module</h1>
          <p>Plan audits, raise findings, follow corrective action plans and verify closure.</p>
        </div>
        {auditor && <button onClick={() => setShowForm((v) => !v)}>+ New {tab === "findings" ? "finding" : "audit"}</button>}
      </div>

      <section className="quality-metrics">
        <article><span>Open Findings</span><strong>{metrics.open}</strong></article>
        <article className="warning"><span>Overdue Findings</span><strong>{metrics.overdue}</strong></article>
        <article><span>Planned / Active Audits</span><strong>{metrics.planned}</strong></article>
        <article className="success"><span>Closed Findings</span><strong>{metrics.closed}</strong></article>
      </section>

      <div className="quality-tabs" role="tablist">
        {[["findings", "Findings"], ["audits", "Audit Plan"]].map(([k, l]) => (
          <button type="button" key={k} className={tab === k ? "active" : ""} onClick={() => { setTab(k); setShowForm(false); }}>{l}</button>
        ))}
      </div>

      {error && <div className="error-message">{error}</div>}

      {showForm && tab === "audits" && (
        <form className="panel quality-form" onSubmit={submitAudit}>
          <label>Audit subject<input required value={auditForm.title} onChange={(e) => setAuditForm({ ...auditForm, title: e.target.value })} /></label>
          <label>Type<select value={auditForm.audit_type} onChange={(e) => setAuditForm({ ...auditForm, audit_type: e.target.value })}>{AUDIT_TYPES.map((t) => <option key={t} value={t}>{AUDIT_TYPE_LABELS[t]}</option>)}</select></label>
          <label>Audit area<input list="qms-departments" value={auditForm.audit_area} onChange={(e) => setAuditForm({ ...auditForm, audit_area: e.target.value })} /></label>
          <label>Regulation / standard<input list="qms-regulations" value={auditForm.regulation} onChange={(e) => setAuditForm({ ...auditForm, regulation: e.target.value })} /></label>
          <label>Auditee organisation / department<input list="qms-auditees" value={auditForm.auditee_department} onChange={(e) => setAuditForm({ ...auditForm, auditee_department: e.target.value })} /></label>
          <label>Lead auditor<select value={auditForm.lead_auditor_id} onChange={(e) => setAuditForm({ ...auditForm, lead_auditor_id: e.target.value })}><option value="">—</option>{people.filter((p) => isAuditor(p.role)).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
          <label>Planned date<input type="date" value={auditForm.planned_date} onChange={(e) => setAuditForm({ ...auditForm, planned_date: e.target.value })} /></label>
          <label className="full">Scope<textarea rows="3" value={auditForm.scope} onChange={(e) => setAuditForm({ ...auditForm, scope: e.target.value })} /></label>
          <datalist id="qms-departments">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
          <datalist id="qms-regulations">{AUDIT_REGULATIONS.map((r) => <option key={r} value={r} />)}</datalist>
          <datalist id="qms-auditees">{[...AUDITED_ORGANISATIONS, ...DEPARTMENTS].map((d) => <option key={d} value={d} />)}</datalist>
          <div className="form-actions full"><button>Save audit</button></div>
        </form>
      )}

      {showForm && tab === "findings" && (
        <form className="panel quality-form" onSubmit={submitFinding}>
          <label>Audit<select value={findingForm.audit_id} onChange={(e) => setFindingForm({ ...findingForm, audit_id: e.target.value })}><option value="">Ad hoc (no audit)</option>{audits.filter((a) => a.status === "IN_PROGRESS" || a.status === "REPORTED").map((a) => <option key={a.id} value={a.id}>{a.audit_no} {a.title}</option>)}</select></label>
          <label>Paragraph / requirement<input value={findingForm.paragraph} onChange={(e) => setFindingForm({ ...findingForm, paragraph: e.target.value })} /></label>
          <label>Classification<select value={findingForm.classification} onChange={(e) => setFindingForm({ ...findingForm, classification: e.target.value })}>{FINDING_CLASSIFICATIONS.map((c) => <option key={c} value={c}>{FINDING_CLASSIFICATION_LABELS[c]}</option>)}</select></label>
          <label>Level<select value={findingForm.level} onChange={(e) => setFindingForm({ ...findingForm, level: e.target.value })}>{FINDING_LEVELS.map((l) => <option key={l} value={l}>{FINDING_LEVEL_LABELS[l]}</option>)}</select></label>
          <label>Auditee<select required value={findingForm.auditee_id} onChange={(e) => pickAuditee(e.target.value)}><option value="">— select —</option>{people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.department ? ` (${p.department})` : ""}</option>)}</select></label>
          <label>Due date<input type="date" value={findingForm.due_date} placeholder={defaultFindingDueDate(findingForm.level)} onChange={(e) => setFindingForm({ ...findingForm, due_date: e.target.value })} /><small>Default for this level: {defaultFindingDueDate(findingForm.level)}. CAP due in {DEFAULT_CAP_DAYS[findingForm.level]} days.</small></label>
          <label className="full">Finding<textarea required rows="4" value={findingForm.description} onChange={(e) => setFindingForm({ ...findingForm, description: e.target.value })} /></label>
          <div className="form-actions full"><button>Raise finding</button></div>
        </form>
      )}

      {tab === "findings" && (
        <section className="panel quality-register">
          <div className="quality-filter">
            <input placeholder="Search finding, paragraph, audit or department..." value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
            <select value={filters.state} onChange={(e) => setFilters({ ...filters, state: e.target.value })}>
              <option value="ACTIVE">All active</option>
              <option value="MINE">Assigned to me</option>
              <option value="OVERDUE">Overdue</option>
              {Object.entries(FINDING_STATE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              <option value="ALL">All findings</option>
            </select>
            <select value={filters.level} onChange={(e) => setFilters({ ...filters, level: e.target.value })}>
              <option value="ALL">All levels</option>
              {FINDING_LEVELS.map((l) => <option key={l} value={String(l)}>{FINDING_LEVEL_LABELS[l]}</option>)}
            </select>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Finding</th><th>Audit / Paragraph</th><th>Auditee</th><th>Level</th><th>Due</th><th>State</th></tr></thead>
              <tbody>
                {visibleFindings.map((f) => (
                  <tr key={f.id} className={f.id === selectedId ? "selected" : ""} onClick={() => setSelectedId(f.id === selectedId ? null : f.id)} style={{ cursor: "pointer" }}>
                    <td><strong>{f.finding_no}</strong><small>{f.description.slice(0, 90)}</small></td>
                    <td><span>{f.qms_audits?.audit_no || "Ad hoc"}</span><small>{f.paragraph || "—"}</small></td>
                    <td><span>{personName(f.auditee_id) || (f.auditee_id === user?.id ? "You" : "—")}</span><small>{f.auditee_department || ""}</small></td>
                    <td>Level {f.level}</td>
                    <td>{dueBadge(f)}</td>
                    <td><span className="workflow-status">{FINDING_STATE_LABELS[f.state]}</span></td>
                  </tr>
                ))}
                {!visibleFindings.length && <tr><td colSpan="6" className="dashboard-empty">{loading ? "Loading..." : "No matching findings."}</td></tr>}
              </tbody>
            </table>
          </div>
          {selected && <FindingDetail finding={selected} role={role} userId={user?.id} onChanged={refresh} onError={setError} />}
        </section>
      )}

      {tab === "audits" && (
        <section className="panel quality-register">
          <div className="quality-filter">
            <input placeholder="Search audit, area, regulation or department..." value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Audit</th><th>Area / Regulation</th><th>Auditee</th><th>Planned</th><th>Findings</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {visibleAudits.map((a) => {
                  const own = findings.filter((f) => f.audit_id === a.id);
                  const next = { PLANNED: "IN_PROGRESS", IN_PROGRESS: "REPORTED", REPORTED: "CLOSED" }[a.status];
                  const blocked = next === "CLOSED" && !canCloseAudit(a, findings);
                  return (
                    <tr key={a.id}>
                      <td><strong>{a.audit_no}</strong><small>{AUDIT_TYPE_LABELS[a.audit_type]} · {a.title}</small></td>
                      <td><span>{a.audit_area || "—"}</span><small>{a.regulation || ""}</small></td>
                      <td>{a.auditee_department || "—"}</td>
                      <td>{a.planned_date || "—"}</td>
                      <td>{own.filter((f) => f.state !== "CLOSED").length} open / {own.length}</td>
                      <td><span className="workflow-status">{a.status.replaceAll("_", " ")}</span></td>
                      <td>
                        {auditor && next && canAuditTransition(a.status, next) && (
                          <button className="module-advance" type="button" disabled={blocked} title={blocked ? "Close all findings of this audit first" : ""} onClick={() => moveAudit(a, next)}>
                            {{ IN_PROGRESS: "Start", REPORTED: "Report", CLOSED: "Close" }[next]}
                          </button>
                        )}
                        {auditor && a.status === "PLANNED" && <button className="module-advance secondary" type="button" onClick={() => moveAudit(a, "CANCELLED")}>Cancel</button>}
                      </td>
                    </tr>
                  );
                })}
                {!visibleAudits.length && <tr><td colSpan="7" className="dashboard-empty">{loading ? "Loading..." : "No audits planned."}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
