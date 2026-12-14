import { Fragment, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listAssessmentsForHazard } from "../services/riskAssessmentService.js";
import { listBowtiesForHazard } from "../services/bowtieService.js";
import HazardControlsPanel from "../components/HazardControlsPanel.jsx";
import { REGISTER_GROUPS, controlCoverage, defaultGroup, groupSummary, groupsForRegister, isRegisterEditor } from "../domain/riskRegister.js";
import { listControls, listOwners } from "../services/hazardControlService.js";

// Where this hazard is analysed elsewhere: formal risk assessments and bow ties.
function HazardLinksPanel({ hazardId }) {
  const [links, setLinks] = useState({ assessments: [], bowties: [] });
  useEffect(() => {
    Promise.all([listAssessmentsForHazard(hazardId).catch(() => []), listBowtiesForHazard(hazardId).catch(() => [])])
      .then(([assessments, bowties]) => setLinks({ assessments, bowties }));
  }, [hazardId]);
  if (!links.assessments.length && !links.bowties.length) return null;
  return (
    <div className="hazard-cross-links">
      {links.assessments.map((a) => <Link key={a.id} className="qrh-hazard-chip" to={`/risk-assessment?open=${a.id}`}>{a.assessment_no} rev {a.revision}</Link>)}
      {links.bowties.map((b) => <Link key={b.id} className="qrh-hazard-chip" to={`/bowtie?open=${b.id}`}>{b.bowtie_no} {b.title}</Link>)}
    </div>
  );
}
import {
  listHazards, createHazard, updateHazard, setHazardStatus, deleteHazard,
  saveHazardRiskAssessment, acceptHazardRisk
} from "../services/hazardLogService.js";
import {
  HAZARD_REGISTERS, HAZARD_REGISTER_LABELS, HSE_HAZARD_CATEGORIES, hseCategoryName,
  isHazardReviewOverdue, SEVERITY_SCALE, LIKELIHOOD_SCALE,
  assessCurrentHazardRisk, assessRevisedHazardRisk, requiresRiskAcceptance, canCloseHazard,
  TOLERABILITY_LABELS
} from "../domain/hazardLog.js";
import { useAuth } from "../auth/AuthProvider.jsx";

const EMPTY_HAZARD_FORM = {
  register: "AVIATION",
  register_group: "FLIGHT_OPS",
  top_event: "",
  owner_id: "",
  hazard_no: "",
  hazard_description: "",
  type_of_operation: "",
  activity_area: "",
  hse_category_no: "",
  sources_of_harm: "",
  applicable_in_operation: true,
  date_register: "",
  target_review_date: "",
  date_review_completed: "",
  remark: "",
  is_confidential: false
};

const EMPTY_ASSESSMENT_FORM = {
  consequence_description: "",
  existing_mitigation: "",
  current_likelihood: "3",
  current_severity: "3",
  further_mitigation: "",
  revised_likelihood: "",
  revised_severity: "",
  action_by: "",
  action_due_date: ""
};

function TolerabilityBadge({ tolerability }) {
  if (!tolerability) return <span className="workflow-status">Not assessed</span>;
  return <span className={`risk-badge risk-${tolerability.toLowerCase()}`}>{TOLERABILITY_LABELS[tolerability]}</span>;
}

