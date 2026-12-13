import { Link } from "react-router-dom";
import {
  COUNTERMEASURES, ERROR_OUTCOMES, MANAGEMENT_OUTCOMES, TEM_ITEM_KINDS,
  categoriesFor, emptyTemItem, hasTemContent, topEntries
} from "../domain/tem.js";

const KIND_TITLES = {
  threats: ["Threats", "Events or conditions outside the crew's influence that increased complexity."],
  errors: ["Crew errors", "Crew actions or inactions that deviated from intention or expectation."],
  uas: ["Undesired aircraft states", "Aircraft position, speed, attitude or configuration that reduced safety margins."]
};

/** Editable TEM record. `value` is { threats, errors, uas, countermeasures }. */
export function TemEditor({ value, onChange, problems = [] }) {
  const tem = value;

  function update(kind, index, patch) {
    onChange({ ...tem, [kind]: tem[kind].map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  }
  function add(kind) {
    onChange({ ...tem, [kind]: [...tem[kind], emptyTemItem(kind)] });
  }
  function remove(kind, index) {
    onChange({ ...tem, [kind]: tem[kind].filter((_, i) => i !== index) });
  }
  function toggleCountermeasure(code) {
    const set = new Set(tem.countermeasures);
    if (set.has(code)) set.delete(code); else set.add(code);
    onChange({ ...tem, countermeasures: [...set] });
  }

  return (
    <fieldset className="full tem-block">
      <legend>Threat &amp; Error Management (TEM) — optional. Record what threatened the flight, any crew errors, and whether an undesired aircraft state resulted.</legend>
      {TEM_ITEM_KINDS.map((kind) => {
        const categories = categoriesFor(kind);
        const [title, hint] = KIND_TITLES[kind];
        return (
          <div className="tem-kind" key={kind}>
            <div className="tem-kind-header">
              <div><strong>{title}</strong><small>{hint}</small></div>
              <button type="button" className="secondary" onClick={() => add(kind)}>+ Add</button>
            </div>
            {tem[kind].map((item, index) => (
              <div className="tem-row" key={index}>
                <label>Category
                  <select value={item.category} onChange={(e) => update(kind, index, { category: e.target.value, type: "" })}>
                    {Object.entries(categories).map(([key, c]) => <option key={key} value={key}>{c.label}</option>)}
                  </select>
                </label>
                <label>Type
                  <select value={item.type} onChange={(e) => update(kind, index, { type: e.target.value })}>
                    <option value="">Please select</option>
                    {(categories[item.category]?.types || []).map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label>Managed?
                  <select value={item.management} onChange={(e) => update(kind, index, { management: e.target.value })}>
                    {Object.entries(MANAGEMENT_OUTCOMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                {kind === "errors" && (
                  <label>Outcome
                    <select value={item.outcome} onChange={(e) => update(kind, index, { outcome: e.target.value })}>
                      {Object.entries(ERROR_OUTCOMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                  </label>
                )}
                <label className="tem-note">Note
                  <input value={item.note} onChange={(e) => update(kind, index, { note: e.target.value })} placeholder="Short detail (optional)" />
                </label>
                <button type="button" className="link-button" onClick={() => remove(kind, index)} aria-label={`Remove ${title} row`}>Remove</button>
              </div>
            ))}
          </div>
        );
      })}
      <div className="tem-kind">
        <div className="tem-kind-header"><div><strong>Countermeasures that worked</strong><small>Tick what helped the crew trap or manage the threat or error.</small></div></div>
        <div className="tem-countermeasures">
          {Object.entries(COUNTERMEASURES).map(([code, label]) => (
            <label key={code} className="tem-check">
              <input type="checkbox" checked={tem.countermeasures.includes(code)} onChange={() => toggleCountermeasure(code)} />{label}
            </label>
          ))}
        </div>
      </div>
      {problems.length > 0 && <ul className="error-message tem-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </fieldset>
  );
}

/** Read-only TEM record. */
export function TemSummary({ tem, title = "Threat & Error Management", badge }) {
  if (!hasTemContent(tem)) return null;
  return (
    <div className="tem-summary">
      <h3>{title}{badge && <span className="workflow-status">{badge}</span>}</h3>
      {TEM_ITEM_KINDS.map((kind) => {
        const items = tem[kind] || [];
        if (!items.length) return null;
        const categories = categoriesFor(kind);
        return (
          <div key={kind}>
            <strong>{KIND_TITLES[kind][0]}</strong>
            <ul>
              {items.map((item, i) => (
                <li key={i}>
                  <span className="tem-tag">{categories[item.category]?.label || item.category}</span> {item.type}
                  {" — "}<span className={`tem-mgmt tem-${String(item.management).toLowerCase()}`}>{MANAGEMENT_OUTCOMES[item.management]}</span>
                  {kind === "errors" && item.outcome && <> · {ERROR_OUTCOMES[item.outcome]}</>}
                  {item.note && <small>{item.note}</small>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {tem.countermeasures?.length > 0 && <p><strong>Countermeasures:</strong> {tem.countermeasures.map((c) => COUNTERMEASURES[c] || c).join(", ")}</p>}
    </div>
  );
}

/** Dashboard panel built from summarizeTem(). */
export function TemDashboardPanel({ stats }) {
  if (!stats) return null;
  const columns = [
    ["threats", "Top threats"],
    ["errors", "Top crew errors"],
    ["uas", "Top undesired aircraft states"]
  ];
  return (
    <section className="panel executive-panel tem-stats-panel">
      <div className="panel-header">
        <div>
          <h2>Threat &amp; Error Management</h2>
          <p>{stats.reportsWithTem} reports with TEM data · {stats.validatedReports} validated by investigation</p>
        </div>
        <Link to="/reports" className="dashboard-count">{stats.reportsWithTem}</Link>
      </div>
      {stats.reportsWithTem === 0 ? (
        <p className="dashboard-empty">No reports have TEM data yet. Reporters can add it in Flight Operations Reports (section 3).</p>
      ) : (
        <>
          <div className="tem-kpis">
            <article><span>Threats</span><strong>{stats.totals.threats}</strong><small>{stats.mismanaged.threats} mismanaged / not detected</small></article>
            <article><span>Crew errors</span><strong>{stats.totals.errors}</strong><small>{stats.mismanaged.errors} mismanaged / not detected</small></article>
            <article className="warning"><span>Undesired aircraft states</span><strong>{stats.totals.uas}</strong><small>{stats.errorToUas} reports where an error led to a UAS</small></article>
          </div>
          <div className="tem-top-grid">
            {columns.map(([kind, label]) => (
              <div key={kind}>
                <h3>{label}</h3>
                <ol>
                  {topEntries(stats.byType[kind]).map(([type, count]) => <li key={type}><span>{type}</span><strong>{count}</strong></li>)}
                  {!Object.keys(stats.byType[kind]).length && <li className="dashboard-empty">None recorded</li>}
                </ol>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
