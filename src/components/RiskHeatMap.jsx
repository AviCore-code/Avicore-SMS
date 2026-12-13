export default function RiskHeatMap() {
  const levels = [
    ["L","L","L","M","M"],
    ["L","L","M","M","H"],
    ["L","M","M","H","H"],
    ["M","M","H","H","H"],
    ["M","H","H","H","H"]
  ];
  return <div className="heatmap-wrap"><div className="heatmap-label">Severity →</div><div className="risk-heatmap">{levels.flatMap((row,r)=>row.map((level,c)=><span key={`${r}-${c}`} className={`heat ${level.toLowerCase()}`}>{(r+1)*(c+1)}</span>))}</div><div className="heatmap-caption">Likelihood increases from bottom to top</div></div>;
}
