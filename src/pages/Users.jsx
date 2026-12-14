import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { refreshModuleAccess } from "../auth/useModuleAccess.js";
import { ROLES, normalizeRole } from "../domain/accessControl.js";
import {
  ROLE_DEFINITIONS, ROLE_LABELS, STAFF_CATEGORIES, STAFF_CATEGORY_LABELS, POSITION_SUGGESTIONS,
  MODULES, buildAccessMatrix, defaultAccess, lockReason, userProblems, summarizeUsers
} from "../domain/roleSettings.js";
import { DEPARTMENTS } from "../config/organisation.js";
import { listUsers, saveUser, loadModuleAccessRows, saveModuleAccess } from "../services/roleSettingsService.js";

const EMPTY_FORM = {
  id: "", full_name: "", email: "", password: "", department: "", staff_category: "", position: "",
  role: "reporter", is_active: true
};

function errorText(err, fallback) {
  const msg = err?.message || fallback;
  if (/admin_list_users|admin_save_user|role_module_access/.test(msg) && /not find|does not exist|schema cache/i.test(msg)) {
    return "The user administration functions are not installed on the database yet.";
  }
  return msg;
}

export default function Users() {
  const { profile, user } = useAuth();
  const isAdmin = normalizeRole(profile?.role) === "admin";
  const [tab, setTab] = useState("users");

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Users &amp; Roles</h1>
          <p>Who uses AviCore SMS, what each role is responsible for and which modules it can open.</p>
        </div>
      </div>
      <div className="quality-tabs" role="tablist">
        {[["users", "Users"], ["access", "Module access by role"], ["roles", "Role responsibilities"]].map(([k, l]) => (
          <button type="button" role="tab" aria-selected={tab === k} key={k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "users" && <UsersTab isAdmin={isAdmin} myId={user?.id || profile?.id} />}
      {tab === "access" && <AccessTab isAdmin={isAdmin} />}
      {tab === "roles" && <RolesTab />}
    </>
  );
}

function UsersTab({ isAdmin, myId }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const summary = useMemo(() => summarizeUsers(users), [users]);
  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return users.filter((u) => {
      if (!showInactive && u.is_active === false) return false;
      if (roleFilter && normalizeRole(u.role) !== roleFilter) return false;
      if (categoryFilter === "NONE" ? u.staff_category : categoryFilter && u.staff_category !== categoryFilter) return false;
      if (!keyword) return true;
      return [u.full_name, u.email, u.department, u.position].filter(Boolean).some((v) => String(v).toLowerCase().includes(keyword));
    });
  }, [users, search, roleFilter, categoryFilter, showInactive]);

  async function load({ quiet = false } = {}) {
    setLoading(true);
    try {
      setUsers(await listUsers());
      if (!quiet) setError("");
    } catch (err) {
      if (!quiet) setError(errorText(err, "Unable to load users."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function edit(u) {
    setForm({
      id: u.id, full_name: u.full_name || "", email: u.email || "", password: "", department: u.department || "",
      staff_category: u.staff_category || "", position: u.position || "", role: normalizeRole(u.role), is_active: u.is_active !== false
    });
    setMessage("");
    setError("");
  }

  async function submit(event) {
    event.preventDefault();
    setMessage("");
    setError("");
    const problems = userProblems(form, { isNew: !form.id });
    if (problems.length) { setError(problems.join(" ")); return; }
    setSaving(true);
    try {
      await saveUser(form);
      const done = form.id ? "User updated." : "Account created. The person can sign in with this email and the starting password.";
      setForm(EMPTY_FORM);
      await load({ quiet: true });
      setMessage(done);
    } catch (err) {
      setError(errorText(err, "Unable to save user."));
    } finally {
      setSaving(false);
    }
  }

  const editingSelf = form.id && form.id === myId;
  const roleInfo = ROLE_DEFINITIONS.find((d) => d.role === form.role);

  return (
    <>
      <section className="quality-metrics">
        <article><span>Active users</span><strong>{summary.active}</strong></article>
        <article><span>Flight staff</span><strong>{summary.byCategory.FLIGHT}</strong></article>
        <article><span>Ground staff</span><strong>{summary.byCategory.GROUND}</strong></article>
        <article className={summary.admins ? "" : "warning"}><span>Administrators</span><strong>{summary.admins}</strong></article>
      </section>
      {!loading && summary.active > 0 && summary.uncategorised > 0 && (
        <div className="moc-hint">{summary.uncategorised} active {summary.uncategorised === 1 ? "person has" : "people have"} no staff category yet.</div>
      )}

      <div className="user-management-grid">
        {isAdmin ? (
          <section className="panel user-editor-panel">
            <div className="panel-title-row">
              <div>
                <h2>{form.id ? "Edit user" : "Create user"}</h2>
                <p>The email address is used to sign in.</p>
              </div>
            </div>
            <form className="user-form" onSubmit={submit}>
              <label>Name<input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Full name" required /></label>
              <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@company.com" required /></label>
              <label>
                {form.id ? "New password" : "Starting password"}
                <input type="password" value={form.password} autoComplete="new-password" name="avicore-new-password"
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder={form.id ? "Leave blank to keep the current password" : "At least 8 characters"} required={!form.id} />
                <small>{form.id ? "Only fill this in to reset the person's password." : "Give it to the person privately and ask them to change it."}</small>
              </label>
              <label>
                Staff category
                <select value={form.staff_category} onChange={(e) => setForm({ ...form, staff_category: e.target.value })}>
                  <option value="">Not set</option>
                  {STAFF_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
                {form.staff_category && <small>{STAFF_CATEGORIES.find((c) => c.value === form.staff_category)?.hint}</small>}
              </label>
              <label>
                Position
                <input list="position-suggestions" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} placeholder="e.g. Co-pilot, Check-in Officer" />
                <datalist id="position-suggestions">{POSITION_SUGGESTIONS.map((p) => <option key={p} value={p} />)}</datalist>
              </label>
              <label>
                Department
                <input list="department-suggestions" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="e.g. Flight Operations" />
                <datalist id="department-suggestions">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
              </label>
              <label>
                Role
                <select value={form.role} disabled={editingSelf} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                </select>
                {roleInfo && <small>{roleInfo.responsibilities[0]}.</small>}
                {editingSelf && <small>You cannot change your own role.</small>}
              </label>
              <label className="user-active-toggle">
                <input type="checkbox" checked={form.is_active} disabled={editingSelf} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                <span>Active (can sign in)</span>
              </label>
              {error && <div className="form-alert error">{error}</div>}
              {message && <div className="form-alert success">{message}</div>}
              <div className="user-form-actions">
                <button type="button" className="secondary-button" onClick={() => { setForm(EMPTY_FORM); setError(""); setMessage(""); }}>Clear</button>
                <button type="submit" className="primary-button" disabled={saving}>{saving ? "Saving…" : form.id ? "Save changes" : "Create account"}</button>
              </div>
            </form>
          </section>
        ) : (
          <section className="panel user-editor-panel">
            <h2>Read only</h2>
            <p>Only an administrator can create accounts or change roles.</p>
            {error && <div className="form-alert error">{error}</div>}
          </section>
        )}

        <section className="panel user-list-panel">
          <div className="panel-title-row">
            <div>
              <h2>Users</h2>
              <p>{filtered.length} of {summary.total} account(s)</p>
            </div>
            <input className="user-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, position" />
          </div>
          <div className="user-filters">
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
              <option value="">All roles</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]} ({summary.byRole[r]})</option>)}
            </select>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by staff category">
              <option value="">All staff categories</option>
              {STAFF_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              <option value="NONE">Not set</option>
            </select>
            <label className="checkbox-row"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive</label>
          </div>
          {loading ? <div className="empty-state">Loading users…</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Staff category / position</th><th>Department</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
                <tbody>
                  {filtered.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.full_name || "-"}</strong><br /><small>{u.email}</small></td>
                      <td>{STAFF_CATEGORY_LABELS[u.staff_category] || "-"}{u.position && <><br /><small>{u.position}</small></>}</td>
                      <td>{u.department || "-"}</td>
                      <td><span className="role-pill">{ROLE_LABELS[normalizeRole(u.role)] || u.role}</span></td>
                      <td><span className={u.is_active === false ? "status-pill disabled" : "status-pill active"}>{u.is_active === false ? "Inactive" : "Active"}</span></td>
                      <td>{u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleDateString() : "Never"}</td>
                      <td>{isAdmin && <button className="table-edit-button" type="button" onClick={() => edit(u)}>Edit</button>}</td>
                    </tr>
                  ))}
                  {!filtered.length && <tr><td colSpan="7" className="empty-table">No users found.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export function AccessTab({ isAdmin }) {
  const [matrix, setMatrix] = useState(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      setMatrix(buildAccessMatrix(await loadModuleAccessRows()));
      setError("");
    } catch (err) {
      setMatrix(buildAccessMatrix([]));
      setError(errorText(err, "Unable to load module access."));
    }
    setDirty(false);
  }

  useEffect(() => { load(); }, []);

  function toggle(role, key) {
    setMatrix((m) => ({ ...m, [role]: { ...m[role], [key]: !m[role][key] } }));
    setDirty(true);
    setMessage("");
  }

  function resetDefaults() {
    setMatrix(buildAccessMatrix([]));
    setDirty(true);
    setMessage("");
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const changed = await saveModuleAccess(matrix);
      await refreshModuleAccess();
      setDirty(false);
      setMessage(changed ? `Saved. ${changed} setting(s) differ from the standard set-up.` : "Saved. The standard set-up applies.");
    } catch (err) {
      setError(errorText(err, "Unable to save module access."));
    } finally {
      setSaving(false);
    }
  }

  if (!matrix) return <div className="empty-state">Loading…</div>;
  let lastGroup = "";

  return (
    <section className="panel">
      <div className="panel-title-row">
        <div>
          <h2>Module access by role</h2>
          <p>Ticked modules appear in the menu for that role. What a person may change inside a module still follows their role, so opening a module to viewers only lets them read it.</p>
        </div>
        {isAdmin && (
          <div className="user-form-actions">
            <button type="button" className="secondary-button" onClick={resetDefaults} disabled={saving}>Standard set-up</button>
            <button type="button" className="primary-button" onClick={save} disabled={saving || !dirty}>{saving ? "Saving…" : "Save access"}</button>
          </div>
        )}
      </div>
      {error && <div className="form-alert error">{error}</div>}
      {message && <div className="form-alert success">{message}</div>}
      <div className="table-wrap">
        <table className="access-matrix">
          <thead>
            <tr><th>Module</th>{ROLES.map((r) => <th key={r}>{ROLE_LABELS[r]}</th>)}</tr>
          </thead>
          <tbody>
            {MODULES.map((m) => {
              const groupRow = m.group !== lastGroup ? <tr key={m.group + "-g"} className="access-group"><td colSpan={ROLES.length + 1}>{m.group}</td></tr> : null;
              lastGroup = m.group;
              return [groupRow, (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  {ROLES.map((r) => {
                    const locked = lockReason(r, m.key);
                    const on = matrix[r][m.key];
                    const changed = !locked && on !== defaultAccess(r, m.key);
                    return (
                      <td key={r} className={changed ? "access-changed" : ""}>
                        <input type="checkbox" checked={on} disabled={!isAdmin || Boolean(locked)} title={locked || (changed ? "Changed from the standard set-up" : "")}
                          aria-label={`${ROLE_LABELS[r]}: ${m.label}`} onChange={() => toggle(r, m.key)} />
                      </td>
                    );
                  })}
                </tr>
              )];
            })}
          </tbody>
        </table>
      </div>
      <p className="access-legend">Highlighted boxes differ from the standard set-up. Greyed boxes cannot be changed: the dashboard, My work and About are open to everyone, the administrator keeps every module, and only the administrator manages users.</p>
    </section>
  );
}

export function RolesTab() {
  return (
    <section className="role-cards">
      {ROLE_DEFINITIONS.map((d) => (
        <article className="panel" key={d.role}>
          <h2>{d.label}</h2>
          <p className="role-equivalent">Previous system: {d.equivalent}</p>
          <ul>{d.responsibilities.map((x) => <li key={x}>{x}</li>)}</ul>
        </article>
      ))}
      <article className="panel">
        <h2>Staff categories</h2>
        <p className="role-equivalent">Used to group people (flight staff, ground staff and so on); a category does not change what a role can do.</p>
        <ul>{STAFF_CATEGORIES.map((c) => <li key={c.value}><strong>{c.label}</strong>: {c.hint}</li>)}</ul>
      </article>
    </section>
  );
}
