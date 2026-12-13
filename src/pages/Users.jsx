import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase.js";

const ROLES = [
  "admin",
  "safety_manager",
  "gate_keeper",
  "investigator",
  "action_owner",
  "reporter",
  "viewer"
];

const EMPTY_FORM = {
  id: "",
  full_name: "",
  email: "",
  password: "",
  department: "",
  role: "reporter",
  is_active: true
};

export default function Users() {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const filteredUsers = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return users;
    return users.filter((user) =>
      [user.full_name, user.email, user.department, user.role]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword))
    );
  }, [users, search]);

  async function invokeAdminFunction(body) {
    const { data, error: invokeError } = await supabase.functions.invoke(
      "admin-user-management",
      { body }
    );

    if (invokeError) {
      let errorMessage = invokeError.message || "Edge Function request failed.";

      try {
        const response = invokeError.context;
        if (response && typeof response.json === "function") {
          const responseBody = await response.json();
          errorMessage = responseBody?.error || responseBody?.message || errorMessage;
        }
      } catch {
        // Keep the original Edge Function error message.
      }

      throw new Error(errorMessage);
    }

    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function loadUsers({ showError = true } = {}) {
    setLoading(true);

    if (showError) {
      setError("");
    }

    try {
      const data = await invokeAdminFunction({ action: "list" });
      setUsers(data.users || []);
      return true;
    } catch (err) {
      if (showError) {
        setMessage("");
        setError(err.message || "Unable to load users.");
      }
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  function newUser() {
    setForm(EMPTY_FORM);
    setMessage("");
    setError("");
  }

  function editUser(user) {
    setForm({
      id: user.id,
      full_name: user.full_name || "",
      email: user.email || "",
      password: "",
      department: user.department || "",
      role: String(user.role || "reporter").toLowerCase(),
      is_active: user.is_active !== false
    });
    setMessage("");
    setError("");
  }

  async function saveUser(event) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");

    try {
      if (!form.full_name.trim()) throw new Error("Please enter Name.");
      if (!form.email.trim()) throw new Error("Please enter User / Email.");
      if (!form.id && form.password.length < 6) {
        throw new Error("Password for a new user must contain at least 6 characters.");
      }
      if (form.id && form.password && form.password.length < 6) {
        throw new Error("New password must contain at least 6 characters.");
      }

      await invokeAdminFunction({
        action: "save",
        user: {
          id: form.id || null,
          full_name: form.full_name.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password || null,
          department: form.department.trim(),
          role: form.role,
          is_active: form.is_active
        }
      });

      const successMessage = form.id
        ? "User updated successfully."
        : "User created successfully.";

      setForm(EMPTY_FORM);

      // Refresh silently. A refresh problem must not overwrite a successful save.
      await loadUsers({ showError: false });

      setError("");
      setMessage(successMessage);
    } catch (err) {
      setMessage("");
      setError(err.message || "Unable to save user.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-heading user-page-heading">
        <div>
          <h1>User Management</h1>
          <p>Create users and edit Name, User/Email, Password, Department and Role.</p>
        </div>
        <button className="primary-button" type="button" onClick={newUser}>
          + New User
        </button>
      </div>

      <div className="user-management-grid">
        <section className="panel user-editor-panel">
          <div className="panel-title-row">
            <div>
              <h2>{form.id ? "Edit User" : "Create User"}</h2>
              <p>User is the email address used for login.</p>
            </div>
          </div>

          <form className="user-form" onSubmit={saveUser}>
            <label>
              Name
              <input
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Full name"
                required
              />
            </label>

            <label>
              User / Email
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="user@company.com"
                required
              />
            </label>

            <label>
              Password
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={form.id ? "Leave blank to keep current password" : "Minimum 6 characters"}
                required={!form.id}
                minLength={form.password ? 6 : undefined}
                autoComplete="new-password"
                name="avicore-new-password"
              />
              {form.id && <small>Leave blank when the password does not need changing.</small>}
            </label>

            <label>
              Department
              <input
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Flight Operations"
              />
            </label>

            <label>
              Role
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </select>
            </label>

            <label className="user-active-toggle">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              <span>Active user</span>
            </label>

            {error && <div className="form-alert error">{error}</div>}
            {message && <div className="form-alert success">{message}</div>}

            <div className="user-form-actions">
              <button type="button" className="secondary-button" onClick={newUser}>
                Clear
              </button>
              <button type="submit" className="primary-button" disabled={saving}>
                {saving ? "Saving..." : "Save User"}
              </button>
            </div>
          </form>
        </section>

        <section className="panel user-list-panel">
          <div className="panel-title-row">
            <div>
              <h2>Users</h2>
              <p>{users.length} registered account(s)</p>
            </div>
            <input
              className="user-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email"
            />
          </div>

          {loading ? (
            <div className="empty-state">Loading users...</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>User / Email</th>
                    <th>Department</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => (
                    <tr key={user.id}>
                      <td><strong>{user.full_name || "-"}</strong></td>
                      <td>{user.email || "-"}</td>
                      <td>{user.department || "-"}</td>
                      <td><span className="role-pill">{String(user.role || "viewer").toLowerCase()}</span></td>
                      <td>
                        <span className={user.is_active === false ? "status-pill disabled" : "status-pill active"}>
                          {user.is_active === false ? "Disabled" : "Active"}
                        </span>
                      </td>
                      <td>
                        <button className="table-edit-button" type="button" onClick={() => editUser(user)}>
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!filteredUsers.length && (
                    <tr><td colSpan="6" className="empty-table">No users found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
