import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getDashboardFilterOptions,
  loadExecutiveDashboard,
  riskBand,
  subscribeDashboardChanges,
} from "../services/dashboardService.js";
import ExecutiveKpiCards from "../components/dashboard/ExecutiveKpiCards.jsx";
import SafetyTrendChart from "../components/dashboard/SafetyTrendChart.jsx";
import RiskHeatMap from "../components/dashboard/RiskHeatMap.jsx";
import DashboardFilterBar from "../components/dashboard/DashboardFilterBar.jsx";
import NotificationCenter from "../components/dashboard/NotificationCenter.jsx";
import { TemDashboardPanel } from "../components/TemSection.jsx";
import ModuleOverviewPanel from "../components/dashboard/ModuleOverviewPanel.jsx";
import { summariseModules } from "../domain/moduleOverview.js";
import { collectMyWork } from "../domain/myWork.js";
import { loadModuleOverview } from "../services/moduleOverviewService.js";
import { loadMyWork } from "../services/myWorkService.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { APP_INFO } from "../config/appInfo.js";

const EMPTY = {
  generatedAt: null,
  trend: [],
  heatMap: [],
  departments: [],
  actionRequired: [],
  qrhStats: [],
  recentReports: [],
  upcomingCapa: [],
  metrics: {
    totalReports: 0,
    openReports: 0,
    closedReports: 0,
    highRisk: 0,
    overdueCapa: 0,
    openCapa: 0,
    closureRate: 0,
    capaCompletion: 0,
    averageRisk: 0,
    safetyScore: 100,
  },
};

const readable = (value) =>
  String(value || "—").replaceAll("_", " ").toUpperCase();

