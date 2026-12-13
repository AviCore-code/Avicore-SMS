import test from "node:test";
import assert from "node:assert/strict";
import { ROUTE_ROLES, hasRouteAccess } from "../src/domain/accessControl.js";

test("viewer can read reports but cannot submit or administer", () => {
  assert.equal(hasRouteAccess("VIEWER", ROUTE_ROLES.reports), true);
  assert.equal(hasRouteAccess("viewer", ROUTE_ROLES.createReport), false);
  assert.equal(hasRouteAccess("viewer", ROUTE_ROLES.administration), false);
});

test("specialist roles are limited to assigned workflow areas", () => {
  assert.equal(hasRouteAccess("gate_keeper", ROUTE_ROLES.review), true);
  assert.equal(hasRouteAccess("gate_keeper", ROUTE_ROLES.investigation), false);
  assert.equal(hasRouteAccess("investigator", ROUTE_ROLES.investigation), true);
  assert.equal(hasRouteAccess("action_owner", ROUTE_ROLES.capa), true);
});

test("admin has access to every protected route group", () => {
  Object.values(ROUTE_ROLES).forEach((roles) => assert.equal(hasRouteAccess("ADMIN", roles), true));
});

test("all signed-in users can open their in-app document reminders", () => {
  assert.equal(hasRouteAccess("viewer", ROUTE_ROLES.notifications), true);
  assert.equal(hasRouteAccess("reporter", ROUTE_ROLES.notifications), true);
});
