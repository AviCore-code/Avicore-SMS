export default function DashboardFilterBar({
  filters,
  departments = [],
  statuses = [],
  onChange,
  onReset,
}) {
  const update = (field) => (event) =>
    onChange({ ...filters, [field]: event.target.value });

  return (
    <section className="dashboard-filter-bar">
      <label className="dashboard-search">
        <span>Search</span>
        <input
          value={filters.search}
          onChange={update("search")}
          placeholder="Report no., title, aircraft, location..."
        />
      </label>

      <label>
        <span>Department</span>
        <select value={filters.department} onChange={update("department")}>
          <option value="ALL">All departments</option>
          {departments.map((item) => (
            <option key={item} value={item}>{item}</option>
          ))}
        </select>
      </label>

      <label>
        <span>Status</span>
        <select value={filters.status} onChange={update("status")}>
          <option value="ALL">All statuses</option>
          {statuses.map((item) => (
            <option key={item} value={item}>{item.replaceAll("_", " ")}</option>
          ))}
        </select>
      </label>

      <label>
        <span>Risk</span>
        <select value={filters.risk} onChange={update("risk")}>
          <option value="ALL">All risk levels</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
      </label>

      <button type="button" className="dashboard-reset" onClick={onReset}>
        Reset
      </button>
    </section>
  );
}
