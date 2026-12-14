import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { SEVERITY_SCALE, severityLabel } from "../domain/hazardLog.js";
import {
  BARRIER_TYPES, BOWTIE_STATUS_LABELS, EFFECTIVENESS_LABELS, PROCESSES, TOP_EVENT_SUGGESTIONS,
  barrierHealth, barrierPerformance, canRecordBarrierEvent, checkBarrierAssessment, checkBowtieTransition,
  completenessIssues, isBowtieManager, isReviewDue, weakLines
} from "../domain/bowtie.js";
import { ASSESSMENT_STATUS_LABELS } from "../domain/riskAssessment.js";
import {
  addBarrier, addConsequence, addThreat, assessBarrier, createBowtie, deleteBarrierEvent, deletePart,
  listAssessmentOptions, listBowtieHistory, listBowties, recordBarrierEvent, transitionBowtie, updateBowtie
} from "../services/bowtieService.js";
import { listActiveProfiles, listRecentReports, searchOpenHazards } from "../services/riskAssessmentService.js";

const EMPTY_BOWTIE = { title: "", process: "FLIGHT_OPS", hazard: "", hazard_id: "", top_event: "", risk_assessment_id: "", owner_id: "", review_date: "" };
const EMPTY_BARRIER = { description: "", barrier_type: "PROCEDURE", owner_id: "" };

const NEXT_STEPS = {
  DRAFT: [{ to: "ACTIVE", label: "Activate bow tie", fields: ["review_date"] }, { to: "ARCHIVED", label: "Archive", fields: ["comment"], danger: true }],
  ACTIVE: [{ to: "DRAFT", label: "Revise (back to draft)", fields: ["comment"] }, { to: "ARCHIVED", label: "Archive", fields: ["comment"], danger: true }],
  ARCHIVED: [{ to: "DRAFT", label: "Reinstate as draft", fields: ["comment"] }]
};

const HEALTH_LABELS = { HEALTHY: "Healthy", WEAK: "Weak", DEGRADED: "Degraded", UNKNOWN: "Not assessed" };

