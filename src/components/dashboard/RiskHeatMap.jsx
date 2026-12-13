function tone(likelihood, severity) {
  const score = likelihood * severity;
  if (score >= 15) return "critical";
  if (score >= 8) return "monitor";
  return "acceptable";
}

export default function RiskHeatMap({ cells = [] }) {
  return (
    <div className="risk-matrix-wrap">
      <div className="risk-matrix">
        {cells.map((cell) => (
          <div
            className={`risk-cell ${tone(cell.likelihood, cell.severity)}`}
            key={`${cell.likelihood}-${cell.severity}`}
            title={`Likelihood ${cell.likelihood}, Severity ${cell.severity}`}
          >
            <span>{cell.likelihood * cell.severity}</span>
            {cell.count > 0 && <b>{cell.count}</b>}
          </div>
        ))}
      </div>
      <div className="risk-axis">Severity 1 → 5</div>
      <div className="risk-legend">
        <span><i className="acceptable"></i>Acceptable</span>
        <span><i className="monitor"></i>Monitor</span>
        <span><i className="critical"></i>Critical</span>
      </div>
    </div>
  );
}
