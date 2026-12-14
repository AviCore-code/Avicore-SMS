import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { APP_INFO } from "../config/appInfo.js";
import { ROUTE_ROLES } from "../domain/accessControl.js";

// Modules not currently in use are hidden from navigation (Computer Based Training, Knowledge Base, Published
// Reports) — their routes and pages remain on disk for later reactivation.
const items = [
  ["/dashboard", "User Dashboard", "▦", ROUTE_ROLES.dashboard, "Workspace"],
  ["/report/new", "Enter Report", "+", ROUTE_ROLES.createReport, "Reporting Module"],
  ["/reports", "Process Reports", "≣", ROUTE_ROLES.reports, "Reporting Module"],
  ["/review", "Gate Keeper Review", "✓", ROUTE_ROLES.review, "Reporting Module"],
  ["/investigation", "Investigation", "⌕", ROUTE_ROLES.investigation, "Investigation Module"],
  ["/losa", "LOSA Observations", "◎", ROUTE_ROLES.losa, "Investigation Module"],
  ["/capa", "Corrective Actions (CAPA)", "↻", ROUTE_ROLES.capa, "Risk Management"],
  ["/hazard-log", "Risk Register", "⚠", ROUTE_ROLES.hazardLog, "Risk Management"],
  ["/risk-assessment", "Risk Assessment", "◇", ROUTE_ROLES.riskAssessment, "Risk Management"],
  ["/bowtie", "Bow Tie Analysis", "⋈", ROUTE_ROLES.bowtie, "Risk Management"],
  ["/moc", "Management of Change", "⇄", ROUTE_ROLES.moc, "Risk Management"],
  ["/documents", "Documents", "▤", ROUTE_ROLES.documents, "Document Distribution"],
  ["/quality", "Audits & Findings", "☑", ROUTE_ROLES.quality, "Quality Module"],
  ["/notifications", "Notifications", "●", ROUTE_ROLES.notifications, "Workspace"],
  ["/users", "User Management", "♙", ROUTE_ROLES.administration, "Administration"],
  ["/audit-log", "Audit Log", "◫", ROUTE_ROLES.administration, "Administration"],
  ["/settings", "Settings", "⚙", ROUTE_ROLES.administration, "Administration"],
  ["/about", "About AviCore SMS", "i", ROUTE_ROLES.about, "Support"],
];

export default function MainLayout() {
  const { profile, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const role = String(profile?.role || "viewer").toLowerCase();
  const pageTitle = items.find(([to]) => location.pathname === to || (to !== "/dashboard" && location.pathname.startsWith(to)))?.[1] || "Safety Management System";
  const visibleItems = items.filter(([, , , roles]) => roles.includes(role));
  const groupedItems = visibleItems.reduce((groups, item) => {
    const section = item[4];
    if (!groups[section]) groups[section] = [];
    groups[section].push(item);
    return groups;
  }, {});

  return (
    <div className="app-shell">
      <aside className={`sidebar sliding-menu ${menuOpen ? "open" : ""}`}>
        <button className="sidebar-toggle" type="button" onClick={() => setMenuOpen(value => !value)} aria-label="Toggle navigation"><span>☰</span><b>MENU</b></button>
        <div className="brand">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}sundance-thailand.svg`} alt="Sundance Thailand" />
          <div>
            <strong>AviCore SMS</strong>
            <small>Sundance Thailand</small>
          </div>
        </div>

        <nav className="nav-menu" aria-label="AviCore SMS modules">
          {Object.entries(groupedItems).map(([section, sectionItems]) => (
            <div className="nav-section" key={section}>
              <span className="nav-section-label">{section}</span>
              {sectionItems.map(([to, label, icon]) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  isActive ? "nav-link active" : "nav-link"
                }
              >
                <i>{icon}</i><span>{label}</span>
              </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-version">
          <strong>v{APP_INFO.version}</strong>
          <span>{APP_INFO.environment}</span>
        </div>

        <button className="logout-button" onClick={signOut}>Sign out</button>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <small>SAFETY OPERATIONS WORKSPACE</small>
            <h1>{pageTitle}</h1>
            <strong>{profile?.full_name || "SUNDANCE THAILAND"}</strong>
            <span>{profile?.department || "Safety Management System"}</span>
          </div>
          <div className="topbar-actions">
            <NavLink className="notification-bell" to="/notifications">🔔</NavLink>
            <div className="user-chip">{role.replaceAll("_"," ")}</div>
          </div>
        </header>

        <main className="content"><Outlet /></main>

        <footer className="app-footer">
          <div>
            <strong>{APP_INFO.name}</strong>
            <span>Version {APP_INFO.version} · Build {APP_INFO.build} · {APP_INFO.environment}</span>
          </div>
          <div className="app-footer-right">
            <span>© {APP_INFO.copyrightYear} {APP_INFO.owner}. All Rights Reserved.</span>
            <a href={`mailto:${APP_INFO.email}`}>{APP_INFO.email}</a>
            <a href={APP_INFO.website} target="_blank" rel="noreferrer">
              {APP_INFO.website.replace(/^https?:\/\//, "")}
            </a>
          </div>
        </footer>
      </section>
    </div>
  );
}
