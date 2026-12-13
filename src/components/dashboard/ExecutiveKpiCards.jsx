export default function ExecutiveKpiCards({ metrics }) {
  const cards = [
    ["Safety Score", `${metrics.safetyScore}%`, "Overall operational health", "green"],
    ["Total Reports", metrics.totalReports, `${metrics.openReports} open`, "blue"],
    ["High Risk", metrics.highRisk, `Average score ${metrics.averageRisk}`, "red"],
    ["Overdue CAPA", metrics.overdueCapa, `${metrics.openCapa} open actions`, "amber"],
    ["Closure Rate", `${metrics.closureRate}%`, `${metrics.closedReports} reports closed`, "cyan"],
    ["CAPA Completion", `${metrics.capaCompletion}%`, "Corrective action progress", "purple"],
  ];

  return (
    <section className="executive-kpi-grid">
      {cards.map(([label, value, note, tone]) => (
        <article className={`executive-kpi-card tone-${tone}`} key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
          <small>{note}</small>
        </article>
      ))}
    </section>
  );
}