function RiskAssessmentPanel({ hazard, onSaved, onError, canManage }) {
  const existing = hazard.hazard_risk_assessment;
  const [editing, setEditing] = useState(!existing);
  const [form, setForm] = useState(existing ? {
    consequence_description: existing.consequence_description || "",
    existing_mitigation: existing.existing_mitigation || "",
    current_likelihood: String(existing.current_likelihood),
    current_severity: String(existing.current_severity),
    further_mitigation: existing.further_mitigation || "",
    revised_likelihood: existing.revised_likelihood != null ? String(existing.revised_likelihood) : "",
    revised_severity: existing.revised_severity != null ? String(existing.revised_severity) : "",
    action_by: existing.action_by || "",
    action_due_date: existing.action_due_date || ""
  } : EMPTY_ASSESSMENT_FORM);
  const [acceptNote, setAcceptNote] = useState("");

  const current = assessCurrentHazardRisk(form.current_likelihood, form.current_severity);
  const revised = assessRevisedHazardRisk(form.revised_likelihood, form.revised_severity);

  async function save(e) {
    e.preventDefault();
    try {
      await saveHazardRiskAssessment(hazard.id, form);
      setEditing(false);
      onSaved();
    } catch (err) {
      onError(err.message || "Unable to save risk assessment.");
    }
  }

  async function accept() {
    try {
      await acceptHazardRisk(hazard.id, acceptNote);
      onSaved();
    } catch (err) {
      onError(err.message || "Unable to record risk acceptance.");
    }
  }

  if (!editing && existing) {
    const needsAcceptance = requiresRiskAcceptance(existing);
    return (
      <div className="hazard-assessment-view">
        <div className="hazard-assessment-grid">
          <div><small>Associated Risk</small><p>{existing.consequence_description}</p></div>
          <div><small>Existing Mitigation</small><p>{existing.existing_mitigation || "—"}</p></div>
          <div><small>Current Level of Risk</small><TolerabilityBadge tolerability={existing.current_tolerability} /></div>
          <div><small>Further Mitigation</small><p>{existing.further_mitigation || "—"}</p></div>
          <div><small>Revised Level of Risk</small><TolerabilityBadge tolerability={existing.revised_tolerability} /></div>
          <div><small>Action By and When</small><p>{existing.action_by || "—"} {existing.action_due_date ? `· ${existing.action_due_date}` : ""}</p></div>
        </div>
        {needsAcceptance && !existing.accepted_by && canManage && (
          <div className="hazard-accept-row">
            <input placeholder="Risk acceptance note (optional)" value={acceptNote} onChange={(e) => setAcceptNote(e.target.value)} />
            <button type="button" onClick={accept}>Accept Risk</button>
          </div>
        )}
        {existing.accepted_by && <p className="hazard-accepted-note">Risk accepted{existing.acceptance_note ? `: ${existing.acceptance_note}` : "."}</p>}
        {canManage && <button type="button" className="link-button" onClick={() => setEditing(true)}>Edit assessment</button>}
      </div>
    );
  }

  if (!canManage) return <p className="dashboard-empty">No risk assessment recorded for this hazard yet.</p>;

  return (
    <form className="hazard-assessment-form" onSubmit={save}>
      <label className="full">Associated Risk (consequence)
        <textarea required rows="2" value={form.consequence_description} onChange={(e) => setForm({ ...form, consequence_description: e.target.value })} />
      </label>
      <label className="full">Existing Mitigation Measures in Place
        <textarea rows="2" value={form.existing_mitigation} onChange={(e) => setForm({ ...form, existing_mitigation: e.target.value })} />
      </label>
      <fieldset className="full hazard-risk-block">
        <legend>Current Level of Risk</legend>
        <label>Likelihood
          <select value={form.current_likelihood} onChange={(e) => setForm({ ...form, current_likelihood: e.target.value })}>
            {LIKELIHOOD_SCALE.map((l) => <option key={l.value} value={l.value}>{l.value} — {l.label}</option>)}
          </select>
        </label>
        <label>Severity
          <select value={form.current_severity} onChange={(e) => setForm({ ...form, current_severity: e.target.value })}>
            {SEVERITY_SCALE.map((s) => <option key={s.value} value={s.value}>{s.value} — {s.label}</option>)}
          </select>
        </label>
        <div className="hazard-risk-result"><TolerabilityBadge tolerability={current.tolerability} /></div>
      </fieldset>
      <label className="full">Further Mitigation Measures
        <textarea rows="2" value={form.further_mitigation} onChange={(e) => setForm({ ...form, further_mitigation: e.target.value })} />
      </label>
      <fieldset className="full hazard-risk-block">
        <legend>Revised Level of Risk (once further mitigation is in place)</legend>
        <label>Likelihood
          <select value={form.revised_likelihood} onChange={(e) => setForm({ ...form, revised_likelihood: e.target.value })}>
            <option value="">Not yet assessed</option>
            {LIKELIHOOD_SCALE.map((l) => <option key={l.value} value={l.value}>{l.value} — {l.label}</option>)}
          </select>
        </label>
        <label>Severity
          <select value={form.revised_severity} onChange={(e) => setForm({ ...form, revised_severity: e.target.value })}>
            <option value="">Not yet assessed</option>
            {SEVERITY_SCALE.map((s) => <option key={s.value} value={s.value}>{s.value} — {s.label}</option>)}
          </select>
        </label>
        <div className="hazard-risk-result"><TolerabilityBadge tolerability={revised?.tolerability} /></div>
      </fieldset>
      <label>Action By<input value={form.action_by} onChange={(e) => setForm({ ...form, action_by: e.target.value })} /></label>
      <label>Action When (due date)<input type="date" value={form.action_due_date} onChange={(e) => setForm({ ...form, action_due_date: e.target.value })} /></label>
      <div className="form-actions full">
        <button type="submit">Save Risk Assessment</button>
        {existing && <button type="button" className="secondary" onClick={() => setEditing(false)}>Cancel</button>}
      </div>
    </form>
  );
}

