import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { ROLES } from "../domain/accessControl.js";
import { REPORT_DEPARTMENTS } from "../config/reportTypeForms.js";
import {
  AUDIENCE_LABELS, STATE_LABELS, acknowledgementProgress, audienceIncludes, describeAudience, documentProblems,
  folderTree, isDocumentManager, requiresAcknowledgement, revisionProblems, revisionState
} from "../domain/documents.js";
import {
  acknowledgeRevision, addFolder, createDocument, listDocuments, listFolders, listMocChanges, listMyAcknowledgements,
  listPeople, listRevisionAcknowledgements, openRevisionFile, setDocumentStatus, updateDocument, uploadRevision
} from "../services/documentService.js";

const today = () => new Date().toISOString().slice(0, 10);
const EMPTY_DOCUMENT = { title: "", description: "", folder_id: "", requires_acknowledgement: false, audience: [{ kind: "ALL", value: null }] };
const EMPTY_REVISION = { revision_no: "", valid_from: today(), expires_on: "", change_summary: "", moc_change_id: "" };

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function StateBadge({ revision }) {
  const state = revisionState(revision);
  const cls = state === "expired" ? "hazard-flag" : state === "expiring" || state === "not_yet" ? "workflow-status doc-warn" : "workflow-status";
  return <span className={cls}>{STATE_LABELS[state]}</span>;
}

