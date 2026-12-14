export const ROLES = Object.freeze([
  "admin", "safety_manager", "gate_keeper", "investigator", "action_owner", "reporter", "viewer"
]);

export const ROUTE_ROLES = Object.freeze({
  dashboard: ROLES,
  createReport: ROLES.filter((role) => role !== "viewer"),
  reports: ROLES,
  review: ["admin", "safety_manager", "gate_keeper"],
  investigation: ["admin", "safety_manager", "investigator"],
  capa: ["admin", "safety_manager", "action_owner"],
  // Everyone reads the risk register and control owners rate their controls; the
  // database (v7.20) limits changes to admin, safety_manager and gate_keeper.
  hazardLog: ROLES,
  // Any staff member except viewers may record a LOSA observation; the database
  // (v7.21) shows each observer only their own, and all to the safety office.
  losa: ROLES.filter((role) => role !== "viewer"),
  // Every user can read the risk register and act on mitigations assigned to them;
  // the database (v7.11) limits changes to managers, risk owners and responsibles.
  riskAssessment: ROLES,
  notifications: ROLES,
  documents: ROLES,
  // Any staff member can be the auditee of a finding; the database (v7.9 RLS) limits
  // each user to the findings assigned to them, and auditor actions to admin/safety_manager.
  quality: ROLES,
  // Anyone may raise a change, own it, approve it or be assigned a checklist task;
  // the database (v7.12) limits each action to the right person.
  moc: ROLES,
  // Everyone reads bow ties and barrier owners rate their barriers; the database (v7.13)
  // limits diagram changes to managers and event recording to managers/investigators.
  bowtie: ROLES,
  training: ROLES,
  knowledge: ROLES,
  published: ROLES,
  administration: ["admin"],
  about: ROLES
});

export function normalizeRole(role) {
  return String(role || "viewer").trim().toLowerCase();
}

export function hasRouteAccess(role, allowedRoles) {
  return allowedRoles.includes(normalizeRole(role));
}