export default function HazardLog() {
  const { profile } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const canDelete = role === "admin" || role === "safety_manager";
  const canManage = isRegisterEditor(role);
  const userId = profile?.id;

  const [register, setRegister] = useState("AVIATION");
  const [hazards, setHazards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY_HAZARD_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [filters, setFilters] = useState({ search: "", status: "ALL" });
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [group, setGroup] = useState("ALL");
  const [controls, setControls] = useState([]);
  const [owners, setOwners] = useState([]);

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [rows, ctrl] = await Promise.all([listHazards(register), listControls().catch(() => [])]);
      setHazards(rows);
      setControls(ctrl);
    } catch (e) {
      setError(e.message || "Unable to load the hazard and threat log.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { refresh(); setGroup("ALL"); }, [register]);
  useEffect(() => { if (canManage) listOwners().then(setOwners); }, [canManage]);

  const controlsByHazard = useMemo(() => controls.reduce((acc, c) => ((acc[c.hazard_id] ||= []).push(c), acc), {}), [controls]);
  const summary = useMemo(() => groupSummary(hazards, controlsByHazard), [hazards, controlsByHazard]);
  const ownerName = (id) => id === userId ? "You" : (owners.find((o) => o.id === id)?.full_name || (id ? "Assigned" : "—"));

  const visible = useMemo(() => hazards.filter((h) => {
    const text = `${h.hazard_no} ${h.hazard_description} ${h.sources_of_harm || ""}`.toLowerCase();
    return text.includes(filters.search.toLowerCase())
      && (filters.status === "ALL" || h.status === filters.status)
      && (group === "ALL" || h.register_group === group);
  }), [hazards, filters, group]);

  const metrics = {
    total: hazards.length,
    open: hazards.filter((h) => h.status === "OPEN").length,
    reviewOverdue: hazards.filter((h) => isHazardReviewOverdue(h)).length,
    pendingAcceptance: hazards.filter((h) => h.hazard_risk_assessment && requiresRiskAcceptance(h.hazard_risk_assessment) && !h.hazard_risk_assessment.accepted_by).length
  };

  function openCreate() {
    setForm({ ...EMPTY_HAZARD_FORM, register, register_group: group !== "ALL" ? group : defaultGroup(register) });
    setEditingId(null);
    setShowForm(true);
  }

  function openEdit(hazard) {
    setForm({
      register: hazard.register,
      register_group: hazard.register_group || defaultGroup(hazard.register),
      top_event: hazard.top_event || "",
      owner_id: hazard.owner_id || "",
      hazard_no: hazard.hazard_no,
      hazard_description: hazard.hazard_description,
      type_of_operation: hazard.type_of_operation || "",
      activity_area: hazard.activity_area || "",
      hse_category_no: hazard.hse_category_no != null ? String(hazard.hse_category_no) : "",
      sources_of_harm: hazard.sources_of_harm || "",
      applicable_in_operation: Boolean(hazard.applicable_in_operation),
      date_register: hazard.date_register || "",
      target_review_date: hazard.target_review_date || "",
      date_review_completed: hazard.date_review_completed || "",
      remark: hazard.remark || "",
      is_confidential: Boolean(hazard.is_confidential)
    });
    setEditingId(hazard.id);
    setShowForm(true);
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      if (editingId) await updateHazard(editingId, form);
      else await createHazard(form);
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_HAZARD_FORM);
      refresh();
    } catch (err) {
      setError(err.message || "Unable to save the hazard record.");
    }
  }

  async function toggleStatus(hazard) {
    setError("");
    const toStatus = hazard.status === "OPEN" ? "CLOSED" : "OPEN";
    if (toStatus === "CLOSED" && !canCloseHazard(hazard, hazard.hazard_risk_assessment)) {
      const t = hazard.hazard_risk_assessment?.revised_tolerability || hazard.hazard_risk_assessment?.current_tolerability;
      setError(`${hazard.hazard_no} needs documented risk acceptance before it can be closed (attached risk assessment is ${TOLERABILITY_LABELS[t]}).`);
      return;
    }
    try {
      await setHazardStatus(hazard.id, toStatus);
      refresh();
    } catch (err) {
      setError(err.message || "Unable to update hazard status.");
    }
  }

  async function remove(id) {
    setError("");
    try {
      await deleteHazard(id);
      setConfirmDeleteId(null);
      refresh();
    } catch (err) {
      setError(err.message || "Unable to delete the hazard record.");
    }
  }

  return <>
    <div className="page-heading">
      <div>
        <p className="executive-eyebrow">SAFETY RISK MANAGEMENT</p>
        <h1>Risk Register</h1>
        <p>Aviation and HSE hazard registers by group, with each hazard's undesirable event, owner, avoidance and recovery controls, and risk before and after mitigation. Aligned with ICAO Annex 19 / Doc 9859, CAAT SMS Manual and ISO 17776 / ISO 45001.</p>
      </div>
      {canManage && <button onClick={openCreate}>+ New Hazard</button>}
    </div>

    <div className="quality-tabs" role="tablist">
      {HAZARD_REGISTERS.map((r) => (
        <button key={r} type="button" className={register === r ? "active" : ""} onClick={() => { setRegister(r); setShowForm(false); }}>
          {HAZARD_REGISTER_LABELS[r]}
        </button>
      ))}
    </div>

    <div className="register-groups">
      <button type="button" className={group === "ALL" ? "active" : ""} onClick={() => setGroup("ALL")}>All groups</button>
      {groupsForRegister(register).map((g) => (
        <button key={g.key} type="button" className={group === g.key ? "active" : ""} onClick={() => setGroup(g.key)}>
          <strong>{g.label}</strong>
          <small>{summary[g.key].open} open{summary[g.key].highRisk ? ` · ${summary[g.key].highRisk} high risk` : ""}{summary[g.key].gaps ? ` · ${summary[g.key].gaps} control gaps` : ""}</small>
        </button>
      ))}
    </div>

    <section className="quality-metrics">
      <article><span>Total Hazards</span><strong>{metrics.total}</strong></article>
      <article><span>Open</span><strong>{metrics.open}</strong></article>
      <article className="warning"><span>Review Overdue</span><strong>{metrics.reviewOverdue}</strong></article>
      <article className="warning"><span>Pending Risk Acceptance</span><strong>{metrics.pendingAcceptance}</strong></article>
    </section>

    {error && <div className="error-message">{error}</div>}

    {showForm && canManage && (
      <form className="panel hazard-form" onSubmit={submit}>
        <h2>{editingId ? "Edit Hazard" : "New Hazard"} — {HAZARD_REGISTER_LABELS[form.register]}</h2>

        <label>Hazard No.
          <input required placeholder={form.register === "AVIATION" ? "HA-##" : "HH-#.##"} value={form.hazard_no} onChange={(e) => setForm({ ...form, hazard_no: e.target.value })} />
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={form.applicable_in_operation} onChange={(e) => setForm({ ...form, applicable_in_operation: e.target.checked })} />
          Applicable in Operation
        </label>

        <label>Register group
          <select value={form.register_group} onChange={(e) => setForm({ ...form, register_group: e.target.value })}>
            {groupsForRegister(form.register).map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
        </label>
        <label>Hazard owner
          <select value={form.owner_id} onChange={(e) => setForm({ ...form, owner_id: e.target.value })}>
            <option value="">No owner</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.full_name}{o.department ? ` · ${o.department}` : ""}</option>)}
          </select>
        </label>

        <label className="full">Hazard Description
          <textarea required rows="2" value={form.hazard_description} onChange={(e) => setForm({ ...form, hazard_description: e.target.value })} />
        </label>

        {form.register === "AVIATION" ? <>
          <label>Type of Operation<input value={form.type_of_operation} onChange={(e) => setForm({ ...form, type_of_operation: e.target.value })} placeholder="Air Operation, Maintenance Organization" /></label>
          <label>Activity Area<input value={form.activity_area} onChange={(e) => setForm({ ...form, activity_area: e.target.value })} placeholder="FLT,ENG" /></label>
        </> : (
          <label>ISO 17776 Category
            <select value={form.hse_category_no} onChange={(e) => setForm({ ...form, hse_category_no: e.target.value })}>
              <option value="">Select category...</option>
              {HSE_HAZARD_CATEGORIES.map((c) => <option key={c.no} value={c.no}>{c.no}. {c.name}</option>)}
            </select>
          </label>
        )}

        <label className="full">Undesirable event (what happens if control is lost)
          <input value={form.top_event} onChange={(e) => setForm({ ...form, top_event: e.target.value })} placeholder="e.g. Loss of control in flight, Fall from height" />
        </label>

        <label className="full">Sources of Harm
          <textarea rows="2" value={form.sources_of_harm} onChange={(e) => setForm({ ...form, sources_of_harm: e.target.value })} />
        </label>

        <label>Date Register<input type="date" value={form.date_register} onChange={(e) => setForm({ ...form, date_register: e.target.value })} /></label>
        <label>Target Date Review<input type="date" value={form.target_review_date} onChange={(e) => setForm({ ...form, target_review_date: e.target.value })} /></label>
        <label>Date Review Completed<input type="date" value={form.date_review_completed} onChange={(e) => setForm({ ...form, date_review_completed: e.target.value })} /></label>
        <label className="checkbox-row">
          <input type="checkbox" checked={form.is_confidential} onChange={(e) => setForm({ ...form, is_confidential: e.target.checked })} />
          Restrict to safety office
        </label>

        <label className="full">Remark
          <textarea rows="2" value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
        </label>

        <div className="form-actions full">
          <button type="submit">{editingId ? "Save Changes" : "Save Hazard"}</button>
          <button type="button" className="secondary" onClick={() => { setShowForm(false); setEditingId(null); }}>Cancel</button>
        </div>
      </form>
    )}

    <section className="panel hazard-register">
      <div className="quality-filter">
        <input placeholder="Search hazard no., description or source of harm..." value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} />
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="ALL">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Hazard No.</th>
              {register === "AVIATION" ? <th>Type / Area</th> : <th>ISO 17776 Category</th>}
              <th>Hazard Description</th>
              <th>Group / Owner</th><th>Controls</th><th>Target Review</th><th>Risk Assessment</th><th>Status</th><th></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((h) => {
              const overdue = isHazardReviewOverdue(h);
              const assessment = h.hazard_risk_assessment;
              const tolerability = assessment?.revised_tolerability || assessment?.current_tolerability;
              return (
                <Fragment key={h.id}>
                  <tr>
                    <td><strong>{h.hazard_no}</strong></td>
                    <td>{register === "AVIATION"
                      ? <small>{h.activity_area || "—"}</small>
                      : <small>{h.hse_category_no ? `${h.hse_category_no}. ${hseCategoryName(h.hse_category_no)}` : "—"}</small>}
                    </td>
                    <td><span>{h.hazard_description}</span>{h.sources_of_harm && <small>{h.sources_of_harm}</small>}</td>
                    <td>{REGISTER_GROUPS[h.register_group]?.label || "—"}<small>{ownerName(h.owner_id)}{h.applicable_in_operation ? "" : " · not applicable"}</small></td>
                    <td>{(() => { const cov = controlCoverage(controlsByHazard[h.id]); return <><small>{cov.PREVENTIVE.total} avoidance · {cov.RECOVERY.total} recovery</small>{cov.gaps.length ? <small className="hazard-flag">{cov.gaps.length === 2 ? "No effective controls" : cov.gaps[0] === "PREVENTIVE" ? "No effective avoidance" : "No effective recovery"}</small> : null}</>; })()}</td>
                    <td className={overdue ? "hazard-flag" : ""}>{h.target_review_date || "—"}{overdue && <small> overdue</small>}</td>
                    <td>
                      <TolerabilityBadge tolerability={tolerability} />
                      <button type="button" className="link-button" onClick={() => setExpandedId(expandedId === h.id ? null : h.id)}>
                        {assessment ? "View" : (canManage ? "Assess" : "None")}
                      </button>
                    </td>
                    <td><span className="workflow-status">{h.status}</span></td>
                    <td className="hazard-actions">
                      {canManage && <button type="button" onClick={() => openEdit(h)}>Edit</button>}
                      {canManage && <button type="button" className="module-advance" onClick={() => toggleStatus(h)}>{h.status === "OPEN" ? "Close" : "Reopen"}</button>}
                      {canDelete && (
                        confirmDeleteId === h.id
                          ? <span className="hazard-delete-confirm">
                              <button type="button" className="danger" onClick={() => remove(h.id)}>Confirm</button>
                              <button type="button" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                            </span>
                          : <button type="button" className="danger" onClick={() => setConfirmDeleteId(h.id)}>Delete</button>
                      )}
                    </td>
                  </tr>
                  {expandedId === h.id && (
                    <tr className="hazard-assessment-row">
                      <td colSpan="9">
                        <HazardControlsPanel hazard={h} controls={controlsByHazard[h.id] || []} owners={owners} editor={canManage} role={role} userId={userId} onChanged={refresh} onError={setError} />
                        <RiskAssessmentPanel hazard={h} canManage={canManage} onError={setError} onSaved={refresh} />
                        <HazardLinksPanel hazardId={h.id} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!visible.length && (
              <tr><td colSpan="9" className="dashboard-empty">{loading ? "Loading..." : "No matching hazard records."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  </>;
}
