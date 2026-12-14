// Document Distribution: controlled documents in folders, issued as revisions
// to an audience (everyone, roles, departments or named people), with read
// acknowledgement where the folder or document requires it.
// The same rules are enforced in supabase/v7_17_documents.sql.

export const MANAGER_ROLES = ["admin", "safety_manager"];
export const AUDIENCE_KINDS = ["ALL", "ROLE", "DEPARTMENT", "USER"];
export const AUDIENCE_LABELS = { ALL: "Everyone", ROLE: "Role", DEPARTMENT: "Department", USER: "Person" };
export const EXPIRY_WARNING_DAYS = 30;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const ALLOWED_FILE_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/png",
  "image/jpeg"
];

const norm = (v) => String(v || "").trim().toLowerCase();

export function isDocumentManager(role) {
  return MANAGER_ROLES.includes(norm(role));
}

// Does this person belong to the document's audience?
export function audienceIncludes(audience, person) {
  if (!person) return false;
  return (audience || []).some((a) => {
    if (a.kind === "ALL") return true;
    if (a.kind === "ROLE") return norm(a.value) === norm(person.role);
    if (a.kind === "DEPARTMENT") return Boolean(person.department) && norm(a.value) === norm(person.department);
    if (a.kind === "USER") return a.value === person.id;
    return false;
  });
}

export function describeAudience(audience, peopleById = {}) {
  if (!audience?.length) return "Nobody yet";
  if (audience.some((a) => a.kind === "ALL")) return "Everyone";
  return audience.map((a) => a.kind === "USER" ? (peopleById[a.value]?.full_name || peopleById[a.value]?.email || "Named person") : `${AUDIENCE_LABELS[a.kind]}: ${a.value}`).join(", ");
}

const day = (d) => {
  if (!d) return null;
  const t = new Date(`${String(d).slice(0, 10)}T00:00:00Z`).getTime();
  return Number.isNaN(t) ? null : t;
};

// valid | not_yet | expiring | expired
export function revisionState(revision, today = new Date().toISOString().slice(0, 10)) {
  if (!revision) return "none";
  const now = day(today);
  const from = day(revision.valid_from);
  const until = day(revision.expires_on);
  if (from !== null && now < from) return "not_yet";
  if (until !== null && now > until) return "expired";
  if (until !== null && (until - now) / 86400000 <= EXPIRY_WARNING_DAYS) return "expiring";
  return "valid";
}

export const STATE_LABELS = { valid: "Valid", not_yet: "Not yet valid", expiring: "Expires soon", expired: "Expired", none: "No file" };

export function requiresAcknowledgement(document, folder) {
  return Boolean(document?.requires_acknowledgement || folder?.requires_acknowledgement);
}

// Problems with a new revision before it is uploaded.
export function revisionProblems(form, file) {
  const problems = [];
  if (!String(form?.revision_no || "").trim()) problems.push("Enter the revision number.");
  if (!file) problems.push("Choose the document file.");
  else {
    if (file.size > MAX_FILE_BYTES) problems.push("The file is larger than 50 MB.");
    if (file.type && !ALLOWED_FILE_TYPES.includes(file.type)) problems.push("Use a PDF, Word, Excel, PowerPoint or image file.");
  }
  if (!form?.valid_from) problems.push("Enter the date the revision is valid from.");
  if (form?.expires_on && form?.valid_from && day(form.expires_on) < day(form.valid_from)) problems.push("The expiry date is before the valid-from date.");
  return problems;
}

export function documentProblems(form) {
  const problems = [];
  if (!String(form?.title || "").trim()) problems.push("Enter the document name.");
  if (!form?.folder_id) problems.push("Choose a folder.");
  if (!form?.audience?.length) problems.push("Choose who receives the document.");
  return problems;
}

// Acknowledgement progress for one revision.
// recipients: people in the audience; acknowledgements: rows for this revision.
export function acknowledgementProgress(recipients, acknowledgements) {
  const done = new Set((acknowledgements || []).map((a) => a.user_id));
  const list = (recipients || []).map((p) => ({ ...p, acknowledged: done.has(p.id) }));
  const acknowledged = list.filter((p) => p.acknowledged).length;
  return { total: list.length, acknowledged, outstanding: list.length - acknowledged, people: list };
}

// Folder tree as a flat, ordered list with depth, e.g. for a select box.
export function folderTree(folders) {
  const byParent = new Map();
  for (const f of folders || []) {
    const key = f.parent_id || null;
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(f);
  }
  for (const list of byParent.values()) list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name)));
  const out = [];
  const seen = new Set();
  const walk = (parent, depth, path) => {
    for (const f of byParent.get(parent) || []) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      const fullPath = path ? `${path} / ${f.name}` : f.name;
      out.push({ ...f, depth, path: fullPath });
      walk(f.id, depth + 1, fullPath);
    }
  };
  walk(null, 0, "");
  return out;
}

// Starting folders, following the structure used in iQSMS.
export const DEFAULT_FOLDERS = [
  ["00. Company Licences and Certificates", false],
  ["01. Company Policies", true],
  ["02. Organisation Chart", true],
  ["03. KPI and SPI", false],
  ["04. Internal Controlled Documents", false],
  ["05. Controlled Supplier List and Status", false],
  ["06. Minutes of Meeting", false],
  ["07. Safety and Quality Promotion", false],
  ["08. Laws, Regulations and Other Requirements", true],
  ["09. Training Records", false],
  ["10. QA Training", false]
];
