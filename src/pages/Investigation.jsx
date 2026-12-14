import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import {
  addRecommendation, assignInvestigation, decideRecommendation, deleteRecommendation, listInvestigationHistory,
  listInvestigations, listPeople, listReportsAwaitingInvestigation, moveInvestigation, openInvestigation, saveInvestigation, updateRecommendation
} from "../services/investigationService.js";
import {
  FACTOR_CATEGORIES, INVESTIGATION_STATUS_LABELS, METHODS, RECOMMENDATION_STATUS_LABELS, canEditInvestigation, checkInvestigationTransition,
  checkRecommendationDecision, defaultInvestigationDueDate, dueState, isInvestigatorRole, isManager, reviewReadinessIssues
} from "../domain/investigation.js";
import { listHazardsForReport, linkReportToHazard, unlinkReportFromHazard, searchHazards, suggestHazardsForReport } from "../services/hazardLogService.js";
import { TemEditor, TemSummary } from "../components/TemSection.jsx";
import { emptyTem, hasTemContent, normalizeTem, validateTem } from "../domain/tem.js";
import { QRH_EVENT_GROUPS, QRH_EMERGENCY_SECTIONS, QRH_MALFUNCTION_SECTIONS, QRH_CAS_WARNING_MESSAGES, QRH_CAS_CAUTION_MESSAGES } from "../config/qrhEventCatalog.js";

const QRH_SECTIONS_BY_GROUP = { EMERGENCY: QRH_EMERGENCY_SECTIONS, MALFUNCTION: QRH_MALFUNCTION_SECTIONS };
const QRH_CAS_ALL = [...QRH_CAS_WARNING_MESSAGES.map((m) => ({ ...m, kind: "WARNING" })), ...QRH_CAS_CAUTION_MESSAGES.map((m) => ({ ...m, kind: "CAUTION" }))];

function TolerabilityBadge({ tolerability }) {
  if (!tolerability) return <span className="workflow-status">Not assessed</span>;
  return <span className={`risk-badge risk-${tolerability.toLowerCase()}`}>{tolerability}</span>;
}

