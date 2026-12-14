import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { APP_INFO } from "../config/appInfo.js";
import { canAccessModule } from "../domain/roleSettings.js";
import { useModuleAccessRows } from "../auth/useModuleAccess.js";

// Modules not currently in use are hidden from navigation (Computer Based Training, Knowledge Base, Published
// Reports) — their routes and pages remain on disk for later reactivation.
const items = [
  ["/dashboard", "User Dashboard", "▦", "dashboard", "Workspace"],
  ["/report/new", "Enter Report", "+", "createReport", "Reporting Module"],
  ["/reports", "Process Reports", "≣", "reports", "Reporting Module"],
  ["/review", "Gate Keeper Review", "✓", "review", "Reporting Module"],
  ["/investigation", "Investigation", "⌕", "investigation", "Investigation Module"],
  ["/losa", "LOSA Observations", "◎", "losa", "Investigation Module"],
  ["/capa", "Corrective Actions (CAPA)", "↻", "capa", "Risk Management"],
  ["/hazard-log", "Risk Register", "⚠", "hazardLog", "Risk Management"],
  ["/risk-assessment", "Risk Assessment", "◇", "riskAssessment", "Risk Management"],
  ["/bowtie", "Bow Tie Analysis", "⋈", "bowtie", "Risk Management"],
  ["/moc", "Management of Change", "⇄", "moc", "Risk Management"],
  ["/documents", "Documents", "▤", "documents", "Document Distribution"],
  ["/quality", "Audits & Findings", "☑", "quality", "Quality Module"],
  ["/notifications", "Notifications", "●", "notifications", "Workspace"],
  ["/users", "Users & Roles", "♙", "administration", "Administration"],
  ["/audit-log", "Audit Log", "◫", "administration", "Administration"],
  ["/settings", "Settings", "⚙", "administration", "Administration"],
  ["/about", "About AviCore SMS", "i", "about", "Support"],
];

export default function MainLayout() {
  const { profile, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const role = String(profile?.role || "viewer").toLowerCase();
  const pageTitle = items.find(([to]) => location.pathname === to || (to !== "/dashboard" && location.pathname.startsWith(to)))?.[1] || "Safety Management System";
  const accessRows = useModuleAccessRows(Boolean(profile));
  const visibleItems = items.filter(([, , , moduleKey]) => canAccessModule(role, moduleKey, accessRows || []));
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
