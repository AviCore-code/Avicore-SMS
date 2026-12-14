import { useEffect, useState } from "react";
import { getEmailPreferences, listMyEmails, saveEmailPreferences } from "../services/notificationService.js";

const STATUS = { PENDING: "Waiting to send", SENT: "Sent", LOGGED: "Not sent (email not set up yet)", FAILED: "Could not be sent", SKIPPED: "Skipped" };

export default function EmailSettingsPanel({ userId, email }) {
  const [prefs, setPrefs] = useState(null);
  const [emails, setEmails] = useState([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!userId) return;
    getEmailPreferences(userId).then(setPrefs).catch(() => setPrefs({ daily_digest: true, immediate: true }));
    listMyEmails().then(setEmails).catch(() => setEmails([]));
  }, [userId]);

  async function toggle(key) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    try { await saveEmailPreferences(userId, next); setMessage("Saved."); }
    catch (e) { setPrefs(prefs); setMessage(e?.message || "Unable to save your email settings."); }
  }

  if (!prefs) return null;
  return (
    <section className="panel email-settings">
      <h2>Email notifications</h2>
      <p className="moc-hint">Sent to {email || "your account email"}.</p>
      <label className="checkbox-row">
        <input type="checkbox" checked={prefs.immediate} onChange={() => toggle("immediate")} />
        Email me straight away when work is assigned to me (report allocation, investigation, finding, approval, task, control or barrier)
      </label>
      <label className="checkbox-row">
        <input type="checkbox" checked={prefs.daily_digest} onChange={() => toggle("daily_digest")} />
        Email me a summary of my open and overdue items each working day at 07:00
      </label>
      {message && <p className="moc-hint">{message}</p>}
      {emails.length > 0 && <>
        <h3>Recent emails to you</h3>
        <ul className="ra-mitigations">
          {emails.map((m) => <li key={m.id}><strong>{m.subject}</strong> · <small>{new Date(m.created_at).toLocaleString()} · {STATUS[m.status] || m.status}</small></li>)}
        </ul>
      </>}
    </section>
  );
}
