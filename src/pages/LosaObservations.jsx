import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { TemEditor, TemSummary } from "../components/TemSection.jsx";
import {
  CRM_MARKERS, CRM_RATINGS, FLIGHT_PHASES, OPERATION_TYPES,
  canEditObservation, emptyObservation, isLosaAnalyst, observationProblems, summarizeLosa
} from "../domain/losa.js";
import { emptyTem, topEntries } from "../domain/tem.js";
import { deleteObservation, listObservations, saveObservation } from "../services/losaService.js";

const today = () => new Date().toISOString().slice(0, 10);

function toForm(obs) {
  return {
    observed_on: obs.observed_on || "",
    operation_type: obs.operation_type || "CREW_CHANGE",
    aircraft_type: obs.aircraft_type || "",
    route: obs.route || "",
    phases: obs.phases || [],
    tem: { ...emptyTem(), ...(obs.tem || {}) },
    crm_ratings: obs.crm_ratings || {},
    notes: obs.notes || ""
  };
}

export function ProgrammeSummary({ summary }) {
  if (!summary.flights) return <p className="dashboard-empty">No submitted observations yet. Figures appear once observers submit their first flights.</p>;
  return <>
    <section className="quality-metrics">
      <article><span>Flights observed</span><strong>{summary.flights}</strong></article>
      <article><span>Flights with threats</span><strong>{summary.flightsWithThreats}%</strong><small>{summary.threatsPerFlight} threats per flight</small></article>
      <article className={summary.mismanagedThreats ? "warning" : ""}><span>Threats mismanaged / not detected</span><strong>{summary.mismanagedThreats}%</strong></article>
      <article className={summary.flightsWithUas ? "warning" : ""}><span>Flights with an undesired aircraft state</span><strong>{summary.flightsWithUas}%</strong><small>{summary.errorToUas} where an error led to it</small></article>
    </section>
    <div className="losa-analysis">
      <div>
        <h3>Crew performance (average, 1–4)</h3>
        <ul className="losa-markers">
          {Object.entries(CRM_MARKERS).map(([code, label]) => {
            const m = summary.markers[code];
            return <li key={code} className={m.average != null && m.average < 2.5 ? "weak" : ""}>
              <span>{label}</span><strong>{m.average ?? "—"}</strong>{m.poor > 0 && <small>{m.poor} rated poor or marginal</small>}
            </li>;
          })}
        </ul>
      </div>
      <div>
        <h3>Most common threats</h3>
        <ol className="losa-top">
          {topEntries(summary.tem.byType.threats).map(([type, n]) => <li key={type}><span>{type}</span><strong>{n}</strong></li>)}
          {!Object.keys(summary.tem.byType.threats).length && <li className="dashboard-empty">None recorded</li>}
        </ol>
        <h3>Most common crew errors</h3>
        <ol className="losa-top">
          {topEntries(summary.tem.byType.errors).map(([type, n]) => <li key={type}><span>{type}</span><strong>{n}</strong></li>)}
          {!Object.keys(summary.tem.byType.errors).length && <li className="dashboard-empty">None recorded</li>}
        </ol>
      </div>
    </div>
  </>;
}

