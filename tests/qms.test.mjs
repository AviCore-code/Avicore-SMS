import test from "node:test";
import assert from "node:assert/strict";
import {
  assertFindingTransition, canAuditTransition, canCloseAudit, canFindingTransition,
  capSubmissionDueDate, checkFindingAction, daysUntilDue, defaultFindingDueDate, isCapOverdue, isFindingOverdue
} from "../src/domain/qms.js";

const AUDITEE = "user-auditee";
const finding = (state, extra = {}) => ({ id: "f1", state, auditee_id: AUDITEE, ...extra });

test("finding happy path OPEN -> CLOSED is allowed", () => {
  const path = ["OPEN", "CAP_SUBMITTED", "CAP_ACCEPTED", "IMPLEMENTED", "CLOSED"];
  for (let i = 0; i < path.length - 1; i += 1) assert.equal(canFindingTransition(path[i], path[i + 1]), true);
});

test("finding send-back paths are allowed, skips and reopening are not", () => {
  assert.equal(canFindingTransition("CAP_SUBMITTED", "OPEN"), true);
  assert.equal(canFindingTransition("IMPLEMENTED", "CAP_ACCEPTED"), true);
  assert.throws(() => assertFindingTransition("OPEN", "CLOSED"), /Invalid finding transition/);
  assert.throws(() => assertFindingTransition("CAP_SUBMITTED", "IMPLEMENTED"), /Invalid finding transition/);
  assert.throws(() => assertFindingTransition("CLOSED", "OPEN"), /Invalid finding transition/);
  assert.throws(() => assertFindingTransition("BOGUS", "OPEN"), /Unknown finding state/);
});

test("only the assigned auditee or an auditor may submit a CAP, and it needs content", () => {
  const input = { root_cause: "No procedure", corrective_action_plan: "Write SOP" };
  assert.equal(checkFindingAction({ role: "action_owner", userId: AUDITEE, finding: finding("OPEN"), to: "CAP_SUBMITTED", input }).allowed, true);
  assert.equal(checkFindingAction({ role: "action_owner", userId: "someone-else", finding: finding("OPEN"), to: "CAP_SUBMITTED", input }).allowed, false);
  assert.equal(checkFindingAction({ role: "safety_manager", userId: "sm", finding: finding("OPEN"), to: "CAP_SUBMITTED", input }).allowed, true);
  assert.equal(checkFindingAction({ role: "action_owner", userId: AUDITEE, finding: finding("OPEN"), to: "CAP_SUBMITTED", input: { root_cause: " " } }).allowed, false);
});

test("auditee cannot accept their own CAP or close the finding", () => {
  assert.equal(checkFindingAction({ role: "action_owner", userId: AUDITEE, finding: finding("CAP_SUBMITTED"), to: "CAP_ACCEPTED" }).allowed, false);
  assert.equal(checkFindingAction({ role: "action_owner", userId: AUDITEE, finding: finding("IMPLEMENTED"), to: "CLOSED", input: { verification_note: "ok" } }).allowed, false);
  assert.equal(checkFindingAction({ role: "admin", userId: "a", finding: finding("CAP_SUBMITTED"), to: "CAP_ACCEPTED" }).allowed, true);
});

test("send-back and close require a recorded reason or evidence", () => {
  assert.equal(checkFindingAction({ role: "admin", userId: "a", finding: finding("CAP_SUBMITTED"), to: "OPEN" }).allowed, false);
  assert.equal(checkFindingAction({ role: "admin", userId: "a", finding: finding("CAP_SUBMITTED"), to: "OPEN", input: { auditor_comment: "Root cause too shallow" } }).allowed, true);
  assert.equal(checkFindingAction({ role: "admin", userId: "a", finding: finding("IMPLEMENTED"), to: "CLOSED" }).allowed, false);
  assert.equal(checkFindingAction({ role: "admin", userId: "a", finding: finding("IMPLEMENTED"), to: "CLOSED", input: { verification_note: "Sighted SOP rev 2" } }).allowed, true);
  assert.equal(checkFindingAction({ role: "action_owner", userId: AUDITEE, finding: finding("CAP_ACCEPTED"), to: "IMPLEMENTED" }).allowed, false);
});

test("default due dates follow finding level", () => {
  assert.equal(defaultFindingDueDate(1, "2026-01-01"), "2026-01-31");
  assert.equal(defaultFindingDueDate(2, "2026-01-01"), "2026-02-15");
  assert.equal(defaultFindingDueDate(3, "2026-01-01"), "2026-03-02");
  assert.throws(() => defaultFindingDueDate(4, "2026-01-01"), RangeError);
});

test("CAP must be submitted within the CAP period for the level", () => {
  const raised = { level: 1, state: "OPEN", created_at: "2026-02-01T08:00:00" };
  assert.equal(capSubmissionDueDate(raised), "2026-02-04");
  assert.equal(capSubmissionDueDate({ ...raised, level: 2 }), "2026-03-03");
  assert.equal(isCapOverdue(raised, new Date("2026-02-04T12:00:00")), false);
  assert.equal(isCapOverdue(raised, new Date("2026-02-05T00:30:00")), true);
  assert.equal(isCapOverdue({ ...raised, state: "CAP_SUBMITTED" }, new Date("2026-03-01T00:00:00")), false);
});

test("overdue and days-left ignore closed findings", () => {
  const now = new Date("2026-02-10T12:00:00");
  assert.equal(isFindingOverdue(finding("OPEN", { due_date: "2026-02-09" }), now), true);
  assert.equal(isFindingOverdue(finding("OPEN", { due_date: "2026-02-10" }), now), false);
  assert.equal(isFindingOverdue(finding("CLOSED", { due_date: "2026-01-01" }), now), false);
  assert.equal(daysUntilDue(finding("OPEN", { due_date: "2026-02-15" }), now), 5);
});

test("audit lifecycle and closure gate", () => {
  assert.equal(canAuditTransition("PLANNED", "IN_PROGRESS"), true);
  assert.equal(canAuditTransition("PLANNED", "CLOSED"), false);
  const audit = { id: "a1", status: "REPORTED" };
  assert.equal(canCloseAudit(audit, [{ audit_id: "a1", state: "CLOSED" }, { audit_id: "other", state: "OPEN" }]), true);
  assert.equal(canCloseAudit(audit, [{ audit_id: "a1", state: "IMPLEMENTED" }]), false);
  assert.equal(canCloseAudit({ id: "a1", status: "IN_PROGRESS" }, []), false);
});