// Root-cause-driven hazard linkage: once an investigation records a root cause, that root
// cause is exactly the kind of finding the Hazard and Threat Log exists to capture (ICAO
// Doc 9859 reactive hazard identification). This panel suggests matching Open hazards from
// the report's own QRH classification AND the investigator's root-cause / contributing
// factors text, and lets the investigator confirm-link — same pattern as Report Detail,
// nothing here writes hazard_report_link automatically.
function RootCauseHazardPanel({ report, form }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestLoading, setSuggestLoading] = useState(true);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [note, setNote] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    try { setLinks(await listHazardsForReport(report.id)); }
    catch (e) { setError(e.message || "Unable to load linked hazards."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, [report.id]);

  useEffect(() => {
    let active = true;
    const d = report.form_data || {};
    const groupLabel = QRH_EVENT_GROUPS.find((g) => g.key === d.qrh_group)?.label;
    const sectionLabel = QRH_SECTIONS_BY_GROUP[d.qrh_group]?.find((s) => s.key === d.qrh_section)?.label;
    const casMatch = QRH_CAS_ALL.find((m) => m.caption === d.qrh_cas_message);
    const rootCauseText = [form.root_cause, form.contributing_factors, form.immediate_cause].filter(Boolean).join(" ");

    if (!d.qrh_group && !rootCauseText.trim()) { setSuggestions([]); setSuggestLoading(false); return undefined; }

    setSuggestLoading(true);
    suggestHazardsForReport({
      qrhGroupLabel: groupLabel,
      qrhSectionLabel: sectionLabel,
      qrhTopic: d.qrh_topic,
      qrhCasCaption: d.qrh_cas_message,
      qrhCasMeaning: casMatch?.meaning,
      description: [report.description, rootCauseText].filter(Boolean).join(" ")
    })
      .then((hits) => { if (active) setSuggestions(hits); })
      .catch((e) => { if (active) setError(e.message || "Unable to compute hazard suggestions."); })
      .finally(() => { if (active) setSuggestLoading(false); });

    return () => { active = false; };
    // Re-runs when the investigator edits root cause / contributing factors, since that
    // text is part of the match query.
  }, [report.id, report.form_data, form.root_cause, form.contributing_factors, form.immediate_cause]);

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const hits = await searchHazards(query.trim());
        if (active) setResults(hits.filter((h) => !links.some((l) => l.hazard_threat_log?.id === h.id)));
      } catch (e) {
        if (active) setError(e.message || "Unable to search hazard register.");
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, links]);

  const linkedIds = new Set(links.map((l) => l.hazard_threat_log?.id).filter(Boolean));
  const visibleSuggestions = suggestions.filter((h) => !linkedIds.has(h.id) && !dismissed.has(h.id));

  async function link(hazardId, linkNote) {
    setError("");
    try {
      await linkReportToHazard(hazardId, report.id, linkNote);
      setQuery(""); setResults([]); setNote("");
      refresh();
    } catch (err) {
      setError(err.message || "Unable to link this hazard.");
    }
  }

  async function unlink(linkId) {
    setError("");
    try { await unlinkReportFromHazard(linkId); refresh(); }
    catch (err) { setError(err.message || "Unable to remove this link."); }
  }

  return (
    <section className="panel hazard-link-panel spacing-top">
      <h2>Root Cause &amp; Hazard Register</h2>
      <p className="hazard-link-hint">A confirmed root cause is exactly the kind of finding the Hazard and Threat Log exists to capture. Link this investigation to the hazard(s) it substantiates before completing it — recurring root causes are a signal the hazard needs to be reviewed or escalated.</p>
      {error && <div className="error-message">{error}</div>}

      {!suggestLoading && visibleSuggestions.length > 0 && (
        <ul className="hazard-suggest-list">
          {visibleSuggestions.map((h) => (
            <li key={h.id}>
              <div>
                <strong>{h.hazard_no}</strong> — {h.hazard_description}
                <small className="hazard-link-note">Matched on: {h.matchedTerms.slice(0, 6).join(", ")} · {Math.round(h.matchScore * 100)}% overlap</small>
              </div>
              <div className="hazard-suggest-actions">
                <button type="button" onClick={() => link(h.id, "Auto-suggested from investigation root cause, confirmed by investigator.")}>Confirm Link</button>
                <button type="button" className="link-button" onClick={() => setDismissed((prev) => new Set(prev).add(h.id))}>Not relevant</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {suggestLoading && <p className="dashboard-empty">Matching root cause against the hazard register...</p>}

      <div className="hazard-link-search">
        <input placeholder="Search hazard no. or description to link..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="full">Link note (optional)<input placeholder="Why this investigation confirms this hazard" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {searching && <small>Searching...</small>}
        {results.length > 0 && (
          <ul className="hazard-link-results">
            {results.map((h) => (
              <li key={h.id}>
                <span><strong>{h.hazard_no}</strong> {h.hazard_description}</span>
                <button type="button" onClick={() => link(h.id, note)}>Link</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ul className="hazard-link-list">
        {links.map((l) => {
          const h = l.hazard_threat_log;
          const tolerability = h?.hazard_risk_assessment?.revised_tolerability || h?.hazard_risk_assessment?.current_tolerability;
          return (
            <li key={l.id}>
              <div>
                <strong>{h?.hazard_no}</strong> — {h?.hazard_description}
                {l.link_note && <small className="hazard-link-note">{l.link_note}</small>}
              </div>
              <div className="hazard-link-meta">
                <TolerabilityBadge tolerability={tolerability} />
                <span className="workflow-status">{h?.status}</span>
                <button type="button" className="link-button" onClick={() => unlink(l.id)}>Remove</button>
              </div>
            </li>
          );
        })}
        {!links.length && <li className="dashboard-empty">{loading ? "Loading..." : "No hazards linked to this investigation yet."}</li>}
      </ul>
    </section>
  );
}

function PersonSelect({ label, value, people, onChange, required = false, filter }) {
  const list = filter ? people.filter(filter) : people;
  return (
    <label>{label}
      <select value={value || ""} required={required} onChange={(e) => onChange(e.target.value)}>
        <option value="">— select —</option>
        {list.map((p) => <option key={p.id} value={p.id}>{p.full_name || "(no name)"}{p.department ? ` (${p.department})` : ""}</option>)}
      </select>
    </label>
  );
}

function DueBadge({ investigation }) {
  const state = dueState(investigation);
  if (state === "none") return <span>{investigation.due_date || "—"}</span>;
  if (state === "overdue") return <span className="hazard-flag">Overdue · {investigation.due_date}</span>;
  if (state === "due24") return <span className="hazard-flag">Due within 24 h · {investigation.due_date}</span>;
  if (state === "due72") return <span className="workflow-status">Due within 72 h · {investigation.due_date}</span>;
  return <span>{investigation.due_date}</span>;
}

const EMPTY_REC = { recommendation: "", owner_id: "", due_date: "" };

function RecommendationRow({ rec, investigation, manager, editable, people, personName, onChanged, onError }) {
  const [owner, setOwner] = useState(rec.owner_id || "");
  const [due, setDue] = useState(rec.due_date || "");
  const canSetOwner = rec.status === "PROPOSED" && (manager || editable);
  const dirty = owner !== (rec.owner_id || "") || due !== (rec.due_date || "");
  async function run(fn) { onError(""); try { await fn(); onChanged(); } catch (e) { onError(e.message || "Unable to update the recommendation."); } }
  const actor = { role: manager ? "safety_manager" : "" };
  return (
    <li className="ra-mitigation">
      <div>
        <strong>{rec.recommendation}</strong>
        <small>{RECOMMENDATION_STATUS_LABELS[rec.status]}{rec.owner_id ? ` · Owner: ${personName(rec.owner_id) || "assigned"}` : ""}{rec.due_date ? ` · Due ${rec.due_date}` : ""}{rec.capa_action_id ? " · Corrective action raised on the report" : ""}</small>
      </div>
      {canSetOwner && (
        <div className="ra-inline-form">
          <PersonSelect label="Owner" value={owner} people={people} onChange={setOwner} />
          <label>Due date<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          {dirty && <button type="button" onClick={() => run(() => updateRecommendation(rec.id, { owner_id: owner, due_date: due }))}>Save</button>}
        </div>
      )}
      <div className="ra-mitigation-actions">
        {manager && rec.status === "PROPOSED" && investigation.status !== "COMPLETED" && (
          <>
            <button type="button" disabled={dirty} title={dirty ? "Save owner and due date first" : ""} onClick={() => {
              const check = checkRecommendationDecision(rec, "ACCEPTED", actor, investigation.status);
              if (!check.ok) { onError(check.reason); return; }
              run(() => decideRecommendation(rec.id, "ACCEPTED"));
            }}>Accept → corrective action</button>
            <button type="button" className="secondary" onClick={() => run(() => decideRecommendation(rec.id, "REJECTED"))}>Reject</button>
          </>
        )}
        {editable && rec.status === "PROPOSED" && <button type="button" className="link-button" onClick={() => run(() => deleteRecommendation(rec.id))}>Remove</button>}
      </div>
    </li>
  );
}

function CaseDetail({ investigation, role, userId, people, onChanged, onError }) {
  const actor = { id: userId, role };
  const manager = isManager(role);
  const editable = canEditInvestigation(investigation, actor);
  const report = investigation.report || {};
  const isFlightOps = report.report_type === "Flight Operations Report";
  const personName = (id) => people.find((p) => p.id === id)?.full_name || (id === userId ? "You" : "");

  const initialForm = () => ({
    summary: investigation.summary || "",
    method: investigation.method || "",
    immediate_cause: investigation.immediate_cause || "",
    contributing_factors: investigation.contributing_factors || "",
    root_cause: investigation.root_cause || "",
    factor_categories: investigation.factor_categories || [],
    no_recommendation_reason: investigation.no_recommendation_reason || ""
  });
  const [form, setForm] = useState(initialForm);
  const [tem, setTem] = useState(emptyTem());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [recForm, setRecForm] = useState(null);
  const [assign, setAssign] = useState({ lead_investigator_id: investigation.lead_investigator_id || "", due_date: investigation.due_date || "" });
  const [step, setStep] = useState(null);
  const [comment, setComment] = useState("");
  const [history, setHistory] = useState([]);

  useEffect(() => {
    setForm(initialForm());
    const source = hasTemContent(investigation.tem_assessment) ? investigation.tem_assessment : report.form_data?.tem;
    setTem(hasTemContent(source) ? normalizeTem(source) : emptyTem());
    setAssign({ lead_investigator_id: investigation.lead_investigator_id || "", due_date: investigation.due_date || "" });
    setStep(null); setComment(""); setSaved(false);
    listInvestigationHistory(investigation.id).then(setHistory).catch(() => setHistory([]));
  }, [investigation]); // eslint-disable-line react-hooks/exhaustive-deps

  const temProblems = isFlightOps ? validateTem(tem) : [];
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setSaved(false); };
  const toggleFactor = (key) => set({ factor_categories: form.factor_categories.includes(key) ? form.factor_categories.filter((k) => k !== key) : [...form.factor_categories, key] });

  async function save(e) {
    e?.preventDefault();
    if (temProblems.length) { onError("Complete or remove the incomplete Threat & Error Management rows."); return false; }
    setSaving(true); onError("");
    try {
      const input = { ...form };
      if (isFlightOps) input.tem_assessment = hasTemContent(tem) ? normalizeTem(tem) : null;
      await saveInvestigation(investigation.id, input);
      setSaved(true); onChanged();
      return true;
    } catch (err) { onError(err.message || "Unable to save the investigation."); return false; }
    finally { setSaving(false); }
  }

  async function addRec(e) {
    e.preventDefault(); onError("");
    try { await addRecommendation(investigation.id, recForm); setRecForm(null); onChanged(); }
    catch (err) { onError(err.message || "Unable to add the recommendation."); }
  }

  async function saveAssignment() {
    onError("");
    try { await assignInvestigation(investigation.id, assign); onChanged(); }
    catch (err) { onError(err.message || "Unable to update the assignment."); }
  }

  const merged = { ...investigation, ...form };
  const steps = [];
  if (investigation.status === "OPEN") steps.push({ to: "IN_PROGRESS", label: "Start investigation" });
  if (investigation.status === "IN_PROGRESS") steps.push({ to: "PENDING_REVIEW", label: "Submit for review" });
  if (investigation.status === "PENDING_REVIEW") {
    steps.push({ to: "COMPLETED", label: "Complete — move report to CAPA" });
    steps.push({ to: "IN_PROGRESS", label: "Return for more work", needsComment: true, danger: true });
  }
  const allowedSteps = steps.filter((s) => checkInvestigationTransition(merged, s.to, actor, { recommendations: investigation.recommendations, comment: "x" }).ok
    || (s.to === "PENDING_REVIEW" && (manager || investigation.lead_investigator_id === userId)));

  async function runStep(s) {
    onError("");
    if (s.needsComment && !comment.trim()) { onError("Say what needs more work before returning it."); return; }
    if (editable) { const ok = await save(); if (!ok) return; }
    const check = checkInvestigationTransition(merged, s.to, actor, { recommendations: investigation.recommendations, comment });
    if (!check.ok) { onError(check.reason); return; }
    try {
      await moveInvestigation(investigation.id, investigation.status, s.to, s.needsComment ? { review_comment: comment } : {});
      setStep(null); setComment(""); onChanged();
    } catch (err) { onError(err.message || "Unable to change the status."); }
  }

  const readiness = investigation.status === "IN_PROGRESS" ? reviewReadinessIssues(merged, investigation.recommendations) : [];

  return (
    <div className="panel quality-detail ra-detail">
      <h2>{investigation.investigation_no} — {report.report_no} {report.title}</h2>
      <dl>
        <dt>Status</dt><dd>{INVESTIGATION_STATUS_LABELS[investigation.status]}{investigation.status === "IN_PROGRESS" && investigation.review_comment ? ` — returned: ${investigation.review_comment}` : ""}</dd>
        <dt>Report</dt><dd><Link to={`/reports/${investigation.report_id}`}>{report.report_no}</Link> · {report.report_type || "—"}{report.risk ? ` · initial risk ${report.risk}` : ""}</dd>
        <dt>Lead investigator</dt><dd>{personName(investigation.lead_investigator_id) || "Not assigned"}</dd>
        <dt>Due date</dt><dd><DueBadge investigation={investigation} /></dd>
        {investigation.completed_at && <><dt>Completed</dt><dd>{new Date(investigation.completed_at).toLocaleString()}{investigation.completed_by ? ` by ${personName(investigation.completed_by) || "a safety manager"}` : ""}</dd></>}
      </dl>

      {manager && investigation.status !== "COMPLETED" && (
        <div className="ra-inline-form">
          <PersonSelect label="Lead investigator" value={assign.lead_investigator_id} people={people} onChange={(v) => setAssign({ ...assign, lead_investigator_id: v })} filter={(p) => isInvestigatorRole(p.role)} />
          <label>Due date<input type="date" value={assign.due_date} onChange={(e) => setAssign({ ...assign, due_date: e.target.value })} /></label>
          {(assign.lead_investigator_id !== (investigation.lead_investigator_id || "") || assign.due_date !== (investigation.due_date || "")) && <button type="button" onClick={saveAssignment}>Save assignment</button>}
        </div>
      )}

      <form className="quality-form inv-form" onSubmit={save}>
        <label>Method<select disabled={!editable} value={form.method} onChange={(e) => set({ method: e.target.value })}><option value="">— select —</option>{Object.entries(METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="full">What happened (summary)<textarea disabled={!editable} rows="3" value={form.summary} onChange={(e) => set({ summary: e.target.value })} /></label>
        <label className="full">Immediate cause<textarea disabled={!editable} rows="3" value={form.immediate_cause} onChange={(e) => set({ immediate_cause: e.target.value })} /></label>
        <label className="full">Contributing factors<textarea disabled={!editable} rows="3" value={form.contributing_factors} onChange={(e) => set({ contributing_factors: e.target.value })} /></label>
        <fieldset className="full inv-factors" disabled={!editable}>
          <legend>Contributing factor categories</legend>
          {Object.entries(FACTOR_CATEGORIES).map(([k, l]) => (
            <label key={k} className="inv-factor"><input type="checkbox" checked={form.factor_categories.includes(k)} onChange={() => toggleFactor(k)} /> {l}</label>
          ))}
        </fieldset>
        <label className="full">Root cause<textarea disabled={!editable} rows="3" value={form.root_cause} onChange={(e) => set({ root_cause: e.target.value })} /></label>
        {isFlightOps && (
          <>
            <div className="full"><TemSummary tem={report.form_data?.tem} title="TEM as reported" /></div>
            {editable ? <TemEditor value={tem} onChange={(v) => { setTem(v); setSaved(false); }} problems={temProblems} /> : <div className="full"><TemSummary tem={investigation.tem_assessment} title="TEM confirmed by investigation" /></div>}
          </>
        )}
        {editable && <div className="form-actions full"><button disabled={saving}>{saving ? "Saving..." : "Save investigation"}</button>{saved && <span className="workflow-status">Saved</span>}</div>}
      </form>

      <h3>Recommendations</h3>
      <ul className="ra-mitigations">
        {investigation.recommendations.map((r) => (
          <RecommendationRow key={r.id} rec={r} investigation={investigation} manager={manager} editable={editable} people={people} personName={personName} onChanged={onChanged} onError={onError} />
        ))}
        {!investigation.recommendations.length && <li className="dashboard-empty">No recommendations yet.</li>}
      </ul>
      {recForm && (
        <form className="ra-inline-form" onSubmit={addRec}>
          <label className="full">Recommendation<textarea required rows="2" value={recForm.recommendation} onChange={(e) => setRecForm({ ...recForm, recommendation: e.target.value })} /></label>
          <PersonSelect label="Proposed owner" value={recForm.owner_id} people={people} onChange={(v) => setRecForm({ ...recForm, owner_id: v })} />
          <label>Due date<input type="date" value={recForm.due_date} onChange={(e) => setRecForm({ ...recForm, due_date: e.target.value })} /></label>
          <button>Add recommendation</button><button type="button" className="secondary" onClick={() => setRecForm(null)}>Cancel</button>
        </form>
      )}
      {editable && !recForm && <button type="button" className="secondary" onClick={() => setRecForm({ ...EMPTY_REC })}>+ Add recommendation</button>}
      {editable && !investigation.recommendations.length && (
        <label className="full inv-no-rec">No recommendation needed because…<input value={form.no_recommendation_reason} onChange={(e) => set({ no_recommendation_reason: e.target.value })} placeholder="Only if no recommendation is needed" /></label>
      )}

      {manager && investigation.status !== "COMPLETED" && (
        <p><Link className="button-link" to={`/risk-assessment?report=${investigation.report_id}`}>+ Start risk assessment from this report</Link></p>
      )}

      {readiness.length > 0 && <p className="moc-hint">Before review: {readiness.join(" ")}</p>}

      {allowedSteps.length > 0 && !step && (
        <div className="form-actions ra-steps">
          {allowedSteps.map((s) => <button key={s.to + s.label} type="button" className={s.danger ? "danger" : ""} onClick={() => (s.needsComment ? setStep(s) : runStep(s))}>{s.label}</button>)}
        </div>
      )}
      {step && (
        <form className="quality-form ra-step-form" onSubmit={(e) => { e.preventDefault(); runStep(step); }}>
          <label className="full">What needs more work<textarea rows="3" value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <div className="form-actions full"><button>{step.label}</button><button type="button" className="secondary" onClick={() => setStep(null)}>Cancel</button></div>
        </form>
      )}

      {history.length > 0 && (
        <ol className="quality-history">
          {history.map((h) => <li key={h.id}><small>{new Date(h.created_at).toLocaleString()}</small> {h.from_status ? `${INVESTIGATION_STATUS_LABELS[h.from_status] || h.from_status} → ` : ""}{INVESTIGATION_STATUS_LABELS[h.to_status] || h.to_status}{h.comment ? ` — ${h.comment}` : ""}</li>)}
        </ol>
      )}

      <RootCauseHazardPanel report={{ ...report, id: investigation.report_id }} form={form} />
    </div>
  );
}

function OpenCaseForm({ report, people, onDone, onError }) {
  const [lead, setLead] = useState("");
  const [due, setDue] = useState(defaultInvestigationDueDate());
  async function submit(e) {
    e.preventDefault(); onError("");
    try { const created = await openInvestigation({ report_id: report.id, lead_investigator_id: lead, due_date: due }); onDone(created.id); }
    catch (err) { onError(err.message || "Unable to open the investigation."); }
  }
  return (
    <form className="ra-inline-form" onSubmit={submit}>
      <PersonSelect label="Lead investigator" value={lead} people={people} onChange={setLead} required filter={(p) => isInvestigatorRole(p.role)} />
      <label>Due date<input type="date" required value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <button>Open investigation</button>
    </form>
  );
}

export default function Investigation() {
  const { profile, user } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const manager = isManager(role);
  const [searchParams, setSearchParams] = useSearchParams();
  const [cases, setCases] = useState([]);
  const [awaiting, setAwaiting] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [opening, setOpening] = useState(null);
  const [filter, setFilter] = useState({ search: "", status: "ACTIVE" });
  const selectedId = searchParams.get("open");
  const select = (id) => setSearchParams(id ? { open: id } : {});

  async function refresh() {
    setLoading(true); setError("");
    try {
      const [list, waiting] = await Promise.all([listInvestigations(), listReportsAwaitingInvestigation()]);
      setCases(list); setAwaiting(waiting);
    } catch (e) { setError(e.message || "Unable to load investigations."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); listPeople().then(setPeople).catch(() => setPeople([])); }, []);

  const personName = (id) => people.find((p) => p.id === id)?.full_name || (id === user?.id ? "You" : "");
  const metrics = useMemo(() => ({
    awaiting: awaiting.length,
    active: cases.filter((c) => c.status !== "COMPLETED").length,
    review: cases.filter((c) => c.status === "PENDING_REVIEW").length,
    overdue: cases.filter((c) => dueState(c) === "overdue").length,
    dueSoon: cases.filter((c) => ["due24", "due72"].includes(dueState(c))).length
  }), [cases, awaiting]);
  const mine = cases.filter((c) => c.lead_investigator_id === user?.id && ["OPEN", "IN_PROGRESS"].includes(c.status)).length;

  const visible = useMemo(() => cases.filter((c) => {
    const text = `${c.investigation_no} ${c.report?.report_no || ""} ${c.report?.title || ""} ${c.root_cause || ""}`.toLowerCase();
    if (!text.includes(filter.search.toLowerCase())) return false;
    if (filter.status === "ACTIVE") return c.status !== "COMPLETED";
    if (filter.status === "MINE") return c.lead_investigator_id === user?.id;
    if (filter.status === "OVERDUE") return dueState(c) === "overdue";
    return filter.status === "ALL" || c.status === filter.status;
  }), [cases, filter, user?.id]);

  const selected = cases.find((c) => c.id === selectedId) || null;

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">REPORTING</p>
          <h1>Investigation</h1>
          <p>Find out why it happened, agree what should change, and turn accepted recommendations into corrective actions.</p>
        </div>
      </div>

      <section className="quality-metrics">
        <article className={metrics.awaiting ? "warning" : ""}><span>Reports awaiting a case</span><strong>{metrics.awaiting}</strong></article>
        <article><span>Active investigations</span><strong>{metrics.active}</strong></article>
        <article><span>Pending review</span><strong>{metrics.review}</strong></article>
        <article className={metrics.overdue ? "warning" : "success"}><span>Overdue / due in 72 h</span><strong>{metrics.overdue} / {metrics.dueSoon}</strong></article>
      </section>
      {mine > 0 && <div className="ra-my-tasks">You lead {mine} open investigation{mine > 1 ? "s" : ""}. <button type="button" className="link-button" onClick={() => setFilter({ ...filter, status: "MINE" })}>Show mine</button></div>}
      {error && <div className="error-message">{error}</div>}

      {awaiting.length > 0 && (
        <section className="panel quality-register">
          <h2>Reports waiting for an investigation</h2>
          <ul className="ra-mitigations">
            {awaiting.map((r) => (
              <li key={r.id} className="ra-mitigation">
                <div><Link to={`/reports/${r.id}`}><strong>{r.report_no}</strong></Link> {r.title}<small>{r.report_type || ""}{r.risk ? ` · initial risk ${r.risk}` : ""}</small></div>
                {manager
                  ? (opening === r.id
                    ? <OpenCaseForm report={r} people={people} onError={setError} onDone={(id) => { setOpening(null); refresh(); select(id); }} />
                    : <div className="ra-mitigation-actions"><button type="button" onClick={() => setOpening(r.id)}>Open investigation</button></div>)
                  : <small>A safety manager will open the investigation.</small>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel quality-register">
        <div className="quality-filter">
          <input placeholder="Search case, report or root cause..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
            <option value="ACTIVE">All active</option>
            <option value="MINE">I am the lead</option>
            <option value="OVERDUE">Overdue</option>
            {Object.entries(INVESTIGATION_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Case</th><th>Report</th><th>Lead</th><th>Due</th><th>Recommendations</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((c) => {
                const decided = c.recommendations.filter((r) => r.status !== "PROPOSED").length;
                return (
                  <tr key={c.id} className={c.id === selectedId ? "selected" : ""} style={{ cursor: "pointer" }} onClick={() => select(c.id === selectedId ? null : c.id)}>
                    <td><strong>{c.investigation_no}</strong><small>{c.method ? METHODS[c.method] : ""}</small></td>
                    <td><span>{c.report?.report_no}</span><small>{c.report?.title}</small></td>
                    <td>{personName(c.lead_investigator_id) || "—"}</td>
                    <td><DueBadge investigation={c} /></td>
                    <td>{c.recommendations.length ? `${decided}/${c.recommendations.length} decided` : "—"}</td>
                    <td><span className="workflow-status">{INVESTIGATION_STATUS_LABELS[c.status]}</span></td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan="6" className="dashboard-empty">{loading ? "Loading..." : "No matching investigations."}</td></tr>}
            </tbody>
          </table>
        </div>
        {selected && <CaseDetail investigation={selected} role={role} userId={user?.id} people={people} onChanged={refresh} onError={setError} />}
      </section>
    </>
  );
}