export default function Dashboard() {
  const [data, setData] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({
    search: "",
    department: "ALL",
    status: "ALL",
    risk: "ALL",
  });
  const [live, setLive] = useState(true);
  const [allReports, setAllReports] = useState([]);
  const { profile, user } = useAuth();
  const [moduleCards, setModuleCards] = useState(() => summariseModules({}));
  const [myWorkCount, setMyWorkCount] = useState(null);

  const refreshModules = useCallback(async () => {
    try {
      const [overview, work] = await Promise.all([loadModuleOverview(), loadMyWork()]);
      setModuleCards(summariseModules(overview.data));
      setMyWorkCount(collectMyWork(work.data, { ...profile, id: profile?.id || user?.id, email: profile?.email || user?.email }).length);
    } catch {
      // The report dashboard still works if a module cannot be read.
    }
  }, [profile, user]);

  useEffect(() => { refreshModules(); }, [refreshModules]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await loadExecutiveDashboard(filters);
      setData(result);
      if (!filters.search && filters.department === "ALL" && filters.status === "ALL" && filters.risk === "ALL") {
        setAllReports(result.reports);
      }
    } catch (err) {
      setError(err.message || "Unable to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!live) return undefined;
    return subscribeDashboardChanges(() => {
      refresh();
    });
  }, [live, refresh]);

  const filterOptions = getDashboardFilterOptions(
    allReports.length ? allReports : data.reports
  );

  const resetFilters = () =>
    setFilters({
      search: "",
      department: "ALL",
      status: "ALL",
      risk: "ALL",
    });

  return (
    <>
      <div className="page-heading executive-heading">
        <div>
          <p className="executive-eyebrow">AVICORE SMS · LIVE OPERATIONAL VIEW</p>
          <h1>Executive Safety Dashboard</h1>
          <p>Safety performance, risk exposure and corrective actions from Supabase.</p>
        </div>
        <div className="executive-actions">
          <button
            className={live ? "live-toggle active" : "live-toggle"}
            onClick={() => setLive((current) => !current)}
            type="button"
          >
            <span></span>{live ? "Live" : "Paused"}
          </button>
          <button onClick={() => { refresh(); refreshModules(); }} disabled={loading}>
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <span className="dashboard-version-badge">
            v{APP_INFO.version} · {APP_INFO.environment}
          </span>
          <Link className="primary-link" to="/report/new">+ New Report</Link>
        </div>
      </div>

      <section className="user-command-bar" aria-label="User dashboard shortcuts">
        <div>
          <span className="command-kicker">USER DASHBOARD</span>
          <strong>What needs your attention today?</strong>
          <small>{data.actionRequired.length} actionable items · {data.metrics.overdueCapa} overdue CAPA</small>
        </div>
        <nav aria-label="Quick actions">
          <Link className="command-primary" to="/report/new">＋ Start New Report</Link>
          <Link to="/reports">Process Reports</Link>
          <Link to="/hazard-log">Hazard &amp; Threat Log</Link>
        </nav>
      </section>

      {error && <div className="error-message">{error}</div>}

      <DashboardFilterBar
        filters={filters}
        departments={filterOptions.departments}
        statuses={filterOptions.statuses}
        onChange={setFilters}
        onReset={resetFilters}
      />

      <ExecutiveKpiCards metrics={data.metrics} />

      <ModuleOverviewPanel cards={moduleCards} myWorkCount={myWorkCount} />

      <section className="panel actionable-reports-panel">
        <div className="panel-header">
          <div>
            <h2>Actionable Reports</h2>
            <p>Reports and corrective actions currently assigned for attention</p>
          </div>
          <span className="dashboard-count">{data.actionRequired.length}</span>
        </div>
        <div className="table-wrap">
          <table className="executive-table actionable-table">
            <thead><tr><th>Priority</th><th>Item</th><th>Details</th><th>Due / Status</th><th></th></tr></thead>
            <tbody>
              {data.actionRequired.length ? data.actionRequired.slice(0, 10).map((item) => (
                <tr key={item.id}>
                  <td><span className={`action-priority ${item.priority}`}>{readable(item.priority)}</span></td>
                  <td><strong>{item.type}</strong></td>
                  <td><span>{item.title}</span><small>{item.subtitle}</small></td>
                  <td><span className="workflow-status">ACTION REQUIRED</span></td>
                  <td>{item.reportId ? <Link to={`/reports/${item.reportId}`}>Open</Link> : <Link to="/capa">Open</Link>}</td>
                </tr>
              )) : <tr><td colSpan="5" className="dashboard-empty">No actionable reports. Your queue is clear.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="executive-grid executive-grid-top">
        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>Six-Month Safety Trend</h2>
              <p>Submitted reports compared with closed reports</p>
            </div>
          </div>
          <div className="trend-legend">
            <span><i className="submitted"></i>Submitted</span>
            <span><i className="closed"></i>Closed</span>
          </div>
          <SafetyTrendChart data={data.trend} />
        </article>

        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>5×5 Risk Matrix</h2>
              <p>Based on likelihood × severity</p>
            </div>
            <span className={`risk-summary ${riskBand(data.metrics.averageRisk).toLowerCase()}`}>
              AVG {data.metrics.averageRisk}
            </span>
          </div>
          <RiskHeatMap cells={data.heatMap} />
        </article>
      </section>

      <section className="panel executive-panel qrh-stats-panel">
        <div className="panel-header">
          <div>
            <h2>Occurrences by QRH Category</h2>
            <p>Flight Operations Reports classified against the AW139 QRH, cross-referenced with the Hazard &amp; Threat Log</p>
          </div>
          <span className="dashboard-count">{data.qrhStats.length}</span>
        </div>
        <div className="table-wrap">
          <table className="executive-table qrh-stats-table">
            <thead>
              <tr>
                <th>QRH Section</th>
                <th>Procedure Group</th>
                <th>This Year</th>
                <th>Total</th>
                <th>Open</th>
                <th>High Risk</th>
                <th>Linked Hazards</th>
              </tr>
            </thead>
            <tbody>
              {data.qrhStats.length ? data.qrhStats.slice(0, 12).map((item) => (
                <tr key={item.key}>
                  <td><span className={`qrh-group-tag ${item.group === "EMERGENCY" ? "emergency" : "malfunction"}`}>{item.groupLabel}</span></td>
                  <td>{item.sectionLabel}</td>
                  <td>{item.totalThisYear}</td>
                  <td><strong>{item.total}</strong></td>
                  <td>{item.openReports}</td>
                  <td>{item.highRisk > 0 ? <span className="risk high">{item.highRisk}</span> : "—"}</td>
                  <td>
                    {item.hazardCount ? (
                      <span className="qrh-hazard-links">
                        {item.hazards.slice(0, 3).map((h) => (
                          <Link key={h.id} to="/hazard-log" className="qrh-hazard-chip" title={h.hazard_description}>
                            {h.hazard_no}
                          </Link>
                        ))}
                        {item.hazardCount > 3 && <small>+{item.hazardCount - 3} more</small>}
                      </span>
                    ) : <span className="qrh-no-hazard">No hazard linked</span>}
                  </td>
                </tr>
              )) : (
                <tr><td colSpan="7" className="dashboard-empty">No Flight Operations Reports classified against the QRH yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <TemDashboardPanel stats={data.temStats} />

      <section className="executive-grid">
        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>Action Required</h2>
              <p>Highest-priority open items</p>
            </div>
            <span className="dashboard-count">{data.actionRequired.length}</span>
          </div>
          <div className="executive-action-list">
            {data.actionRequired.length ? data.actionRequired.map((item) => (
              <article key={item.id}>
                <i className={item.priority}></i>
                <div>
                  <small>{item.type}</small>
                  <strong>{item.title}</strong>
                  <p>{item.subtitle}</p>
                </div>
                {item.reportId && <Link to={`/reports/${item.reportId}`}>Open</Link>}
              </article>
            )) : <div className="dashboard-empty">No urgent action.</div>}
          </div>
        </article>

        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>Department Performance</h2>
              <p>Report volume and open exposure</p>
            </div>
          </div>
          <div className="department-list">
            {data.departments.length ? data.departments.map((item) => (
              <article key={item.name}>
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.total} reports</span>
                </div>
                <div className="department-meter">
                  <span style={{ width: `${Math.max(6, Math.min(100, item.total * 10))}%` }}></span>
                </div>
                <small>{item.open} open · {item.high} high risk · avg {item.averageRisk}</small>
              </article>
            )) : <div className="dashboard-empty">No department data.</div>}
          </div>
        </article>
      </section>

      <section className="executive-grid executive-notification-grid">
        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>Notification Center</h2>
              <p>Live safety and CAPA alerts generated from operational data</p>
            </div>
            <span className="live-status"><i></i>{live ? "REALTIME" : "PAUSED"}</span>
          </div>
          <NotificationCenter items={data.actionRequired} />
        </article>

        <article className="panel executive-panel executive-summary-panel">
          <div className="panel-header">
            <div>
              <h2>Management Snapshot</h2>
              <p>Current position at a glance</p>
            </div>
          </div>
          <div className="management-snapshot">
            <article>
              <span>Open Exposure</span>
              <strong>{data.metrics.openReports}</strong>
              <small>reports currently open</small>
            </article>
            <article>
              <span>Medium Risk</span>
              <strong>{data.metrics.mediumRisk || 0}</strong>
              <small>reports requiring monitoring</small>
            </article>
            <article>
              <span>CAPA Backlog</span>
              <strong>{data.metrics.openCapa}</strong>
              <small>{data.metrics.overdueCapa} overdue</small>
            </article>
            <article>
              <span>Average Risk</span>
              <strong>{data.metrics.averageRisk}</strong>
              <small>across filtered reports</small>
            </article>
          </div>
        </article>
      </section>

      <section className="executive-grid executive-grid-bottom">
        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>Latest Safety Reports</h2>
              <p>Most recently submitted events</p>
            </div>
            <Link className="panel-link" to="/reports">View all</Link>
          </div>
          <div className="table-wrap">
            <table className="executive-table">
              <thead>
                <tr>
                  <th>Report</th>
                  <th>Event</th>
                  <th>Department</th>
                  <th>Risk</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.recentReports.length ? data.recentReports.map((report) => (
                  <tr key={report.id}>
                    <td><strong>{report.report_no || "Pending"}</strong></td>
                    <td>
                      <span>{report.title || report.report_type}</span>
                      <small>{report.location || "Location not recorded"}</small>
                    </td>
                    <td>{report.department || "—"}</td>
                    <td>
                      <span className={`risk ${riskBand(report.risk_score).toLowerCase()}`}>
                        {report.risk_score || 0} · {riskBand(report.risk_score)}
                      </span>
                    </td>
                    <td><span className="workflow-status">{readable(report.status)}</span></td>
                    <td><Link to={`/reports/${report.id}`}>Open</Link></td>
                  </tr>
                )) : (
                  <tr><td colSpan="6" className="dashboard-empty">No reports yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="panel executive-panel">
          <div className="panel-header">
            <div>
              <h2>CAPA Due Dates</h2>
              <p>Open corrective and preventive actions</p>
            </div>
            <Link className="panel-link" to="/capa">Manage</Link>
          </div>
          <div className="capa-list">
            {data.upcomingCapa.length ? data.upcomingCapa.map((item) => {
              const overdue = item.due_date && new Date(item.due_date) < new Date();
              return (
                <article key={item.id} className={overdue ? "overdue" : ""}>
                  <div>
                    <strong>{item.action}</strong>
                    <small>{item.owner || "Unassigned"}</small>
                  </div>
                  <span>
                    {item.due_date
                      ? new Date(item.due_date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })
                      : "No date"}
                  </span>
                </article>
              );
            }) : <div className="dashboard-empty">No open CAPA.</div>}
          </div>
        </article>
      </section>
    </>
  );
}
