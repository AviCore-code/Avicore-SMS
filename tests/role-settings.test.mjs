import test from "node:test";
import assert from "node:assert/strict";
import {
  ROLE_DEFINITIONS, MODULES, canAccessModule, buildAccessMatrix, accessChanges, lockReason,
  defaultAccess, userProblems, summarizeUsers
} from "../src/domain/roleSettings.js";
import { ROLES, ROUTE_ROLES } from "../src/domain/accessControl.js";

test("every role has a definition and every module key exists in ROUTE_ROLES", () => {
  assert.deepEqual(ROLE_DEFINITIONS.map((d) => d.role).sort(), [...ROLES].sort());
  for (const m of MODULES) assert.ok(Array.isArray(ROUTE_ROLES[m.key]), m.key);
});

test("without settings, access matches the built-in defaults", () => {
  assert.equal(canAccessModule("viewer", "createReport"), false);
  assert.equal(canAccessModule("reporter", "createReport"), true);
  assert.equal(canAccessModule("reporter", "review"), false);
  assert.equal(canAccessModule("GATE_KEEPER", "review"), true);
  assert.equal(canAccessModule("unknown-role", "reports"), false);
  assert.equal(canAccessModule("unknown-role", "dashboard"), true);
});

test("stored settings open or close a module for a role", () => {
  const rows = [
    { role: "reporter", module: "losa", allowed: false },
    { role: "viewer", module: "capa", allowed: true }
  ];
  assert.equal(canAccessModule("reporter", "losa", rows), false);
  assert.equal(canAccessModule("viewer", "capa", rows), true);
  assert.equal(canAccessModule("investigator", "losa", rows), true);
});

test("locked cells ignore stored settings", () => {
  const rows = [
    { role: "admin", module: "moc", allowed: false },
    { role: "reporter", module: "dashboard", allowed: false },
    { role: "safety_manager", module: "administration", allowed: true }
  ];
  assert.equal(canAccessModule("admin", "moc", rows), true);
  assert.equal(canAccessModule("reporter", "dashboard", rows), true);
  assert.equal(canAccessModule("safety_manager", "administration", rows), false);
  assert.ok(lockReason("admin", "moc"));
  assert.ok(lockReason("viewer", "administration"));
  assert.equal(lockReason("viewer", "capa"), "");
});

test("accessChanges lists only editable cells and flags defaults", () => {
  const matrix = buildAccessMatrix([{ role: "viewer", module: "capa", allowed: true }]);
  const changes = accessChanges(matrix);
  assert.ok(changes.every((c) => !lockReason(c.role, c.module)));
  const cell = changes.find((c) => c.role === "viewer" && c.module === "capa");
  assert.equal(cell.allowed, true);
  assert.equal(cell.isDefault, false);
  assert.equal(changes.find((c) => c.role === "reporter" && c.module === "createReport").isDefault, true);
  assert.equal(defaultAccess("viewer", "capa"), false);
});

test("user form checks", () => {
  const ok = { full_name: "A Person", email: "a@b.co", role: "reporter", staff_category: "FLIGHT", password: "longenough" };
  assert.deepEqual(userProblems(ok, { isNew: true }), []);
  assert.equal(userProblems({ ...ok, password: "short" }, { isNew: true }).length, 1);
  assert.deepEqual(userProblems({ ...ok, password: "" }, { isNew: false }), []);
  assert.equal(userProblems({ ...ok, email: "nope", role: "pilot", staff_category: "X" }).length, 3);
});

test("user summary counts active people by role and category", () => {
  const s = summarizeUsers([
    { role: "ADMIN", is_active: true, staff_category: "MANAGEMENT" },
    { role: "reporter", is_active: true, staff_category: "FLIGHT" },
    { role: "reporter", is_active: true },
    { role: "viewer", is_active: false, staff_category: "GROUND" }
  ]);
  assert.equal(s.total, 4);
  assert.equal(s.active, 3);
  assert.equal(s.admins, 1);
  assert.equal(s.byRole.reporter, 2);
  assert.equal(s.byCategory.FLIGHT, 1);
  assert.equal(s.byCategory.GROUND, 0);
  assert.equal(s.uncategorised, 1);
});
