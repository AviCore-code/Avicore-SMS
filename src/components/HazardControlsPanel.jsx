import { useState } from "react";
import {
  CONTROL_EFFECTIVENESS, CONTROL_KINDS, canRateControl, controlCoverage, controlProblems, ratingProblems
} from "../domain/riskRegister.js";
import { addControl, deleteControl, rateControl } from "../services/hazardControlService.js";

const TONE = { EFFECTIVE: "workflow-status", PARTIAL: "workflow-status doc-warn", INEFFECTIVE: "hazard-flag", NOT_ASSESSED: "workflow-status" };

export default function HazardControlsPanel({ hazard, controls, owners, editor, role, userId, onChanged, onError }) {
  const [adding, setAdding] = useState(null);
  const [rating, setRating] = useState(null);
  const coverage = controlCoverage(controls);
  const ownerName = (id) => id === userId ? "You" : (owners.find((o) => o.id === id)?.full_name || (id ? "Assigned" : "No owner"));

  async function run(action, problems, done) {
    if (problems?.length) { onError(problems.join(" ")); return; }
    try { onError(""); await action(); done?.(); onChanged(); }
    catch (e) { onError(e?.message || "Unable to save the control."); }
  }

  return (
    <div className="hazard-controls">
      <div className="hazard-controls-head">
        <h3>Controls</h3>
        {hazard.top_event && <span>Undesirable event: <strong>{hazard.top_event}</strong></span>}
      </div>
      <div className="hazard-controls-grid">
        {Object.entries(CONTROL_KINDS).map(([kind, label]) => (
          <div key={kind}>
            <h4>{label} {coverage.gaps.includes(kind) && <span className="hazard-flag">no effective control</span>}</h4>
            <ul className="ra-mitigations">
              {controls.filter((c) => c.kind === kind).map((c) => (
                <li key={c.id}>
                  <strong>{c.description}</strong> · {ownerName(c.owner_id)} · <span className={TONE[c.effectiveness]}>{CONTROL_EFFECTIVENESS[c.effectiveness]}</span>
                  {c.effectiveness_note && <small className="pre-line"> — {c.effectiveness_note}</small>}
                  {" "}
                  {canRateControl(c, role, userId) && rating?.id !== c.id && <button type="button" className="link-button" onClick={() => setRating({ id: c.id, effectiveness: c.effectiveness === "NOT_ASSESSED" ? "EFFECTIVE" : c.effectiveness, effectiveness_note: "" })}>Rate</button>}
                  {editor && <> <button type="button" className="link-button" onClick={() => run(() => deleteControl(c.id))}>Remove</button></>}
                  {rating?.id === c.id && (
                    <div className="processing-inline">
                      <select value={rating.effectiveness} onChange={(e) => setRating({ ...rating, effectiveness: e.target.value })}>
                        {["EFFECTIVE", "PARTIAL", "INEFFECTIVE"].map((k) => <option key={k} value={k}>{CONTROL_EFFECTIVENESS[k]}</option>)}
                      </select>
                      <input placeholder="Evidence (audit, drill, event, inspection...)" value={rating.effectiveness_note} onChange={(e) => setRating({ ...rating, effectiveness_note: e.target.value })} />
                      <button type="button" onClick={() => run(() => rateControl(c.id, rating), ratingProblems(rating), () => setRating(null))}>Save</button>
                      <button type="button" className="secondary" onClick={() => setRating(null)}>Cancel</button>
                    </div>
                  )}
                </li>
              ))}
              {!controls.some((c) => c.kind === kind) && <li className="dashboard-empty">None recorded.</li>}
            </ul>
            {editor && adding?.kind !== kind && <button type="button" className="secondary" onClick={() => setAdding({ kind, description: "", owner_id: "" })}>+ Add {kind === "PREVENTIVE" ? "avoidance" : "recovery"} control</button>}
            {adding?.kind === kind && (
              <div className="processing-inline">
                <input placeholder="Control" value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} />
                <select value={adding.owner_id} onChange={(e) => setAdding({ ...adding, owner_id: e.target.value })}>
                  <option value="">Owner (optional)</option>
                  {owners.map((o) => <option key={o.id} value={o.id}>{o.full_name}{o.department ? ` · ${o.department}` : ""}</option>)}
                </select>
                <button type="button" onClick={() => run(() => addControl(hazard.id, adding), controlProblems(adding), () => setAdding(null))}>Add</button>
                <button type="button" className="secondary" onClick={() => setAdding(null)}>Cancel</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
