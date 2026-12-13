export default function SafetyTrendChart({ data = [] }) {
  const max = Math.max(1, ...data.flatMap((item) => [item.submitted, item.closed]));
  return (
    <div className="trend-bars">
      {data.map((item) => (
        <div className="trend-month" key={item.key}>
          <div className="trend-column">
            <span
              className="submitted"
              style={{ height: `${Math.max(5, (item.submitted / max) * 100)}%` }}
              title={`${item.submitted} submitted`}
            ></span>
            <span
              className="closed"
              style={{ height: `${Math.max(5, (item.closed / max) * 100)}%` }}
              title={`${item.closed} closed`}
            ></span>
          </div>
          <strong>{item.label}</strong>
          <small>{item.submitted}/{item.closed}</small>
        </div>
      ))}
    </div>
  );
}
