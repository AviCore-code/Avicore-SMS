import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { supabase } from "../lib/supabase.js";
import { MODULE_LABELS, collectMyWork } from "../domain/myWork.js";
import { loadMyWork } from "../services/myWorkService.js";
import EmailSettingsPanel from "../components/EmailSettingsPanel.jsx";

export default function Notifications() {
  const { profile, user } = useAuth();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState([]);
  const [items, setItems] = useState([]);
  const [module, setModule] = useState("ALL");

  useEffect(() => {
    loadMyWork().then((r) => { setData(r.data); setFailed(r.failed); }).catch(() => setData({}));
    supabase.from("notification_center").select("*").order("created_at", { ascending: false }).limit(50).then(({ data: rows }) => setItems(rows || []));
  }, []);

  const person = { ...profile, id: profile?.id || user?.id, email: profile?.email || user?.email };
  const work = useMemo(() => (data ? collectMyWork(data, person) : []), [data, person.id, person.role, person.email, person.department]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = work.reduce((acc, w) => ({ ...acc, [w.module]: (acc[w.module] || 0) + 1 }), {});
  const visible = module === "ALL" ? work : work.filter((w) => w.module === module);
  const overdue = work.filter((w) => w.overdue).length;

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">NOTIFICATION CENTER</p>
          <h1>My work</h1>
          <p>Everything waiting for you across reports, investigations, audits, risk, change, bow ties and documents.</p>
        </div>
      </div>

      <section className="quality-metrics">
        <article><span>Waiting for you</span><strong>{work.length}</strong></article>
        <article className={overdue ? "warning" : "success"}><span>Overdue</span><strong>{overdue}</strong></article>
      </section>

      <section className="panel quality-register">
        <div className="quality-filter">
          <select value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="ALL">All modules ({work.length})</option>
            {Object.entries(MODULE_LABELS).filter(([k]) => counts[k]).map(([k, label]) => <option key={k} value={k}>{label} ({counts[k]})</option>)}
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>What to do</th><th>Item</th><th>Module</th><th>Due</th></tr></thead>
            <tbody>
              {visible.map((w) => (
                <tr key={w.key}>
                  <td><Link to={w.link}>{w.action}</Link></td>
                  <td>{w.title}</td>
                  <td>{MODULE_LABELS[w.module]}</td>
                  <td>{w.due ? (w.overdue ? <span className="hazard-flag">{w.due}</span> : w.due) : "—"}</td>
                </tr>
              ))}
              {!visible.length && <tr><td colSpan="4" className="dashboard-empty">{data ? "Nothing waiting for you." : "Loading..."}</td></tr>}
            </tbody>
          </table>
        </div>
        {failed.length > 0 && <p className="moc-hint">Some modules could not be checked just now: {failed.join(", ")}.</p>}
      </section>

      <EmailSettingsPanel userId={person.id} email={person.email} />

      {items.length > 0 && (
        <section className="panel notification-list">
          <h2>Messages</h2>
          {items.map((n) => <article key={n.id}><strong>{n.title}</strong><p>{n.message}</p><small>{new Date(n.created_at).toLocaleString()}</small></article>)}
        </section>
      )}
    </>
  );
}
