// Role settings: what each role is responsible for, which modules it can open, and
// the staff categories / positions people are assigned to. Modelled on the role and
// user-group set-up of the operator's previous system (iQSMS), in AviCore's own terms.
//
// The role decides two things:
//  1. which modules appear in the menu and can be opened (this file + table role_module_access,
//     which an admin can change on the Users & Roles page), and
//  2. what a person may change inside a module (database rules, which do not change here).
import { ROLES, ROUTE_ROLES, normalizeRole } from "./accessControl.js";

export const ROLE_DEFINITIONS = Object.freeze([
  {
    role: "admin",
    label: "System Administrator",
    equivalent: "System Administrator",
    responsibilities: [
      "Creates user accounts, sets each person's role, department and staff category",
      "Decides which modules each role can open",
      "Maintains system settings and reviews the audit log",
      "Has every right of the Safety Manager"
    ]
  },
  {
    role: "safety_manager",
    label: "Safety Manager",
    equivalent: "Administrator of the Reporting, Quality, Risk Management, MOC and Document modules",
    responsibilities: [
      "Oversees the whole SMS: reports, investigations, audits, risk and change",
      "Approves risk assessments, changes and investigation results",
      "Plans audits, raises findings and accepts corrective action plans",
      "Issues controlled documents and reads LOSA programme results"
    ]
  },
  {
    role: "gate_keeper",
    label: "Gate Keeper",
    equivalent: "Administrator Reporting Module / Report allocation",
    responsibilities: [
      "Screens every new safety report and classifies it",
      "Allocates reports to risk evaluators, CAAT responsible and readers",
      "Decides whether a report is reportable to CAAT",
      "Maintains the Risk Register together with the Safety Manager"
    ]
  },
  {
    role: "investigator",
    label: "Investigator",
    equivalent: "Investigator (investigation module)",
    responsibilities: [
      "Leads investigations assigned to them and records contributing factors",
      "Confirms threat and error findings and proposes recommendations",
      "Records how bow tie barriers performed in an event",
      "Records LOSA observations"
    ]
  },
  {
    role: "action_owner",
    label: "Action Owner / Responsible",
    equivalent: "Responsible / Auditee / Risk Responsible",
    responsibilities: [
      "Carries out corrective actions, mitigations and change tasks assigned to them",
      "Answers audit findings for their area",
      "Rates the controls and barriers they own",
      "Submits safety reports"
    ]
  },
  {
    role: "reporter",
    label: "Staff (Reporter)",
    equivalent: "Reporter",
    responsibilities: [
      "Submits safety reports, hazard reports and improvement suggestions",
      "Records LOSA observations when trained as an observer",
      "Acts on items assigned to them (tasks, controls, findings)",
      "Reads documents sent to them and confirms reading"
    ]
  },
  {
    role: "viewer",
    label: "Viewer (read only)",
    equivalent: "Report Reader / Statistics",
    responsibilities: [
      "Reads the modules opened to this role",
      "Cannot submit or change anything"
    ]
  }
]);

export const ROLE_LABELS = Object.freeze(Object.fromEntries(ROLE_DEFINITIONS.map((d) => [d.role, d.label])));

// Staff categories, after the iQSMS user groups (Flight Operations, Ground Operations, ...).
export const STAFF_CATEGORIES = Object.freeze([
  { value: "FLIGHT", label: "Flight staff", hint: "Pilots, flight operations, crew training" },
  { value: "GROUND", label: "Ground staff", hint: "Ground operations, check-in, AVSEC, facilities" },
  { value: "ENGINEERING", label: "Engineering & maintenance", hint: "Engineers, technicians, stores, sheet metal and GSE" },
  { value: "MANAGEMENT", label: "Management / post holder", hint: "Accountable manager, heads of department, nominated persons" },
  { value: "SAFETY_QUALITY", label: "Safety & quality", hint: "Safety office, compliance monitoring, auditors" },
  { value: "OFFICE", label: "Office & support", hint: "Commercial, finance, HR, IT, logistics" },
  { value: "EXTERNAL", label: "External / contractor", hint: "Contractors, customer or authority staff" }
]);

export const STAFF_CATEGORY_LABELS = Object.freeze(Object.fromEntries(STAFF_CATEGORIES.map((c) => [c.value, c.label])));

export const POSITION_SUGGESTIONS = Object.freeze([
  "Accountable Manager", "Head of Flight Operations", "Head of Training", "Head of Ground Operations",
  "Continuing Airworthiness Manager", "Maintenance Manager", "Safety Manager", "Compliance Monitoring Manager",
  "Flight Safety Officer", "Pilot-in-command", "Co-pilot", "Training Captain", "Company Check Airman",
  "Flight Operations Officer", "Ground Operations Officer", "Check-in Officer", "Shift Supervisor",
  "AVSEC Officer", "Licensed Engineer", "Technician", "Stores / Logistics Officer", "Facilities Officer",
  "Administration Officer", "IT Officer", "Auditor"
]);