function PersonSelect({ label, value, people, onChange }) {
  return (
    <label>{label}
      <select value={value || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">— select —</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.department ? ` (${p.department})` : ""}</option>)}
      </select>
    </label>
  );
}

function BowtieForm({ initial, people, onSubmit, onCancel, submitLabel }) {
  const [form, setForm] = useState(initial);
  const [hazardQuery, setHazardQuery] = useState("");
  const [hazards, setHazards] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => { listAssessmentOptions().then(setAssessments).catch(() => setAssessments([])); }, []);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => { searchOpenHazards(hazardQuery).then((h) => { if (active) setHazards(h); }).catch(() => {}); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [hazardQuery]);

  function pickHazard(id) {
    const h = hazards.find((x) => x.id === id);
    set({ hazard_id: id, hazard: h && !form.hazard ? h.hazard_description : form.hazard });
  }

  return (
    <form className="panel quality-form" onSubmit={(e) => { e.preventDefault(); onSubmit(form); }}>
      <label>Title<input required value={form.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Process
        <select value={form.process} onChange={(e) => set({ process: e.target.value })}>
          {Object.entries(PROCESSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label>Link to Hazard Log (optional)
        <input placeholder="Search hazard no. or description..." value={hazardQuery} onChange={(e) => setHazardQuery(e.target.value)} />
        <select value={form.hazard_id || ""} onChange={(e) => pickHazard(e.target.value)}>
          <option value="">Not linked</option>
          {hazards.map((h) => <option key={h.id} value={h.id}>{h.hazard_no} — {h.hazard_description}</option>)}
          {form.hazard_id && !hazards.some((h) => h.id === form.hazard_id) && <option value={form.hazard_id}>Currently linked hazard</option>}
        </select>
      </label>
      <label>Hazard<input required value={form.hazard} placeholder="e.g. Offshore helideck operations" onChange={(e) => set({ hazard: e.target.value })} /></label>
      <label className="full">Top event (the moment control is lost)<input required list="bt-top-events" value={form.top_event} placeholder="Pick a common top event or type your own" onChange={(e) => set({ top_event: e.target.value })} /><datalist id="bt-top-events">{TOP_EVENT_SUGGESTIONS.map((t) => <option key={t} value={t} />)}</datalist></label>
      <label>Supports risk assessment (optional)
        <select value={form.risk_assessment_id || ""} onChange={(e) => set({ risk_assessment_id: e.target.value })}>
          <option value="">Not linked</option>
          {assessments.map((a) => <option key={a.id} value={a.id}>{a.assessment_no} rev {a.revision} — {a.title}</option>)}
        </select>
      </label>
      <PersonSelect label="Owner" value={form.owner_id} people={people} onChange={(v) => set({ owner_id: v })} />
      <label>Next review date<input type="date" value={form.review_date || ""} onChange={(e) => set({ review_date: e.target.value })} /></label>
      <div className="form-actions full"><button>{submitLabel}</button>{onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

function BarrierChip({ barrier, events, selected, onSelect }) {
  const health = barrierHealth(barrier, events);
  return (
    <button type="button" className={`bt-barrier bt-${health.level.toLowerCase()}${selected ? " selected" : ""}`} title={`${barrier.barrier_no} · ${BARRIER_TYPES[barrier.barrier_type]} · ${health.reason}`} onClick={() => onSelect(barrier.id)}>
      <small>{barrier.barrier_no}</small>{barrier.description}
    </button>
  );
}

function AddBarrierForm({ people, onSave, onCancel }) {
  const [form, setForm] = useState(EMPTY_BARRIER);
  return (
    <form className="bt-add-form" onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
      <input required placeholder="Barrier description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <select value={form.barrier_type} onChange={(e) => setForm({ ...form, barrier_type: e.target.value })}>
        {Object.entries(BARRIER_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <select value={form.owner_id} onChange={(e) => setForm({ ...form, owner_id: e.target.value })}>
        <option value="">Owner —</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      </select>
      <button>Add</button><button type="button" className="secondary" onClick={onCancel}>Cancel</button>
    </form>
  );
}

function BarrierPanel({ barrier, bowtie, events, role, userId, people, reports, onChanged, onError }) {
  const [mode, setMode] = useState(null);
  const [input, setInput] = useState({});
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";
  const perf = barrierPerformance(events);
  const health = barrierHealth(barrier, events);
  const canAssess = checkBarrierAssessment({ barrier, bowtie, role, userId, input: { effectiveness: "EFFECTIVE", assessment_note: "x" } }).allowed;
  const canRecord = bowtie.status === "ACTIVE" && canRecordBarrierEvent(role);
  const manager = isBowtieManager(role);

  useEffect(() => { setMode(null); setInput({}); }, [barrier.id]);

  async function submit(e) {
    e.preventDefault();
    try {
      if (mode === "assess") {
        const check = checkBarrierAssessment({ barrier, bowtie, role, userId, input });
        if (!check.allowed) { onError(check.reason); return; }
        await assessBarrier(barrier, input);
      } else {
        if (!input.outcome) { onError("Choose whether the barrier worked or failed."); return; }
        await recordBarrierEvent(barrier.id, input);
      }
      setMode(null); setInput({}); onChanged();
    } catch (err) { onError(err.message || "Unable to save."); }
  }

  return (
    <div className="bt-barrier-panel">
      <h3>{barrier.barrier_no} — {barrier.description}</h3>
      <dl>
        <dt>Side</dt><dd>{barrier.side === "PREVENTIVE" ? "Preventive (stops the top event)" : "Recovery (limits the consequence)"}</dd>
        <dt>Type</dt><dd>{BARRIER_TYPES[barrier.barrier_type]}</dd>
        <dt>Owner</dt><dd>{personName(barrier.owner_id) || "Not assigned"}</dd>
        <dt>Effectiveness</dt><dd>{EFFECTIVENESS_LABELS[barrier.effectiveness]}{barrier.assessed_at ? ` · ${new Date(barrier.assessed_at).toLocaleDateString()}` : ""}{barrier.assessment_note ? ` — ${barrier.assessment_note}` : ""}</dd>
        <dt>Performance</dt><dd>Worked {perf.worked} · Failed {perf.failed}{perf.total ? ` · failure rate ${Math.round(perf.failureRate * 100)}%` : ""}</dd>
        <dt>Health</dt><dd><span className={`bt-health bt-${health.level.toLowerCase()}`}>{HEALTH_LABELS[health.level]}</span> {health.reason}</dd>
      </dl>
      {events.length > 0 && (
        <ul className="bt-events">
          {events.map((ev) => (
            <li key={ev.id}>
              <span className={`bt-health bt-${ev.outcome === "WORKED" ? "healthy" : "degraded"}`}>{ev.outcome === "WORKED" ? "Worked" : "Failed"}</span>
              {ev.safety_reports ? <Link to={`/reports/${ev.safety_reports.id}`}>{ev.safety_reports.report_no} {ev.safety_reports.title}</Link> : <span>No report</span>}
              <small>{new Date(ev.recorded_at).toLocaleDateString()}{ev.note ? ` — ${ev.note}` : ""}</small>
              {manager && <button type="button" className="link-button" onClick={() => deleteBarrierEvent(ev.id).then(onChanged).catch((e) => onError(e.message))}>Remove</button>}
            </li>
          ))}
        </ul>
      )}
      {!mode && (
        <div className="form-actions">
          {canAssess && <button type="button" className="secondary" onClick={() => { setMode("assess"); setInput({ effectiveness: barrier.effectiveness === "NOT_ASSESSED" ? "EFFECTIVE" : barrier.effectiveness }); }}>Assess effectiveness</button>}
          {canRecord && <button type="button" className="secondary" onClick={() => setMode("event")}>Record performance from a report</button>}
          {manager && bowtie.status === "DRAFT" && <button type="button" className="link-button" onClick={() => deletePart("bowtie_barriers", barrier.id).then(onChanged).catch((e) => onError(e.message))}>Remove barrier</button>}
        </div>
      )}
      {mode === "assess" && (
        <form className="quality-form" onSubmit={submit}>
          <label>Effectiveness
            <select value={input.effectiveness} onChange={(e) => setInput({ ...input, effectiveness: e.target.value })}>
              {["EFFECTIVE", "PARTIAL", "INEFFECTIVE"].map((k) => <option key={k} value={k}>{EFFECTIVENESS_LABELS[k]}</option>)}
            </select>
          </label>
          <label className="full">Evidence (audit, test, inspection, report review)<textarea rows="2" value={input.assessment_note || ""} onChange={(e) => setInput({ ...input, assessment_note: e.target.value })} /></label>
          <div className="form-actions full"><button>Save rating</button><button type="button" className="secondary" onClick={() => setMode(null)}>Cancel</button></div>
        </form>
      )}
      {mode === "event" && (
        <form className="quality-form" onSubmit={submit}>
          <label>Safety report
            <select value={input.report_id || ""} onChange={(e) => setInput({ ...input, report_id: e.target.value })}>
              <option value="">— no report —</option>
              {reports.map((r) => <option key={r.id} value={r.id}>{r.report_no} {r.title}</option>)}
            </select>
          </label>
          <label>Outcome
            <select value={input.outcome || ""} onChange={(e) => setInput({ ...input, outcome: e.target.value })}>
              <option value="">— select —</option>
              <option value="WORKED">Barrier worked</option>
              <option value="FAILED">Barrier failed / was bypassed</option>
            </select>
          </label>
          <label className="full">Note<textarea rows="2" value={input.note || ""} onChange={(e) => setInput({ ...input, note: e.target.value })} /></label>
          <div className="form-actions full"><button>Record</button><button type="button" className="secondary" onClick={() => setMode(null)}>Cancel</button></div>
        </form>
      )}
    </div>
  );
}

function BowtieDetail({ bowtie, role, userId, people, onChanged, onError }) {
  const manager = isBowtieManager(role);
  const draft = bowtie.status === "DRAFT";
  const editable = manager && draft;
  const [editing, setEditing] = useState(false);
  const [selectedBarrier, setSelectedBarrier] = useState(null);
  const [adding, setAdding] = useState(null); // { kind: "threat" | "consequence" } or { side, line_id }
  const [partText, setPartText] = useState("");
  const [partSeverity, setPartSeverity] = useState("");
  const [step, setStep] = useState(null);
  const [stepInput, setStepInput] = useState({});
  const [history, setHistory] = useState([]);
  const [reports, setReports] = useState([]);
  const personName = (id) => people.find((p) => p.id === id)?.full_name || "";
  const weak = weakLines(bowtie);
  const issues = completenessIssues(bowtie, bowtie);
  const barrier = bowtie.barriers.find((b) => b.id === selectedBarrier) || null;

  useEffect(() => {
    listBowtieHistory(bowtie.id).then(setHistory).catch(() => setHistory([]));
    setStep(null); setStepInput({}); setEditing(false); setAdding(null);
  }, [bowtie.id, bowtie.status]);
  useEffect(() => { if (canRecordBarrierEvent(role)) listRecentReports().then(setReports).catch(() => setReports([])); }, [role]);

  const steps = manager ? (NEXT_STEPS[bowtie.status] || []) : [];

  async function runStep(e) {
    e.preventDefault();
    const check = checkBowtieTransition({ bowtie, threats: bowtie.threats, consequences: bowtie.consequences, barriers: bowtie.barriers, to: step.to, role, input: stepInput });
    if (!check.allowed) { onError(check.reason); return; }
    try { await transitionBowtie(bowtie, step.to, stepInput); onChanged(); }
    catch (err) { onError(err.message || "Unable to update bow tie."); }
  }

  async function savePart(e) {
    e.preventDefault();
    try {
      if (adding.kind === "threat") await addThreat(bowtie.id, partText);
      else await addConsequence(bowtie.id, partText, partSeverity);
      setAdding(null); setPartText(""); setPartSeverity(""); onChanged();
    } catch (err) { onError(err.message || "Unable to add."); }
  }

  async function saveBarrier(form) {
    try { await addBarrier(bowtie.id, { ...form, side: adding.side, line_id: adding.line_id }); setAdding(null); onChanged(); }
    catch (err) { onError(err.message || "Unable to add barrier."); }
  }

  async function save(form) {
    try { await updateBowtie(bowtie.id, form); setEditing(false); onChanged(); }
    catch (err) { onError(err.message || "Unable to save bow tie."); }
  }

  const barriersFor = (side, key, id) => bowtie.barriers.filter((b) => b.side === side && b[key] === id);
  const addingBarrierFor = (side, id) => adding?.side === side && adding.line_id === id;

  return (
    <div className="panel quality-detail ra-detail">
      <h2>{bowtie.bowtie_no} — {bowtie.title}</h2>
      {editing ? (
        <BowtieForm initial={{ ...EMPTY_BOWTIE, ...bowtie }} people={people} submitLabel="Save" onSubmit={save} onCancel={() => setEditing(false)} />
      ) : (
        <dl>
          <dt>Status</dt><dd>{BOWTIE_STATUS_LABELS[bowtie.status]}{bowtie.status_comment ? ` — ${bowtie.status_comment}` : ""}</dd>
          <dt>Process</dt><dd>{PROCESSES[bowtie.process]}</dd>
          <dt>Owner</dt><dd>{personName(bowtie.owner_id) || "Not assigned"}</dd>
          <dt>Next review</dt><dd>{bowtie.review_date || "—"}{isReviewDue(bowtie) ? " · OVERDUE" : ""}</dd>
          <dt>Hazard Log</dt><dd>{bowtie.hazard_threat_log ? <Link to="/hazard-log">{bowtie.hazard_threat_log.hazard_no} {bowtie.hazard_threat_log.hazard_description}</Link> : "Not linked"}</dd>
          <dt>Risk assessment</dt><dd>{bowtie.risk_assessments ? <Link to={`/risk-assessment?open=${bowtie.risk_assessments.id}`}>{bowtie.risk_assessments.assessment_no} rev {bowtie.risk_assessments.revision} {bowtie.risk_assessments.title} ({ASSESSMENT_STATUS_LABELS[bowtie.risk_assessments.status]})</Link> : "Not linked"}</dd>
        </dl>
      )}
      {editable && !editing && <button type="button" className="secondary" onClick={() => setEditing(true)}>Edit details</button>}

      <div className="bt-diagram">
        <div className="bt-side">
          <h4>Threats → preventive barriers</h4>
          {bowtie.threats.map((t) => (
            <div key={t.id} className={`bt-line${weak.includes(t.id) && bowtie.status === "ACTIVE" ? " bt-weak-line" : ""}`}>
              <div className="bt-node bt-threat">{t.description}{editable && <button type="button" className="link-button" onClick={() => deletePart("bowtie_threats", t.id).then(onChanged).catch((e) => onError(e.message))}>×</button>}</div>
              <div className="bt-barriers">
                {barriersFor("PREVENTIVE", "threat_id", t.id).map((b) => <BarrierChip key={b.id} barrier={b} events={bowtie.eventsByBarrier[b.id]} selected={b.id === selectedBarrier} onSelect={(id) => setSelectedBarrier(id === selectedBarrier ? null : id)} />)}
                {editable && !addingBarrierFor("PREVENTIVE", t.id) && <button type="button" className="bt-add" onClick={() => setAdding({ side: "PREVENTIVE", line_id: t.id })}>+ barrier</button>}
              </div>
              {addingBarrierFor("PREVENTIVE", t.id) && <AddBarrierForm people={people} onSave={saveBarrier} onCancel={() => setAdding(null)} />}
            </div>
          ))}
          {!bowtie.threats.length && <p className="dashboard-empty">No threats yet.</p>}
          {editable && adding?.kind !== "threat" && <button type="button" className="bt-add" onClick={() => setAdding({ kind: "threat" })}>+ threat</button>}
          {adding?.kind === "threat" && (
            <form className="bt-add-form" onSubmit={savePart}>
              <input required autoFocus placeholder="Threat (cause)" value={partText} onChange={(e) => setPartText(e.target.value)} />
              <button>Add</button><button type="button" className="secondary" onClick={() => setAdding(null)}>Cancel</button>
            </form>
          )}
        </div>

        <div className="bt-centre">
          <div className="bt-node bt-hazard"><small>Hazard</small>{bowtie.hazard}</div>
          <div className="bt-node bt-top-event"><small>Top event</small>{bowtie.top_event}</div>
        </div>

        <div className="bt-side">
          <h4>Recovery barriers → consequences</h4>
          {bowtie.consequences.map((c) => (
            <div key={c.id} className={`bt-line bt-line-right${weak.includes(c.id) && bowtie.status === "ACTIVE" ? " bt-weak-line" : ""}`}>
              <div className="bt-barriers">
                {barriersFor("RECOVERY", "consequence_id", c.id).map((b) => <BarrierChip key={b.id} barrier={b} events={bowtie.eventsByBarrier[b.id]} selected={b.id === selectedBarrier} onSelect={(id) => setSelectedBarrier(id === selectedBarrier ? null : id)} />)}
                {editable && !addingBarrierFor("RECOVERY", c.id) && <button type="button" className="bt-add" onClick={() => setAdding({ side: "RECOVERY", line_id: c.id })}>+ barrier</button>}
              </div>
              <div className="bt-node bt-consequence">{c.description}{c.severity ? <small>Severity {c.severity} — {severityLabel(c.severity)}</small> : null}{editable && <button type="button" className="link-button" onClick={() => deletePart("bowtie_consequences", c.id).then(onChanged).catch((e) => onError(e.message))}>×</button>}</div>
              {addingBarrierFor("RECOVERY", c.id) && <AddBarrierForm people={people} onSave={saveBarrier} onCancel={() => setAdding(null)} />}
            </div>
          ))}
          {!bowtie.consequences.length && <p className="dashboard-empty">No consequences yet.</p>}
          {editable && adding?.kind !== "consequence" && <button type="button" className="bt-add" onClick={() => setAdding({ kind: "consequence" })}>+ consequence</button>}
          {adding?.kind === "consequence" && (
            <form className="bt-add-form" onSubmit={savePart}>
              <input required autoFocus placeholder="Consequence (outcome)" value={partText} onChange={(e) => setPartText(e.target.value)} />
              <select value={partSeverity} onChange={(e) => setPartSeverity(e.target.value)}>
                <option value="">Severity —</option>
                {SEVERITY_SCALE.map((s) => <option key={s.value} value={s.value}>{s.value} — {s.label}</option>)}
              </select>
              <button>Add</button><button type="button" className="secondary" onClick={() => setAdding(null)}>Cancel</button>
            </form>
          )}
        </div>
      </div>
      <p className="bt-legend">
        <span className="bt-health bt-healthy">Healthy</span> <span className="bt-health bt-weak">Weak</span> <span className="bt-health bt-degraded">Degraded</span> <span className="bt-health bt-unknown">Not assessed</span>
        {bowtie.status === "ACTIVE" && weak.length > 0 && <> · <strong>{weak.length}</strong> line{weak.length > 1 ? "s have" : " has"} no healthy barrier (highlighted)</>}
      </p>
      {draft && issues.length > 0 && <p className="moc-hint">Before activation: {issues[0]}</p>}

      {barrier && <BarrierPanel barrier={barrier} bowtie={bowtie} events={bowtie.eventsByBarrier[barrier.id] || []} role={role} userId={userId} people={people} reports={reports} onChanged={onChanged} onError={onError} />}

      {steps.length > 0 && !step && (
        <div className="form-actions ra-steps">
          {steps.map((s) => <button key={s.to} type="button" className={s.danger ? "danger" : ""} onClick={() => { setStep(s); setStepInput(s.fields?.includes("review_date") ? { review_date: bowtie.review_date || "" } : {}); }}>{s.label}</button>)}
        </div>
      )}
      {step && (
        <form className="quality-form ra-step-form" onSubmit={runStep}>
          {step.fields?.includes("review_date") && <label>Next review date<input type="date" required value={stepInput.review_date || ""} onChange={(e) => setStepInput({ ...stepInput, review_date: e.target.value })} /></label>}
          {step.fields?.includes("comment") && <label className="full">Reason<textarea rows="2" value={stepInput.comment || ""} onChange={(e) => setStepInput({ ...stepInput, comment: e.target.value })} /></label>}
          <div className="form-actions full"><button>{step.label}</button><button type="button" className="secondary" onClick={() => setStep(null)}>Cancel</button></div>
        </form>
      )}

      {history.length > 0 && (
        <ol className="quality-history">
          {history.map((h) => <li key={h.id}><small>{new Date(h.changed_at).toLocaleString()}</small> {h.from_status ? `${BOWTIE_STATUS_LABELS[h.from_status]} → ` : ""}{BOWTIE_STATUS_LABELS[h.to_status]}{h.comment ? ` — ${h.comment}` : ""}</li>)}
        </ol>
      )}
    </div>
  );
}

export default function BowTie() {
  const { profile, user } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const manager = isBowtieManager(role);
  const [searchParams] = useSearchParams();
  const [bowties, setBowties] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [selectedId, setSelectedId] = useState(searchParams.get("open"));
  const [filter, setFilter] = useState({ search: "", status: "CURRENT", process: "" });

  async function refresh() {
    setLoading(true); setError("");
    try { setBowties(await listBowties()); }
    catch (e) { setError(e.message || "Unable to load bow ties."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); listActiveProfiles().then(setPeople).catch(() => setPeople([])); }, []);

  const stats = useMemo(() => {
    const active = bowties.filter((b) => b.status === "ACTIVE");
    const barrierHealths = active.flatMap((b) => b.barriers.map((x) => barrierHealth(x, b.eventsByBarrier[x.id]).level));
    return {
      active: active.length,
      degraded: barrierHealths.filter((l) => l === "DEGRADED").length,
      weakLines: active.reduce((n, b) => n + weakLines(b).length, 0),
      reviewDue: bowties.filter((b) => isReviewDue(b)).length
    };
  }, [bowties]);

  const myBarriers = useMemo(() => bowties.filter((b) => b.status === "ACTIVE").flatMap((b) => b.barriers).filter((x) => x.owner_id === user?.id && x.effectiveness === "NOT_ASSESSED").length, [bowties, user?.id]);

  const visible = useMemo(() => bowties.filter((b) => {
    const text = `${b.bowtie_no} ${b.title} ${b.hazard} ${b.top_event}`.toLowerCase();
    if (!text.includes(filter.search.toLowerCase())) return false;
    if (filter.process && b.process !== filter.process) return false;
    if (filter.status === "CURRENT") return b.status !== "ARCHIVED";
    if (filter.status === "REVIEW_DUE") return isReviewDue(b);
    return filter.status === "ALL" || b.status === filter.status;
  }), [bowties, filter]);

  const selected = bowties.find((b) => b.id === selectedId) || null;

  async function create(form) {
    try { const created = await createBowtie(form); setShowForm(false); setSelectedId(created.id); refresh(); }
    catch (err) { setError(err.message || "Unable to create bow tie."); }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">RISK MANAGEMENT</p>
          <h1>Bow Tie Analysis</h1>
          <p>Map threats, barriers and consequences around each top event, and track how the barriers perform in real events.</p>
        </div>
        {manager && <button onClick={() => setShowForm((v) => !v)}>{showForm ? "Cancel" : "+ New bow tie"}</button>}
      </div>

      <section className="quality-metrics">
        <article><span>Active bow ties</span><strong>{stats.active}</strong></article>
        <article className={stats.degraded ? "warning" : "success"}><span>Degraded barriers</span><strong>{stats.degraded}</strong></article>
        <article className={stats.weakLines ? "warning" : "success"}><span>Lines without a healthy barrier</span><strong>{stats.weakLines}</strong></article>
        <article className={stats.reviewDue ? "warning" : "success"}><span>Review overdue</span><strong>{stats.reviewDue}</strong></article>
      </section>
      {myBarriers > 0 && <div className="ra-my-tasks">You own {myBarriers} barrier{myBarriers > 1 ? "s" : ""} that {myBarriers > 1 ? "have" : "has"} not been assessed yet.</div>}

      {error && <div className="error-message">{error}</div>}
      {showForm && manager && <BowtieForm initial={EMPTY_BOWTIE} people={people} submitLabel="Create bow tie" onSubmit={create} />}

      <section className="panel quality-register">
        <div className="quality-filter">
          <input placeholder="Search bow tie, hazard or top event..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.process} onChange={(e) => setFilter({ ...filter, process: e.target.value })}>
            <option value="">All processes</option>
            {Object.entries(PROCESSES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="CURRENT">Draft and active</option>
            <option value="REVIEW_DUE">Review overdue</option>
            {Object.entries(BOWTIE_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Bow tie</th><th>Process</th><th>Top event</th><th>Barriers</th><th>Degraded</th><th>Review</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((b) => {
                const degraded = b.barriers.filter((x) => barrierHealth(x, b.eventsByBarrier[x.id]).level === "DEGRADED").length;
                return (
                  <tr key={b.id} className={b.id === selectedId ? "selected" : ""} style={{ cursor: "pointer" }} onClick={() => setSelectedId(b.id === selectedId ? null : b.id)}>
                    <td><strong>{b.bowtie_no}</strong><small>{b.title}</small></td>
                    <td>{PROCESSES[b.process]}</td>
                    <td>{b.top_event}</td>
                    <td>{b.barriers.filter((x) => x.side === "PREVENTIVE").length} preventive · {b.barriers.filter((x) => x.side === "RECOVERY").length} recovery</td>
                    <td>{degraded ? <span className="hazard-flag">{degraded}</span> : "0"}</td>
                    <td>{b.review_date ? (isReviewDue(b) ? <span className="hazard-flag">{b.review_date}</span> : b.review_date) : "—"}</td>
                    <td><span className="workflow-status">{BOWTIE_STATUS_LABELS[b.status]}</span></td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan="7" className="dashboard-empty">{loading ? "Loading..." : "No matching bow ties."}</td></tr>}
            </tbody>
          </table>
        </div>
        {selected && <BowtieDetail bowtie={selected} role={role} userId={user?.id} people={people} onChanged={refresh} onError={setError} />}
      </section>
    </>
  );
}
