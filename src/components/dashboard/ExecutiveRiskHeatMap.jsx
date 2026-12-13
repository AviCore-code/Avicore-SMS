function riskClass(likelihood, severity) {
  const score = likelihood * severity;
  if (score >= 15) return "critical";
  if (score >= 8) return "moderate";
  return "acceptable";
}

export default function ExecutiveRiskHeatMap({ cells = [] }) {
  const cellMap = new Map(
    cells.map((cell) => [`${cell.likelihood}-${cell.severity}`, cell.count])
  );

  return (
    <div className="executive-heatmap-wrap">
      <div className="heatmap-y-title">Likelihood</div>
      <div className="executive-heatmap">
        {[5,4,3,2,1].flatMap((likelihood) =>
          [1,2,3,4,5].map((severity) => {
            const count = cellMap.get(`${likelihood}-${severity}`) || 0;
            return (
              <div
                key={`${likelihood}-${severity}`}
                className={`executive-heat-cell ${riskClass(likelihood, severity)}`}
                title={`Likelihood ${likelihood}, Severity ${severity}: ${count} report(s)`}
              >
                <span>{likelihood * severity}</span>
                {count > 0 && <b>{count}</b>}
              </div>
            );
          })
        )}
      </div>
      <div className="heatmap-axis">
        <span>1</span><span>2</span><span>3</span><span>4</span><span>5</span>
      </div>
      <div className="heatmap-x-title">Severity</div>
      <div className="heatmap-key">
        <span><i className="acceptable"></i>Acceptable</span>
        <span><i className="moderate"></i>Monitor</span>
        <span><i className="critical"></i>Critical</span>
      </div>
    </div>
  );
}