function AudienceEditor({ value, onChange, people }) {
  const [kind, setKind] = useState("ROLE");
  const [pick, setPick] = useState("");
  const everyone = value.some((a) => a.kind === "ALL");
  const options = kind === "ROLE" ? ROLES : kind === "DEPARTMENT" ? REPORT_DEPARTMENTS : people.map((p) => p.id);
  const label = (v) => kind === "USER" ? (people.find((p) => p.id === v)?.full_name || people.find((p) => p.id === v)?.email || v) : v;
  function add() {
    if (!pick || value.some((a) => a.kind === kind && a.value === pick)) return;
    onChange([...value.filter((a) => a.kind !== "ALL"), { kind, value: pick }]);
    setPick("");
  }
  return (
    <fieldset className="full doc-audience">
      <legend>Who receives this document</legend>
      <label className="inline"><input type="checkbox" checked={everyone} onChange={(e) => onChange(e.target.checked ? [{ kind: "ALL", value: null }] : [])} /> Everyone</label>
      {!everyone && (
        <>
          <div className="doc-audience-add">
            <select value={kind} onChange={(e) => { setKind(e.target.value); setPick(""); }}>
              {["ROLE", "DEPARTMENT", "USER"].map((k) => <option key={k} value={k}>{AUDIENCE_LABELS[k]}</option>)}
            </select>
            <select value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose…</option>
              {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
            </select>
            <button type="button" className="secondary" onClick={add}>Add</button>
          </div>
          <ul className="doc-chips">
            {value.map((a) => (
              <li key={`${a.kind}-${a.value}`}>
                {AUDIENCE_LABELS[a.kind]}: {a.kind === "USER" ? (people.find((p) => p.id === a.value)?.full_name || "Named person") : a.value}
                <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((x) => x !== a))}>×</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </fieldset>
  );
}

function DocumentForm({ initial, folders, people, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const [problems, setProblems] = useState([]);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  function submit(e) {
    e.preventDefault();
    const p = documentProblems(form);
    setProblems(p);
    if (!p.length) onSubmit(form);
  }
  const folder = folders.find((f) => f.id === form.folder_id);
  return (
    <form className="panel quality-form" onSubmit={submit} noValidate>
      <label className="full">Document name<input value={form.title} onChange={(e) => set({ title: e.target.value })} /></label>
      <label>Folder
        <select value={form.folder_id} onChange={(e) => set({ folder_id: e.target.value })}>
          <option value="">Choose a folder</option>
          {folders.map((f) => <option key={f.id} value={f.id}>{"  ".repeat(f.depth)}{f.name}</option>)}
        </select>
      </label>
      <label className="inline doc-ack-toggle">
        <input type="checkbox" checked={form.requires_acknowledgement || Boolean(folder?.requires_acknowledgement)} disabled={Boolean(folder?.requires_acknowledgement)} onChange={(e) => set({ requires_acknowledgement: e.target.checked })} />
        Readers must acknowledge{folder?.requires_acknowledgement ? " (required by this folder)" : ""}
      </label>
      <label className="full">Description<textarea rows="2" value={form.description || ""} onChange={(e) => set({ description: e.target.value })} /></label>
      <AudienceEditor value={form.audience} onChange={(audience) => set({ audience })} people={people} />
      {problems.length > 0 && <div className="error-message full">{problems.join(" ")}</div>}
      <div className="form-actions full"><button>{submitLabel}</button>{onCancel && <button type="button" className="secondary" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

function RevisionForm({ changes, onSubmit, onCancel }) {
  const [form, setForm] = useState(EMPTY_REVISION);
  const [file, setFile] = useState(null);
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  async function submit(e) {
    e.preventDefault();
    const p = revisionProblems(form, file);
    setProblems(p);
    if (p.length) return;
    setBusy(true);
    try { await onSubmit(form, file); } finally { setBusy(false); }
  }
  return (
    <form className="quality-form doc-revision-form" onSubmit={submit} noValidate>
      <label>Revision<input value={form.revision_no} placeholder="e.g. Rev 3" onChange={(e) => set({ revision_no: e.target.value })} /></label>
      <label>File (PDF, Word, Excel, max 50 MB)<input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
      <label>Valid from<input type="date" value={form.valid_from} onChange={(e) => set({ valid_from: e.target.value })} /></label>
      <label>Expires on (optional)<input type="date" value={form.expires_on} onChange={(e) => set({ expires_on: e.target.value })} /></label>
      <label>Issued under change (optional)
        <select value={form.moc_change_id} onChange={(e) => set({ moc_change_id: e.target.value })}>
          <option value="">Not linked to a change</option>
          {changes.map((c) => <option key={c.id} value={c.id}>{c.moc_no} · {c.title}</option>)}
        </select>
      </label>
      <label className="full">What changed in this revision<textarea rows="2" value={form.change_summary} onChange={(e) => set({ change_summary: e.target.value })} /></label>
      {problems.length > 0 && <div className="error-message full">{problems.join(" ")}</div>}
      <div className="form-actions full"><button disabled={busy}>{busy ? "Uploading…" : "Issue revision"}</button><button type="button" className="secondary" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function DocumentDetail({ doc, folders, people, changes, manager, myAcks, onChanged, onError }) {
  const [editing, setEditing] = useState(false);
  const [revising, setRevising] = useState(false);
  const [acks, setAcks] = useState([]);
  const folder = folders.find((f) => f.id === doc.folder_id);
  const current = doc.current;
  const needsAck = requiresAcknowledgement(doc, folder);
  const acknowledged = current && myAcks.some((a) => a.revision_id === current.id);
  const peopleById = Object.fromEntries(people.map((p) => [p.id, p]));
  const changeById = Object.fromEntries(changes.map((c) => [c.id, c]));

  useEffect(() => {
    if (!manager || !needsAck || !current) { setAcks([]); return; }
    listRevisionAcknowledgements(current.id).then(setAcks).catch(() => setAcks([]));
  }, [manager, needsAck, current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const recipients = people.filter((p) => audienceIncludes(doc.audience, p));
  const progress = acknowledgementProgress(recipients, acks);

  async function run(action, message) {
    try { await action(); onChanged(); }
    catch (err) { onError(err?.message || message); }
  }

  return (
    <div className="panel quality-detail ra-detail">
      <div className="ra-detail-head">
        <div><p className="executive-eyebrow">{doc.document_no} · {folder?.path || folder?.name || ""}</p><h2>{doc.title}</h2></div>
        <div className="doc-detail-badges">{doc.status === "ARCHIVED" ? <span className="hazard-flag">Archived</span> : <StateBadge revision={current} />}{needsAck && <span className="workflow-status">Acknowledgement required</span>}</div>
      </div>
      {doc.description && <p className="pre-line">{doc.description}</p>}
      <dl className="detail-list">
        <div><dt>Current revision</dt><dd>{current ? current.revision_no : "No file issued yet"}</dd></div>
        <div><dt>Valid from</dt><dd>{current?.valid_from || "—"}</dd></div>
        <div><dt>Expires</dt><dd>{current?.expires_on || "No expiry"}</dd></div>
        <div><dt>Issued to</dt><dd>{describeAudience(doc.audience, peopleById)}</dd></div>
        {current?.moc_change_id && <div><dt>Issued under change</dt><dd><Link to={`/moc?open=${current.moc_change_id}`}>{changeById[current.moc_change_id]?.moc_no || "View change"}</Link></dd></div>}
      </dl>
      {current?.change_summary && <><h3>What changed</h3><p className="pre-line">{current.change_summary}</p></>}

      <div className="form-actions">
        {current && <button type="button" onClick={() => run(() => openRevisionFile(current.file_path), "Unable to open the file.")}>Open {current.file_name}</button>}
        {needsAck && current && !acknowledged && doc.status === "ACTIVE" && (
          <button type="button" onClick={() => run(() => acknowledgeRevision(current.id), "Unable to record your acknowledgement.")}>I have read and understood this revision</button>
        )}
        {needsAck && acknowledged && <span className="workflow-status">You acknowledged this revision</span>}
      </div>

      {manager && (
        <>
          {needsAck && current && (
            <>
              <h3>Acknowledgement · {progress.acknowledged} of {progress.total}</h3>
              <ul className="doc-ack-list">
                {progress.people.map((p) => <li key={p.id} className={p.acknowledged ? "done" : ""}>{p.acknowledged ? "✓" : "○"} {p.full_name || p.email}{p.department ? ` · ${p.department}` : ""}</li>)}
                {!progress.total && <li className="dashboard-empty">Nobody in the audience yet.</li>}
              </ul>
            </>
          )}
          <div className="form-actions">
            {doc.status === "ACTIVE" && !revising && <button type="button" onClick={() => setRevising(true)}>+ Issue new revision</button>}
            {!editing && <button type="button" className="secondary" onClick={() => setEditing(true)}>Edit details and distribution</button>}
            {doc.status === "ACTIVE"
              ? <button type="button" className="secondary" onClick={() => run(() => setDocumentStatus(doc.id, "ARCHIVED"), "Unable to archive.")}>Archive</button>
              : <button type="button" className="secondary" onClick={() => run(() => setDocumentStatus(doc.id, "ACTIVE"), "Unable to restore.")}>Restore</button>}
          </div>
          {revising && <RevisionForm changes={changes} onCancel={() => setRevising(false)} onSubmit={(form, file) => run(async () => { await uploadRevision(doc.id, form, file); setRevising(false); }, "Unable to issue the revision.")} />}
          {editing && (
            <DocumentForm
              initial={{ title: doc.title, description: doc.description || "", folder_id: doc.folder_id, requires_acknowledgement: doc.requires_acknowledgement, audience: doc.audience.map((a) => ({ kind: a.kind, value: a.value })) }}
              folders={folders} people={people} submitLabel="Save changes" onCancel={() => setEditing(false)}
              onSubmit={(form) => run(async () => { await updateDocument(doc.id, form); setEditing(false); }, "Unable to save the document.")}
            />
          )}
        </>
      )}

      <h3>Revision history</h3>
      <ul className="ra-mitigations">
        {doc.revisions.map((r) => (
          <li key={r.id}>
            <strong>{r.revision_no}</strong>{r.id === doc.current_revision_id ? " (current)" : " (replaced)"} · valid from {r.valid_from}{r.expires_on ? ` to ${r.expires_on}` : ""} · {r.file_name} {formatSize(r.file_size)}
            {r.change_summary && <small className="pre-line"> — {r.change_summary}</small>}
            {" "}<button type="button" className="link-button" onClick={() => run(() => openRevisionFile(r.file_path), "Unable to open the file.")}>Open</button>
          </li>
        ))}
        {!doc.revisions.length && <li className="dashboard-empty">No revision issued yet.</li>}
      </ul>
    </div>
  );
}

export default function Documents() {
  const { profile } = useAuth();
  const manager = isDocumentManager(profile?.role);
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("open");
  const [documents, setDocuments] = useState([]);
  const [folders, setFolders] = useState([]);
  const [people, setPeople] = useState([]);
  const [changes, setChanges] = useState([]);
  const [myAcks, setMyAcks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showFolder, setShowFolder] = useState(false);
  const [folderForm, setFolderForm] = useState({ name: "", parent_id: "", requires_acknowledgement: false });
  const [filter, setFilter] = useState({ search: "", folder: "ALL", view: "ACTIVE" });

  async function refresh() {
    setLoading(true); setError("");
    try {
      const [docs, flds, acks] = await Promise.all([listDocuments(), listFolders(), listMyAcknowledgements()]);
      setDocuments(docs); setFolders(flds); setMyAcks(acks);
    } catch (e) { setError(e?.message || "Unable to load documents."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    refresh();
    if (manager) {
      listPeople().then(setPeople).catch(() => setPeople([]));
      listMocChanges().then(setChanges).catch(() => setChanges([]));
    }
  }, [manager]); // eslint-disable-line react-hooks/exhaustive-deps

  const tree = useMemo(() => folderTree(folders), [folders]);
  const folderOf = (doc) => tree.find((f) => f.id === doc.folder_id);
  const acknowledgedIds = new Set(myAcks.map((a) => a.revision_id));
  const toAcknowledge = documents.filter((d) => d.status === "ACTIVE" && d.current && requiresAcknowledgement(d, folderOf(d)) && !acknowledgedIds.has(d.current.id) && audienceIncludes(d.audience, profile));

  const metrics = {
    active: documents.filter((d) => d.status === "ACTIVE").length,
    pending: toAcknowledge.length,
    expiring: documents.filter((d) => d.status === "ACTIVE" && revisionState(d.current) === "expiring").length,
    expired: documents.filter((d) => d.status === "ACTIVE" && revisionState(d.current) === "expired").length
  };

  const descendants = (id) => { const ids = new Set([id]); let grew = true; while (grew) { grew = false; for (const f of folders) if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) { ids.add(f.id); grew = true; } } return ids; };
  const visible = documents.filter((d) => {
    if (filter.view === "ACTIVE" && d.status !== "ACTIVE") return false;
    if (filter.view === "ARCHIVED" && d.status !== "ARCHIVED") return false;
    if (filter.view === "TO_ACK" && !toAcknowledge.includes(d)) return false;
    if (filter.view === "EXPIRING" && !["expiring", "expired"].includes(revisionState(d.current))) return false;
    if (filter.folder !== "ALL" && !descendants(filter.folder).has(d.folder_id)) return false;
    const text = `${d.document_no} ${d.title} ${d.description || ""} ${d.current?.revision_no || ""} ${d.current?.file_name || ""}`.toLowerCase();
    return text.includes(filter.search.toLowerCase());
  });
  const selected = documents.find((d) => d.id === selectedId) || null;
  const select = (id) => setParams(id && id !== selectedId ? { open: id } : {});

  async function create(form) {
    try { const id = await createDocument(form); setShowNew(false); await refresh(); select(id); }
    catch (e) { setError(e?.message || "Unable to create the document."); }
  }
  async function createFolder(e) {
    e.preventDefault();
    if (!folderForm.name.trim()) return;
    try { await addFolder(folderForm); setShowFolder(false); setFolderForm({ name: "", parent_id: "", requires_acknowledgement: false }); refresh(); }
    catch (err) { setError(err?.message || "Unable to add the folder."); }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">DOCUMENT DISTRIBUTION</p>
          <h1>Documents</h1>
          <p>Controlled manuals, policies and notices, issued by revision to the people who need them, with read acknowledgement.</p>
        </div>
        {manager && (
          <div className="form-actions">
            <button type="button" className="secondary" onClick={() => setShowFolder((v) => !v)}>{showFolder ? "Cancel" : "+ Folder"}</button>
            <button type="button" onClick={() => setShowNew((v) => !v)}>{showNew ? "Cancel" : "+ New document"}</button>
          </div>
        )}
      </div>

      <section className="quality-metrics">
        <article><span>Active documents</span><strong>{metrics.active}</strong></article>
        <article className={metrics.pending ? "warning" : "success"}><span>Waiting for your acknowledgement</span><strong>{metrics.pending}</strong></article>
        <article className={metrics.expiring ? "warning" : ""}><span>Expire within 30 days</span><strong>{metrics.expiring}</strong></article>
        <article className={metrics.expired ? "warning" : "success"}><span>Expired</span><strong>{metrics.expired}</strong></article>
      </section>

      {toAcknowledge.length > 0 && (
        <div className="ra-my-tasks">
          You have {toAcknowledge.length} document{toAcknowledge.length > 1 ? "s" : ""} to read and acknowledge.{" "}
          <button type="button" className="link-button" onClick={() => setFilter({ ...filter, view: "TO_ACK" })}>Show them</button>
        </div>
      )}
      {error && <div className="error-message">{error}</div>}

      {showFolder && (
        <form className="panel quality-form" onSubmit={createFolder}>
          <label>Folder name<input value={folderForm.name} onChange={(e) => setFolderForm({ ...folderForm, name: e.target.value })} /></label>
          <label>Inside
            <select value={folderForm.parent_id} onChange={(e) => setFolderForm({ ...folderForm, parent_id: e.target.value })}>
              <option value="">Top level</option>
              {tree.map((f) => <option key={f.id} value={f.id}>{"  ".repeat(f.depth)}{f.name}</option>)}
            </select>
          </label>
          <label className="inline"><input type="checkbox" checked={folderForm.requires_acknowledgement} onChange={(e) => setFolderForm({ ...folderForm, requires_acknowledgement: e.target.checked })} /> Documents in this folder need acknowledgement</label>
          <div className="form-actions full"><button>Add folder</button></div>
        </form>
      )}
      {showNew && <DocumentForm initial={EMPTY_DOCUMENT} folders={tree} people={people} submitLabel="Create document" onSubmit={create} onCancel={() => setShowNew(false)} />}
      {showNew && <p className="moc-hint">After creating the document, open it and issue the first revision with its file.</p>}

      <section className="panel quality-register">
        <div className="quality-filter">
          <input placeholder="Search number, name, revision or file..." value={filter.search} onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
          <select value={filter.folder} onChange={(e) => setFilter({ ...filter, folder: e.target.value })}>
            <option value="ALL">All folders</option>
            {tree.map((f) => <option key={f.id} value={f.id}>{"  ".repeat(f.depth)}{f.name}{f.requires_acknowledgement ? " (acknowledgement)" : ""}</option>)}
          </select>
          <select value={filter.view} onChange={(e) => setFilter({ ...filter, view: e.target.value })}>
            <option value="ACTIVE">Active</option>
            <option value="TO_ACK">To acknowledge</option>
            <option value="EXPIRING">Expiring or expired</option>
            {manager && <option value="ARCHIVED">Archived</option>}
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Document</th><th>Folder</th><th>Revision</th><th>Valid from</th><th>Expires</th><th>Status</th><th>Acknowledged</th></tr></thead>
            <tbody>
              {visible.map((d) => {
                const folder = folderOf(d);
                const needsAck = requiresAcknowledgement(d, folder);
                return (
                  <tr key={d.id} className={d.id === selectedId ? "selected" : ""} style={{ cursor: "pointer" }} onClick={() => select(d.id)}>
                    <td><strong>{d.document_no}</strong><small>{d.title}</small></td>
                    <td>{folder?.name || "—"}</td>
                    <td>{d.current?.revision_no || "—"}</td>
                    <td>{d.current?.valid_from || "—"}</td>
                    <td>{d.current?.expires_on || "—"}</td>
                    <td>{d.status === "ARCHIVED" ? <span className="hazard-flag">Archived</span> : <StateBadge revision={d.current} />}</td>
                    <td>{!needsAck ? "Not required" : !audienceIncludes(d.audience, profile) ? "Not issued to you" : !d.current ? "—" : acknowledgedIds.has(d.current.id) ? "✓ You" : <span className="hazard-flag">Pending</span>}</td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan="7" className="dashboard-empty">{loading ? "Loading..." : "No matching documents."}</td></tr>}
            </tbody>
          </table>
        </div>
        {selected && <DocumentDetail doc={selected} folders={tree} people={people} changes={changes} manager={manager} myAcks={myAcks} onChanged={refresh} onError={setError} />}
      </section>
    </>
  );
}
