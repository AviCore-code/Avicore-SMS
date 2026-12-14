import test from "node:test";
import assert from "node:assert/strict";
import {
  canEditTasks, canMocTransition, checkMocTransition, checkTaskTransition, isChangeOverdue,
  isTaskOverdue, riskAssessmentState, templateTasks
} from "../src/domain/moc.js";

const OWNER = "owner-1";
const APPROVER = "approver-1";
const change = (status, extra = {}) => ({
  status, title: "New base at Songkhla", description: "Open a second base", reason: "Customer contract",
  owner_id: OWNER, approver_id: APPROVER, planned_date: "2027-03-01", safety_impact: true, created_by: "x", ...extra
});
const task = (status, extra = {}) => ({ id: "t", status, assignee_id: "worker-1", ...extra });
const SM = { role: "safety_manager", userId: "sm" };

test("workflow transitions", () => {
  assert.equal(canMocTransition("DRAFT", "RISK_ASSESSMENT"), true);
  assert.equal(canMocTransition("DRAFT", "IMPLEMENTATION"), false);
  assert.equal(canMocTransition("CLOSED", "IMPLEMENTATION"), false);
});

test("templates give a starting checklist per change type", () => {
  assert.ok(templateTasks("TECHNICAL").length >= 3);
  assert.ok(templateTasks("TECHNICAL").every((t) => t.title && t.department));
  assert.deepEqual(templateTasks("UNKNOWN"), []);
});

test("draft needs the change defined before risk assessment", () => {
  const go = (c) => checkMocTransition({ ...SM, change: c, tasks: [], assessments: [], to: "RISK_ASSESSMENT" });
  assert.equal(go(change("DRAFT", { reason: "" })).allowed, false);
  assert.equal(go(change("DRAFT", { owner_id: null })).allowed, false);
  assert.equal(go(change("DRAFT", { planned_date: null })).allowed, false);
  assert.equal(go(change("DRAFT")).allowed, true);
  assert.equal(checkMocTransition({ role: "reporter", userId: OWNER, change: change("DRAFT"), to: "RISK_ASSESSMENT" }).allowed, false);
});

test("approval needs an approved risk assessment or a justified no-impact decision", () => {
  assert.equal(riskAssessmentState(change("RISK_ASSESSMENT", { safety_impact: null }), []).ready, false);
  assert.equal(riskAssessmentState(change("RISK_ASSESSMENT"), []).ready, false);
  assert.equal(riskAssessmentState(change("RISK_ASSESSMENT"), [{ status: "APPROVED" }, { status: "MITIGATION" }]).ready, false);
  assert.equal(riskAssessmentState(change("RISK_ASSESSMENT"), [{ status: "APPROVED" }]).ready, true);
  assert.equal(riskAssessmentState(change("RISK_ASSESSMENT", { safety_impact: false }), []).ready, false);
  assert.equal(riskAssessmentState(change("RISK_ASSESSMENT", { safety_impact: false, no_impact_justification: "Paperwork only" }), []).ready, true);

  const go = (c, tasks, assessments) => checkMocTransition({ ...SM, change: c, tasks, assessments, to: "PENDING_APPROVAL" });
  assert.equal(go(change("RISK_ASSESSMENT"), [task("OPEN")], [{ status: "APPROVED" }]).allowed, true);
  assert.equal(go(change("RISK_ASSESSMENT"), [], [{ status: "APPROVED" }]).allowed, false);
  assert.equal(go(change("RISK_ASSESSMENT", { approver_id: null }), [task("OPEN")], [{ status: "APPROVED" }]).allowed, false);
});

test("only the designated approver (or admin) decides", () => {
  const decide = (role, userId, to, input = {}) => checkMocTransition({ role, userId, change: change("PENDING_APPROVAL"), tasks: [task("OPEN")], assessments: [], to, input });
  assert.equal(decide("viewer", APPROVER, "IMPLEMENTATION").allowed, true);
  assert.equal(decide("safety_manager", "sm", "IMPLEMENTATION").allowed, false);
  assert.equal(decide("admin", "a", "IMPLEMENTATION").allowed, true);
  assert.equal(decide("viewer", APPROVER, "REJECTED").allowed, false);
  assert.equal(decide("viewer", APPROVER, "REJECTED", { comment: "Not justified" }).allowed, true);
  assert.equal(decide("viewer", APPROVER, "RISK_ASSESSMENT", { comment: "Assess fatigue" }).allowed, true);
});

test("implementation completes when all tasks are closed; close needs a review", () => {
  const go = (role, userId, tasks) => checkMocTransition({ role, userId, change: change("IMPLEMENTATION"), tasks, to: "POST_REVIEW" });
  assert.equal(go("viewer", OWNER, [task("DONE"), task("OPEN")]).allowed, false);
  assert.equal(go("viewer", OWNER, [task("DONE"), task("NOT_APPLICABLE")]).allowed, true);
  assert.equal(go("viewer", "someone", [task("DONE")]).allowed, false);
  assert.equal(checkMocTransition({ ...SM, change: change("POST_REVIEW"), to: "CLOSED" }).allowed, false);
  assert.equal(checkMocTransition({ ...SM, change: change("POST_REVIEW"), to: "CLOSED", input: { effectiveness_note: "Effective, no new hazards" } }).allowed, true);
  assert.equal(checkMocTransition({ ...SM, change: change("POST_REVIEW"), to: "IMPLEMENTATION" }).allowed, false);
});

test("task completion rules", () => {
  const c = change("IMPLEMENTATION");
  assert.equal(checkTaskTransition({ task: task("OPEN"), change: c, to: "DONE", role: "viewer", userId: "worker-1", input: { completion_note: "Done" } }).allowed, true);
  assert.equal(checkTaskTransition({ task: task("OPEN"), change: c, to: "DONE", role: "viewer", userId: "worker-1" }).allowed, false);
  assert.equal(checkTaskTransition({ task: task("OPEN"), change: c, to: "NOT_APPLICABLE", role: "viewer", userId: "worker-1", input: { completion_note: "n/a" } }).allowed, false);
  assert.equal(checkTaskTransition({ task: task("OPEN"), change: c, to: "NOT_APPLICABLE", role: "viewer", userId: OWNER, input: { completion_note: "n/a" } }).allowed, true);
  assert.equal(checkTaskTransition({ task: task("OPEN"), change: change("RISK_ASSESSMENT"), to: "DONE", ...SM, input: { completion_note: "x" } }).allowed, false);
  assert.equal(checkTaskTransition({ task: task("DONE"), change: c, to: "OPEN", role: "viewer", userId: OWNER }).allowed, true);
});

test("who may edit the checklist", () => {
  assert.equal(canEditTasks(change("DRAFT", { created_by: "me", owner_id: null }), "reporter", "me"), true);
  assert.equal(canEditTasks(change("RISK_ASSESSMENT", { created_by: "me" }), "reporter", "me"), false);
  assert.equal(canEditTasks(change("IMPLEMENTATION"), "viewer", OWNER), true);
  assert.equal(canEditTasks(change("PENDING_APPROVAL"), "safety_manager", "sm"), false);
});

test("overdue flags", () => {
  const now = new Date("2027-04-01T12:00:00");
  assert.equal(isChangeOverdue(change("IMPLEMENTATION"), now), true);
  assert.equal(isChangeOverdue(change("CLOSED"), now), false);
  assert.equal(isTaskOverdue(task("OPEN", { due_date: "2027-03-01" }), now), true);
  assert.equal(isTaskOverdue(task("DONE", { due_date: "2027-03-01" }), now), false);
});
