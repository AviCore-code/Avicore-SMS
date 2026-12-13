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
  hazardLog: ["admin", "safety_manager", "gate_keeper", "investigator", "action_owner"],
  notifications: ROLES,
  documents: ROLES,
  quality: ["admin", "safety_manager", "gate_keeper", "investigator", "action_owner", "viewer"],
  moc: ["admin", "safety_manager", "investigator", "action_owner"],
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
