import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listRevisionsForChange } from "../services/documentService.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import {
  CHANGE_TYPES, MOC_CLOSED_STATUSES, MOC_STATUS_LABELS, TASK_STATUS_LABELS,
  canEditTasks, checkMocTransition, checkTaskTransition, isChangeOverdue, isMocManager, isTaskOverdue, riskAssessmentState
} from "../domain/moc.js";
import { ASSESSMENT_STATUS_LABELS, TOLERABILITY_LABELS, highestRisk } from "../domain/riskAssessment.js";
import {
  addTask, createChange, deleteTask, listChangeHistory, listChanges, transitionChange, transitionTask, updateChange
} from "../services/mocService.js";
import { listActiveProfiles } from "../services/riskAssessmentService.js";

const EMPTY_CHANGE = {
  title: "", change_type: "OPERATIONAL", description: "", reason: "", scope: "", affected_departments: "",
  owner_id: "", approver_id: "", planned_date: "", safety_impact: "", no_impact_justification: ""
};
const EMPTY_TASK = { title: "", department: "", assignee_id: "", due_date: "" };

// Next steps offered for each status, and the input each needs.
const NEXT_STEPS = {
  DRAFT: [{ to: "RISK_ASSESSMENT", label: "Submit for risk assessment" }, { to: "CANCELLED", label: "Cancel change", fields: ["comment"], danger: true }],
  RISK_ASSESSMENT: [{ to: "PENDING_APPROVAL", label: "Submit for approval" }, { to: "CANCELLED", label: "Cancel change", fields: ["comment"], danger: true }],
  PENDING_APPROVAL: [
    { to: "IMPLEMENTATION", label: "Approve change", fields: ["approval_note"] },
    { to: "RISK_ASSESSMENT", label: "Send back for more assessment", fields: ["comment"], danger: true },
    { to: "REJECTED", label: "Reject", fields: ["comment"], danger: true }
  ],
  IMPLEMENTATION: [{ to: "POST_REVIEW", label: "Implementation complete" }],
  POST_REVIEW: [{ to: "CLOSED", label: "Close — change effective", fields: ["effectiveness_note"] }, { to: "IMPLEMENTATION", label: "Not effective — back to implementation", fields: ["comment"], danger: true }]
};

const FIELD_LABELS = {
  comment: "Reason",
  approval_note: "Approval note / conditions (optional)",
  effectiveness_note: "Post-implementation review: was the change effective, and did it introduce new hazards?"
};

function RiskBadge({ scored }) {
  if (!scored) return <span className="workflow-status">—</span>;
  return <span className={`risk-badge risk-${scored.tolerability.toLowerCase()}`}>{TOLERABILITY_LABELS[scored.tolerability]} ({scored.score})</span>;
}

