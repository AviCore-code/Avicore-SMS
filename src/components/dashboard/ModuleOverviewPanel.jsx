import { Link } from "react-router-dom";

export default function ModuleOverviewPanel({ cards, myWorkCount }) {
  return (
    <section className="panel executive-panel module-overview-panel">
      <div className="panel-header">
        <div>
          <h2>SMS Modules at a Glance</h2>
          <p>Status of every module. Amber cards have something late, weak or high risk.</p>
        </div>
        <Link className="dashboard-count module-mywork-link" to="/notifications">My work: {myWorkCount ?? "…"}</Link>
      </div>
      <div className="module-overview-grid">
        {cards.map((c) => (
          <Link key={c.key} to={c.link} className={`module-card ${c.tone}`}>
            <strong>{c.title}</strong>
            <dl>
              {c.stats.map((s) => (
                <div key={s.label} className={s.alert && s.value > 0 ? "alert" : ""}>
                  <dt>{s.label}</dt><dd>{s.display ?? s.value}</dd>
                </div>
              ))}
            </dl>
          </Link>
        ))}
      </div>
    </section>
  );
}