// Modules shown in the access table, in menu order.
export const MODULES = Object.freeze([
  { key: "dashboard", label: "User Dashboard", group: "Workspace" },
  { key: "notifications", label: "My work / Notifications", group: "Workspace" },
  { key: "createReport", label: "Enter Report", group: "Reporting Module" },
  { key: "reports", label: "Process Reports", group: "Reporting Module" },
  { key: "review", label: "Gate Keeper Review", group: "Reporting Module" },
  { key: "investigation", label: "Investigation", group: "Investigation Module" },
  { key: "losa", label: "LOSA Observations", group: "Investigation Module" },
  { key: "capa", label: "Corrective Actions (CAPA)", group: "Risk Management" },
  { key: "hazardLog", label: "Risk Register", group: "Risk Management" },
  { key: "riskAssessment", label: "Risk Assessment", group: "Risk Management" },
  { key: "bowtie", label: "Bow Tie Analysis", group: "Risk Management" },
  { key: "moc", label: "Management of Change", group: "Risk Management" },
  { key: "documents", label: "Documents", group: "Document Distribution" },
  { key: "quality", label: "Audits & Findings", group: "Quality Module" },
  { key: "administration", label: "Users & Roles, Audit Log, Settings", group: "Administration" },
  { key: "about", label: "About AviCore SMS", group: "Support" }
]);

const MODULE_KEYS = new Set(MODULES.map((m) => m.key));

// Modules every role always keeps (the home page, a person's own work, help).
export const ALWAYS_OPEN = Object.freeze(["dashboard", "notifications", "about"]);

// Returns a reason when a role/module cell cannot be changed, otherwise "".
export function lockReason(role, moduleKey) {
  const r = normalizeRole(role);
  if (ALWAYS_OPEN.includes(moduleKey)) return "Always open to everyone";
  if (r === "admin") return "The administrator always has every module";
  if (moduleKey === "administration") return "Only the administrator manages users and settings";
  return "";
}

export function defaultAccess(role, moduleKey) {
  const allowed = ROUTE_ROLES[moduleKey];
  return Array.isArray(allowed) ? allowed.includes(normalizeRole(role)) : false;
}

// rows: [{ role, module, allowed }] from role_module_access. Locked cells ignore rows.
export function canAccessModule(role, moduleKey, rows = []) {
  const r = normalizeRole(role);
  if (!ROLES.includes(r)) return ALWAYS_OPEN.includes(moduleKey);
  if (ALWAYS_OPEN.includes(moduleKey)) return true;
  if (r === "admin") return true;
  if (moduleKey === "administration") return false;
  const row = (rows || []).find((x) => normalizeRole(x.role) === r && x.module === moduleKey);
  return row ? row.allowed === true : defaultAccess(r, moduleKey);
}

export function buildAccessMatrix(rows = []) {
  return Object.fromEntries(ROLES.map((role) => [
    role,
    Object.fromEntries(MODULES.map((m) => [m.key, canAccessModule(role, m.key, rows)]))
  ]));
}

// Only the cells that differ from the built-in default are stored.
export function accessChanges(matrix) {
  const out = [];
  for (const role of ROLES) {
    for (const m of MODULES) {
      if (lockReason(role, m.key)) continue;
      const allowed = Boolean(matrix?.[role]?.[m.key]);
      out.push({ role, module: m.key, allowed, isDefault: allowed === defaultAccess(role, m.key) });
    }
  }
  return out;
}

export function isKnownModule(key) {
  return MODULE_KEYS.has(key);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function userProblems(form, { isNew } = {}) {
  const problems = [];
  if (!String(form.full_name || "").trim()) problems.push("Enter the person's name.");
  if (!EMAIL.test(String(form.email || "").trim())) problems.push("Enter a valid email address (used to sign in).");
  if (!ROLES.includes(normalizeRole(form.role))) problems.push("Choose a role.");
  if (form.staff_category && !STAFF_CATEGORY_LABELS[form.staff_category]) problems.push("Choose a staff category from the list.");
  const pw = String(form.password || "");
  if (isNew && pw.length < 8) problems.push("A new account needs a starting password of at least 8 characters.");
  if (!isNew && pw && pw.length < 8) problems.push("A new password needs at least 8 characters.");
  return problems;
}

export function summarizeUsers(users = []) {
  const active = users.filter((u) => u.is_active !== false);
  const byRole = Object.fromEntries(ROLES.map((r) => [r, active.filter((u) => normalizeRole(u.role) === r).length]));
  const byCategory = Object.fromEntries(STAFF_CATEGORIES.map((c) => [c.value, active.filter((u) => u.staff_category === c.value).length]));
  return {
    total: users.length,
    active: active.length,
    inactive: users.length - active.length,
    admins: byRole.admin,
    uncategorised: active.filter((u) => !u.staff_category).length,
    byRole,
    byCategory
  };
}