function PersonSelect({ label, value, people, onChange, required }) {
  return (
    <label>{label}
      <select required={required} value={value || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">— select —</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.department ? ` (${p.department})` : ""}</option>)}
      </select>
    </label>
  );
}

function ChangeDocumentsPanel({ changeId }) {
  const [revisions, setRevisions] = useState([]);
  useEffect(() => { listRevisionsForChange(changeId).then(setRevisions).catch(() => setRevisions([])); }, [changeId]);
  if (!revisions.length) return null;
  return (
    <>
      <h3>Documents issued under this change</h3>
      <ul className="ra-mitigations">
        {revisions.map((r) => <li key={r.id}><Link to={`/documents?open=${r.document?.id}`}>{r.document?.document_no} · {r.document?.title}</Link> — {r.revision_no}, valid from {r.valid_from}</li>)}
      </ul>
    </>
  );
}

function ChangeForm({ initial, people, submitLabel, onSubmit, onCancel, showImpact }) {
  const [form, setForm] = useState(initial);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  return (
    <form className="panel quality-form moc-form" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <label className="full">Title<input required value={form.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Change type
        <select value={form.change_type} disabled={Boolean(initial.id)} onChange={(e) => set({ change_type: e.target.value })}>
          {Object.entries(CHANGE_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
        </select>
      </label>
      <label>Planned implementation date<input type="date" value={form.planned_date || ""} onChange={(e) => set({ planned_date: e.target.value })} /></label>
      <label className="full">Description of the change<textarea required rows="3" value={form.description || ""} onChange={(e) => set({ description: e.target.value })} /></label>
      <label className="full">Reason / justification<textarea rows="2" value={form.reason || ""} onChange={(e) => set({ reason: e.target.value })} /></label>
      <label className="full">Scope and boundaries<textarea rows="2" value={form.scope || ""} onChange={(e) => set({ scope: e.target.value })} /></label>
      <label>Affected departments<input value={form.affected_departments || ""} placeholder="e.g. Flight Ops, Engineering" onChange={(e) => set({ affected_departments: e.target.value })} /></label>
      <PersonSelect label="Change owner" value={form.owner_id} people={people} onChange={(v) => set({ owner_id: v })} />
      <PersonSelect label="Approver (Accountable Manager or delegate)" value={form.approver_id} people={people} onChange={(v) => set({ approver_id: v })} />
      {showImpact && (
        <fieldset className="full moc-impact">
          <legend>Does this change affect safety?</legend>
          <label className="inline"><input type="radio" name="impact" checked={String(form.safety_impact) === "true"} onChange={() => set({ safety_impact: "true" })} /> Yes — a risk assessment is required</label>
          <label className="inline"><input type="radio" name="impact" checked={String(form.safety_impact) === "false"} onChange={() => set({ safety_impact: "false" })} /> No safety impact</label>
          {String(form.safety_impact) === "false" && <label className="full">Justification<textarea required rows="2" value={form.no_impact_justification || ""} onChange={(e) => set({ no_impact_justification: e.target.value })} /></label>}
        </fieldset>
      )}
      {!initial.id && <p className="full moc-hint">The checklist starts from the template for this change type; you can add or remove tasks afterwards.</p>}
      <div className="form-actions full"><button>{submitLabel}</button>{onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

function TaskRow({ task, change, role, userId, personName, editable, onChanged, onError }) {
  const [action, setAction] = useState(null);
  const [note, setNote] = useState("");
  const options = [
    { to: "DONE", label: "Mark done" },
    { to: "NOT_APPLICABLE", label: "Not applicable", danger: true },
    { to: "OPEN", label: "Reopen" }
  ].filter((o) => checkTaskTransition({ task, change, to: o.to, role, userId, input: { completion_note: "x" } }).allowed);

  async function run(o, completionNote) {
    const input = { completion_note: completionNote };
    const check = checkTaskTransition({ task, change, to: o.to, role, userId, input });
    if (!check.allowed) { onError(check.reason); return; }
    try { await transitionTask(task, o.to, input); setAction(null); setNote(""); onChanged(); }
    catch (err) { onError(err.message || "Unable to update task."); }
  }

  return (
    <li className="ra-mitigation">
      <div>
        <strong>{task.title}</strong>
        <small>{task.department || "—"} · {personName(task.assignee_id) || "Unassigned"}{task.due_date ? ` · due ${task.due_date}` : ""}{isTaskOverdue(task) ? " · OVERDUE" : ""}</small>
        {task.completion_note && <small>Note: {task.completion_note}</small>}
      </div>
      <div className="ra-mitigation-actions">
        <span className="workflow-status">{TASK_STATUS_LABELS[task.status]}</span>
        {!action && options.map((o) => (
          <button key={o.to} type="button" className={o.danger ? "danger" : ""} onClick={() => (o.to === "OPEN" ? run(o, "") : setAction(o))}>{o.label}</button>
        ))}
        {editable && task.status === "OPEN" && !action && (
          <button type="button" className="link-button" onClick={() => deleteTask(task.id).then(onChanged).catch((e) => onError(e.message))}>Remove</button>
        )}
      </div>
      {action && (
        <form className="ra-inline-form" onSubmit={(e) => { e.preventDefault(); run(action, note); }}>
          <label>{action.to === "DONE" ? "What was done" : "Why it does not apply"}<textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button>{action.label}</button>
          <button type="button" className="secondary" onClick={() => setAction(null)}>Cancel</button>
        </form>
      )}
    </li>
  );
}

function ChangeDetail({ change, role, userId, people, onChanged, onError }) {
  const manager = isMocManager(role);
  const contentEditable = (manager && ["DRAFT", "RISK_ASSESSMENT"].includes(change.status)) || (change.status === "DRAFT" && change.created_by === userId);
  const tasksEditable = canEditTasks(change, role, userId);
  const [editing, setEditing] = useState(false);
  const [taskForm, setTaskForm] = useState(null);
  const [step, setStep] = useState(null);
  const [stepInput, setStepInput] = useState({});
  const [history, setHistory] = useState([]);
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";
  const risk = riskAssessmentState(change, change.assessments);

  useEffect(() => {
    listChangeHistory(change.id).then(setHistory).catch(() => setHistory([]));
    setStep(null); setStepInput({}); setEditing(false); setTaskForm(null);
  }, [change.id, change.status]);

  const steps = (NEXT_STEPS[change.status] || []).filter((s) => {
    const probe = checkMocTransition({ change, tasks: change.tasks, assessments: change.assessments, to: s.to, role, userId, input: { comment: "x", effectiveness_note: "x" } });
    return probe.allowed || !/^Only/.test(probe.reason);
  });

  async function save(form) {
    try { await updateChange(change.id, form); setEditing(false); onChanged(); }
    catch (err) { onError(err.message || "Unable to save change."); }
  }

  async function runStep(e) {
    e.preventDefault();
    const check = checkMocTransition({ change, tasks: change.tasks, assessments: change.assessments, to: step.to, role, userId, input: stepInput });
    if (!check.allowed) { onError(check.reason); return; }
    try { await transitionChange(change, step.to, stepInput); onChanged(); }
    catch (err) { onError(err.message || "Unable to update change."); }
  }

  async function saveTask(e) {
    e.preventDefault();
    try { await addTask(change.id, taskForm); setTaskForm(null); onChanged(); }
    catch (err) { onError(err.message || "Unable to add task."); }
  }

  const impactText = change.safety_impact === true ? "Yes — risk assessment required" : change.safety_impact === false ? `No — ${change.no_impact_justification || "justification missing"}` : "Not decided yet";

  return (
    <div className="panel quality-detail ra-detail">
      <h2>{change.moc_no} — {change.title}</h2>
      {editing ? (
        <ChangeForm initial={{ ...EMPTY_CHANGE, ...change, safety_impact: change.safety_impact === null ? "" : String(change.safety_impact) }} people={people} submitLabel="Save change" onSubmit={save} onCancel={() => setEditing(false)} showImpact />
      ) : (
        <dl>
          <dt>Status</dt><dd>{MOC_STATUS_LABELS[change.status]}{change.status_comment ? ` — ${change.status_comment}` : ""}</dd>
          <dt>Type</dt><dd>{CHANGE_TYPES[change.change_type]?.label || change.change_type}</dd>
          <dt>Description</dt><dd>{change.description}</dd>
          {change.reason && <><dt>Reason</dt><dd>{change.reason}</dd></>}
          {change.scope && <><dt>Scope</dt><dd>{change.scope}</dd></>}
          {change.affected_departments && <><dt>Departments</dt><dd>{change.affected_departments}</dd></>}
          <dt>Change owner</dt><dd>{personName(change.owner_id) || "Not assigned"}</dd>
          <dt>Approver</dt><dd>{personName(change.approver_id) || "Not assigned"}</dd>
          <dt>Planned date</dt><dd>{change.planned_date || "—"}{isChangeOverdue(change) ? " · OVERDUE" : ""}</dd>
          <dt>Safety impact</dt><dd>{impactText}</dd>
          {change.approved_at && <><dt>Approved</dt><dd>{personName(change.approved_by) || "—"} · {new Date(change.approved_at).toLocaleDateString()}{change.approval_note ? ` — ${change.approval_note}` : ""}</dd></>}
          {change.effectiveness_note && <><dt>Post-implementation review</dt><dd>{change.effectiveness_note}</dd></>}
        </dl>
      )}
      {contentEditable && !editing && <button type="button" className="secondary" onClick={() => setEditing(true)}>Edit change / safety impact</button>}

      <h3>Safety risk assessment</h3>
      <ul className="ra-items">
        {change.assessments.map((a) => (
          <li key={a.id} className="moc-assessment">
            <Link to={`/risk-assessment?open=${a.id}`}><strong>{a.assessment_no} rev {a.revision}</strong> {a.title}</Link>
            <span className="workflow-status">{ASSESSMENT_STATUS_LABELS[a.status]}</span>
            <span>Current <RiskBadge scored={highestRisk(a.items, "current")} /></span>
            <span>Target <RiskBadge scored={highestRisk(a.items, "target")} /></span>
          </li>
        ))}
        {!change.assessments.length && <li className="dashboard-empty">{change.safety_impact === false ? "Not required — no safety impact." : "No risk assessment linked yet."}</li>}
      </ul>
      {!risk.ready && !MOC_CLOSED_STATUSES.includes(change.status) && change.status !== "DRAFT" && <p className="moc-hint">{risk.reason}</p>}
      {manager && change.safety_impact !== false && ["DRAFT", "RISK_ASSESSMENT"].includes(change.status) && (
        <Link className="button-link" to={`/risk-assessment?moc=${change.id}`}>+ Start risk assessment for this change</Link>
      )}

      <ChangeDocumentsPanel changeId={change.id} />

      <h3>Implementation checklist</h3>
      <ul className="ra-mitigations">
        {change.tasks.map((t) => <TaskRow key={t.id} task={t} change={change} role={role} userId={userId} personName={personName} editable={tasksEditable} onChanged={onChanged} onError={onError} />)}
        {!change.tasks.length && <li className="dashboard-empty">No tasks yet.</li>}
      </ul>
      {taskForm && (
        <form className="ra-inline-form moc-task-form" onSubmit={saveTask}>
          <label>Task<input required value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} /></label>
          <label>Department<input value={taskForm.department} onChange={(e) => setTaskForm({ ...taskForm, department: e.target.value })} /></label>
          <PersonSelect label="Assignee" value={taskForm.assignee_id} people={people} onChange={(v) => setTaskForm({ ...taskForm, assignee_id: v })} />
          <label>Due date<input type="date" value={taskForm.due_date} onChange={(e) => setTaskForm({ ...taskForm, due_date: e.target.value })} /></label>
          <button>Add task</button><button type="button" className="secondary" onClick={() => setTaskForm(null)}>Cancel</button>
        </form>
      )}
      {tasksEditable && !taskForm && <button type="button" className="secondary" onClick={() => setTaskForm({ ...EMPTY_TASK })}>+ Add task</button>}

      {steps.length > 0 && !step && (
        <div className="form-actions ra-steps">
          {steps.map((s) => <button key={s.to} type="button" className={s.danger ? "danger" : ""} onClick={() => setStep(s)}>{s.label}</button>)}
        </div>
      )}
      {step && (
        <form className="quality-form ra-step-form" onSubmit={runStep}>
          {(step.fields || []).map((f) => <label key={f} className="full">{FIELD_LABELS[f]}<textarea rows="3" value={stepInput[f] || ""} onChange={(e) => setStepInput({ ...stepInput, [f]: e.target.value })} /></label>)}
          <div className="form-actions full"><button>{step.label}</button><button type="button" className="secondary" onClick={() => setStep(null)}>Cancel</button></div>
        </form>
      )}

      {history.length > 0 && (
        <ol className="quality-history">
          {history.map((h) => <li key={h.id}><small>{new Date(h.changed_at).toLocaleString()}</small> {h.from_status ? `${MOC_STATUS_LABELS[h.from_status] || h.from_status} → ` : ""}{MOC_STATUS_LABELS[h.to_status] || h.to_status}{h.comment ? ` — ${h.comment}` : ""}</li>)}
        </ol>
      )}
    </div>
  );
}

export default function MocModule() {
  const { profile, user } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const [changes, setChanges] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [params] = useSearchParams();
  const [selectedId, setSelectedId] = useState(params.get("open"));
  const [filter, setFilter] = useState({ search: "", status: "ACTIVE" });

  async function refresh() {
    setLoading(true); setError("");
    try { setChanges(await listChanges()); }
    catch (e) { setError(e.message || "Unable to load change requests."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); listActiveProfiles().then(setPeople).catch(() => setPeople([])); }, []);

  const mine = (c) => c.owner_id === user?.id || c.approver_id === user?.id || c.created_by === user?.id || c.tasks.some((t) => t.assignee_id === user?.id);
  const myWork = useMemo(() => ({
    tasks: changes.filter((c) => c.status === "IMPLEMENTATION").flatMap((c) => c.tasks).filter((t) => t.assignee_id === user?.id && t.status === "OPEN").length,
    approvals: changes.filter((c) => c.status === "PENDING_APPROVAL" && c.approver_id === user?.id).length
  }), [changes, user?.id]);

  const metrics = useMemo(() => ({
    active: changes.filter((c) => !MOC_CLOSED_STATUSES.includes(c.status)).length,
    awaiting: changes.filter((c) => c.status === "PENDING_APPROVAL").length,
    implementing: changes.filter((c) => c.status === "IMPLEMENTATION").length,
    overdue: changes.filter((c) => isChangeOverdue(c)).length
  }), [changes]);

  const visible = useMemo(() => changes.filter((c) => {
    const text = `${c.moc_no} ${c.title} ${c.affected_departments || ""} ${c.description || ""}`.toLowerCase();
    if (!text.includes(filter.search.toLowerCase())) return false;
    if (filter.status === "ACTIVE") return !MOC_CLOSED_STATUSES.includes(c.status);
    if (filter.status === "MINE") return mine(c);
    if (filter.status === "OVERDUE") return isChangeOverdue(c);
    return filter.status === "ALL" || c.status === filter.status;
  }), [changes, filter, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = changes.find((c) => c.id === selectedId) || null;
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";

  async function create(form) {
    try { const created = await createChange(form); setShowForm(false); setSelectedId(created.id); refresh(); }
    catch (err) { setError(err.message || "Unable to raise change request."); }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">RISK MANAGEMENT</p>
          <h1>Management of Change</h1>
          <p>Raise, risk assess, approve, implement and review changes that could affect safety.</p>
        </div>
        <button onClick={() => setShowForm((v) => !v)}>{showForm ? "Cancel" : "+ New change request"}</button>
      </div>

      <section className="quality-metrics">
        <article><span>Active changes</span><strong>{metrics.active}</strong></article>
        <article><span>Awaiting approval</span><strong>{metrics.awaiting}</strong></article>
        <article><span>In implementation</span><strong>{metrics.implementing}</strong></article>
        <article className={metrics.overdue ? "warning" : "success"}><span>Past planned date</span><strong>{metrics.overdue}</strong></article>
      </section>
      {(myWork.tasks > 0 || myWork.approvals > 0) && (
        <div className="ra-my-tasks">
          {myWork.approvals > 0 && <>You have {myWork.approvals} change{myWork.approvals > 1 ? "s" : ""} to approve. </>}
          {myWork.tasks > 0 && <>You have {myWork.tasks} checklist task{myWork.tasks > 1 ? "s" : ""} to complete. </>}
          <button type="button" className="link-button" onClick={() => setFilter({ ...filter, status: "MINE" })}>Show mine</button>
        </div>
      )}

      {error && <div className="error-message">{error}</div>}

      {showForm && <ChangeForm initial={EMPTY_CHANGE} people={people} submitLabel="Raise change request" onSubmit={create} />}

      <section className="panel quality-register">
        <div className="quality-filter">
          <input placeholder="Search change, department or description..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="ACTIVE">All active</option>
            <option value="MINE">Mine (owner / approver / tasks)</option>
            <option value="OVERDUE">Past planned date</option>
            {Object.entries(MOC_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Change</th><th>Type</th><th>Owner</th><th>Planned</th><th>Target risk</th><th>Tasks</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((c) => {
                const target = highestRisk(c.assessments.flatMap((a) => a.items), "target");
                const done = c.tasks.filter((t) => t.status !== "OPEN").length;
                return (
                  <tr key={c.id} className={c.id === selectedId ? "selected" : ""} style={{ cursor: "pointer" }} onClick={() => setSelectedId(c.id === selectedId ? null : c.id)}>
                    <td><strong>{c.moc_no}</strong><small>{c.title}</small></td>
                    <td>{(CHANGE_TYPES[c.change_type]?.label || c.change_type).split(" (")[0]}</td>
                    <td>{personName(c.owner_id) || "—"}</td>
                    <td>{c.planned_date ? (isChangeOverdue(c) ? <span className="hazard-flag">{c.planned_date}</span> : c.planned_date) : "—"}</td>
                    <td>{c.safety_impact === false ? <span className="workflow-status">No impact</span> : <RiskBadge scored={target} />}</td>
                    <td>{done}/{c.tasks.length}</td>
                    <td><span className="workflow-status">{MOC_STATUS_LABELS[c.status]}</span></td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan="7" className="dashboard-empty">{loading ? "Loading..." : "No matching change requests."}</td></tr>}
            </tbody>
          </table>
        </div>
        {selected && <ChangeDetail change={selected} role={role} userId={user?.id} people={people} onChanged={refresh} onError={setError} />}
      </section>
    </>
  );
}