export default function LosaObservations() {
  const { profile } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const userId = profile?.id;
  const analyst = isLosaAnalyst(role);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null); // { id|null, form }
  const [problems, setProblems] = useState([]);
  const [viewId, setViewId] = useState(null);
  const [tab, setTab] = useState(analyst ? "programme" : "mine");

  async function refresh() {
    setLoading(true);
    try { setRows(await listObservations()); setError(""); }
    catch (e) { setError(e?.message || "Unable to load LOSA observations."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);

  const mine = useMemo(() => rows.filter((r) => r.observer_id === userId), [rows, userId]);
  const summary = useMemo(() => summarizeLosa(rows), [rows]);
  const listed = tab === "all" ? rows : mine;

  function startNew() {
    setEditing({ id: null, form: { ...emptyObservation(), observed_on: today() } });
    setProblems([]); setNotice(""); setViewId(null);
  }

  async function save(submit) {
    const found = observationProblems(editing.form, { submit, today: today() });
    setProblems(found);
    if (found.length) return;
    try {
      const saved = await saveObservation(editing.id, editing.form, { submit });
      setEditing(null);
      setNotice(submit ? `${saved.observation_no} submitted to the safety office.` : `${saved.observation_no} saved as a draft.`);
      refresh();
    } catch (e) { setProblems([e?.message || "Unable to save the observation."]); }
  }

  async function remove(id) {
    try { await deleteObservation(id); setEditing(null); refresh(); }
    catch (e) { setError(e?.message || "Unable to delete the draft."); }
  }

  const form = editing?.form;
  const setForm = (patch) => setEditing({ ...editing, form: { ...editing.form, ...patch } });
  const viewing = rows.find((r) => r.id === viewId);

  return <>
    <div className="page-heading">
      <div>
        <p className="executive-eyebrow">THREAT &amp; ERROR MANAGEMENT</p>
        <h1>LOSA Observations</h1>
        <p>Line Operations Safety Audit: record threats, crew errors, undesired aircraft states and crew performance seen on normal flights (ICAO Doc 9803). Observations are de-identified. Do not record crew names. Only you and the safety office can see yours.</p>
      </div>
      {!editing && <button onClick={startNew}>+ New observation</button>}
    </div>

    {error && <div className="error-message">{error}</div>}
    {notice && <div className="success-message">{notice}</div>}

    {editing && (
      <form className="panel quality-form" onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <h2 className="full">{editing.id ? "Edit observation" : "New observation"}</h2>
        <label>Date of flight<input type="date" max={today()} value={form.observed_on} onChange={(e) => setForm({ observed_on: e.target.value })} /></label>
        <label>Type of operation
          <select value={form.operation_type} onChange={(e) => setForm({ operation_type: e.target.value })}>
            {Object.entries(OPERATION_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Aircraft type<input value={form.aircraft_type} onChange={(e) => setForm({ aircraft_type: e.target.value })} placeholder="e.g. S-76D, AW139" /></label>
        <label>Route / sector<input value={form.route} onChange={(e) => setForm({ route: e.target.value })} placeholder="e.g. VTSH to offshore platform" /></label>

        <fieldset className="full losa-phases">
          <legend>Flight phases observed</legend>
          {Object.entries(FLIGHT_PHASES).map(([k, v]) => (
            <label key={k} className="checkbox-row">
              <input type="checkbox" checked={form.phases.includes(k)} onChange={(e) => setForm({ phases: e.target.checked ? [...form.phases, k] : form.phases.filter((p) => p !== k) })} />
              {v}
            </label>
          ))}
        </fieldset>

        <TemEditor value={form.tem} onChange={(tem) => setForm({ tem })} />

        <fieldset className="full losa-crm">
          <legend>Crew performance markers (rate every marker before submitting)</legend>
          {Object.entries(CRM_MARKERS).map(([code, label]) => (
            <div key={code} className="losa-crm-row">
              <span>{label}</span>
              <div role="radiogroup" aria-label={label}>
                {Object.entries(CRM_RATINGS).map(([value, name]) => (
                  <label key={value} className={Number(form.crm_ratings[code]) === Number(value) ? "active" : ""}>
                    <input type="radio" name={`crm-${code}`} checked={Number(form.crm_ratings[code]) === Number(value)} onChange={() => setForm({ crm_ratings: { ...form.crm_ratings, [code]: Number(value) } })} />
                    {value} {name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        <label className="full">Observer notes (no crew names)
          <textarea rows="3" value={form.notes} onChange={(e) => setForm({ notes: e.target.value })} />
        </label>

        {problems.length > 0 && <ul className="error-message full">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        <div className="form-actions full">
          <button type="submit" className="secondary">Save draft</button>
          <button type="button" onClick={() => save(true)}>Submit to safety office</button>
          <button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button>
          {editing.id && <button type="button" className="danger" onClick={() => remove(editing.id)}>Delete draft</button>}
        </div>
      </form>
    )}

    <div className="quality-tabs" role="tablist">
      {analyst && <button type="button" className={tab === "programme" ? "active" : ""} onClick={() => setTab("programme")}>Programme results</button>}
      {analyst && <button type="button" className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All observations ({rows.length})</button>}
      <button type="button" className={tab === "mine" ? "active" : ""} onClick={() => setTab("mine")}>My observations ({mine.length})</button>
    </div>

    {tab === "programme" && analyst ? (
      <section className="panel"><ProgrammeSummary summary={summary} /></section>
    ) : (
      <section className="panel quality-register">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Observation</th><th>Flight</th><th>Phases</th><th>TEM</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {listed.map((o) => (
                <tr key={o.id}>
                  <td><strong>{o.observation_no}</strong><small>{o.observed_on}</small></td>
                  <td>{OPERATION_TYPES[o.operation_type]}<small>{[o.aircraft_type, o.route].filter(Boolean).join(" · ") || "—"}</small></td>
                  <td><small>{(o.phases || []).map((p) => FLIGHT_PHASES[p]).join(", ") || "—"}</small></td>
                  <td><small>{(o.tem?.threats || []).length} threats · {(o.tem?.errors || []).length} errors · {(o.tem?.uas || []).length} UAS</small></td>
                  <td><span className="workflow-status">{o.status === "SUBMITTED" ? "Submitted" : "Draft"}</span></td>
                  <td>
                    {canEditObservation(o, userId)
                      ? <button type="button" onClick={() => { setEditing({ id: o.id, form: toForm(o) }); setProblems([]); setNotice(""); }}>Continue</button>
                      : <button type="button" className="link-button" onClick={() => setViewId(viewId === o.id ? null : o.id)}>{viewId === o.id ? "Hide" : "View"}</button>}
                  </td>
                </tr>
              ))}
              {!listed.length && <tr><td colSpan="6" className="dashboard-empty">{loading ? "Loading..." : "No observations yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        {viewing && (
          <div className="losa-view">
            <h3>{viewing.observation_no} · {viewing.observed_on}</h3>
            <TemSummary tem={viewing.tem} title="Threats, errors and undesired states" />
            <ul className="losa-markers">
              {Object.entries(CRM_MARKERS).map(([code, label]) => <li key={code}><span>{label}</span><strong>{viewing.crm_ratings?.[code] ? `${viewing.crm_ratings[code]} ${CRM_RATINGS[viewing.crm_ratings[code]]}` : "—"}</strong></li>)}
            </ul>
            {viewing.notes && <p className="pre-line">{viewing.notes}</p>}
          </div>
        )}
      </section>
    )}
  </>;
}
