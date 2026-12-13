import test from "node:test";
import assert from "node:assert/strict";
import { areAllCapaActionsComplete, assertTransition, canTransition } from "../src/domain/workflow.js";

test("happy-path safety workflow is allowed", () => {
  const path = ["GATEKEEPER_REVIEW", "INVESTIGATION", "CAPA", "EFFECTIVENESS_CHECK", "CLOSED"];
  for (let index = 0; index < path.length - 1; index += 1) {
    assert.equal(canTransition(path[index], path[index + 1]), true);
    assert.doesNotThrow(() => assertTransition(path[index], path[index + 1]));
  }
});

test("rejection and ineffective CAPA paths are allowed", () => {
  assert.equal(canTransition("GATEKEEPER_REVIEW", "CLOSED"), true);
  assert.equal(canTransition("EFFECTIVENESS_CHECK", "CAPA"), true);
});

test("workflow cannot skip assurance gates or reopen a closed report", () => {
  assert.throws(() => assertTransition("GATEKEEPER_REVIEW", "CAPA"), /Invalid workflow transition/);
  assert.throws(() => assertTransition("INVESTIGATION", "CLOSED"), /Invalid workflow transition/);
  assert.throws(() => assertTransition("CLOSED", "INVESTIGATION"), /Invalid workflow transition/);
  assert.throws(() => assertTransition("UNKNOWN", "CLOSED"), /Unknown workflow status/);
});

test("CAPA effectiveness gate requires at least one completed action", () => {
  assert.equal(areAllCapaActionsComplete([]), false);
  assert.equal(areAllCapaActionsComplete([{ status: "OPEN" }]), false);
  assert.equal(areAllCapaActionsComplete([{ status: "COMPLETED" }]), true);
  assert.equal(areAllCapaActionsComplete([{ status: "COMPLETED" }, { status: "IN_PROGRESS" }]), false);
});
