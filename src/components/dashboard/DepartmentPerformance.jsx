export default function DepartmentPerformance({ departments = [] }) {
  const max = Math.max(1, ...departments.map((item) => item.total));
  if (!departments.length) return <div className="executive-empty">No department data available.</div>;

  return (
    <div className="department-performance">
      {departments.map((department) => (
        <article key={department.name}>
          <div className="department-row">
            <strong>{department.name}</strong>
            <span>{department.total} reports</span>
          </div>
          <div className="department-bar">
            <span style={{ width: `${Math.max(5, department.total / max * 100)}%` }}></span>
          </div>
          <small>{department.open} open · {department.high} high risk</small>
        </article>
      ))}
    </div>
  );
}
