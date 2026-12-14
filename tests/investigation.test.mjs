import test from "node:test";
import assert from "node:assert/strict";
import {
  canEditInvestigation, canInvestigationTransition, checkInvestigationTransition,
  checkRecommendationDecision, defaultInvestigationDueDate, dueState, reviewReadinessIssues
} from "../src/domain/investigation.js";

const lead = { id: "lead-1", role: "investigator" };
const other = { id: "other", role: "investigator" };
const manager = { id: "mgr", role: "safety_manager" };

const ready = {
  status: "IN_PROGRESS",
  lead_investigator_id: "lead-1",
  immediate_cause: "Checklist step skipped",
  root_cause: "Checklist layout hides the step",
  factor_categories: ["INFORMATION"]
};

test("status moves only along the workflow", () => {
  assert.equal(canInvestigationTransition("OPEN", "IN_PROGRESS"), true);
  assert.equal(canInvestigationTransition("OPEN", "COMPLETED"), false);
  assert.equal(canInvestigationTransition("PENDING_REVIEW", "IN_PROGRESS"), true);
  assert.equal(canInvestigationTransition("COMPLETED", "IN_PROGRESS"), false);
});

test("only the lead or a manager works the case", () => {
  const open = { ...ready, status: "OPEN" };
  assert.equal(checkInvestigationTransition(open, "IN_PROGRESS", lead).ok, true);
  assert.equal(checkInvestigationTransition(open, "IN_PROGRESS", manager).ok, true);
  assert.equal(checkInvestigationTransition(open, "IN_PROGRESS", other).ok, false);
  assert.equal(canEditInvestigation(ready, lead), true);
  assert.equal(canEditInvestigation(ready, other), false);
  assert.equal(canEditInvestigation({ ...ready, status: "PENDING_REVIEW" }, lead), false);
});

test("review needs causes, factors and a recommendation or a reason", () => {
  assert.deepEqual(reviewReadinessIssues(ready, [{ status: "PROPOSED" }]), []);
  assert.equal(reviewReadinessIssues(ready, []).length, 1);
  assert.deepEqual(reviewReadinessIssues({ ...ready, no_recommendation_reason: "Isolated, already fixed" }, []), []);
  const blank = { status: "IN_PROGRESS", lead_investigator_id: "lead-1" };
  assert.equal(reviewReadinessIssues(blank, []).length, 4);
  assert.equal(checkInvestigationTransition(blank, "PENDING_REVIEW", lead).ok, false);
  assert.equal(checkInvestigationTransition(ready, "PENDING_REVIEW", lead, { recommendations: [{ status: "PROPOSED" }] }).ok, true);
});

test("only a manager reviews; returning needs a comment; completing needs decided recommendations", () => {
  const review = { ...ready, status: "PENDING_REVIEW" };
  assert.equal(checkInvestigationTransition(review, "COMPLETED", lead, { recommendations: [] }).ok, false);
  assert.equal(checkInvestigationTransition(review, "IN_PROGRESS", manager).ok, false);
  assert.equal(checkInvestigationTransition(review, "IN_PROGRESS", manager, { comment: "Check the training records" }).ok, true);
  assert.equal(checkInvestigationTransition(review, "COMPLETED", manager, { recommendations: [{ status: "PROPOSED" }] }).ok, false);
  assert.equal(checkInvestigationTransition(review, "COMPLETED", manager, { recommendations: [{ status: "ACCEPTED" }, { status: "REJECTED" }] }).ok, true);
});

test("accepting a recommendation needs a manager, an owner and a due date", () => {
  const rec = { status: "PROPOSED", owner_id: "owner", due_date: "2026-03-01" };
  assert.equal(checkRecommendationDecision(rec, "ACCEPTED", manager, "PENDING_REVIEW").ok, true);
  assert.equal(checkRecommendationDecision(rec, "ACCEPTED", lead, "PENDING_REVIEW").ok, false);
  assert.equal(checkRecommendationDecision({ ...rec, owner_id: null }, "ACCEPTED", manager, "IN_PROGRESS").ok, false);
  assert.equal(checkRecommendationDecision({ ...rec, due_date: null }, "REJECTED", manager, "IN_PROGRESS").ok, true);
  assert.equal(checkRecommendationDecision({ ...rec, status: "ACCEPTED" }, "REJECTED", manager, "IN_PROGRESS").ok, false);
  assert.equal(checkRecommendationDecision(rec, "ACCEPTED", manager, "COMPLETED").ok, false);
});

test("due-date warnings at 72 and 24 hours", () => {
  const inv = { status: "IN_PROGRESS", due_date: "2026-02-10" };
  assert.equal(dueState(inv, new Date("2026-02-05T12:00:00")), "ok");
  assert.equal(dueState(inv, new Date("2026-02-08T12:00:00")), "due72");
  assert.equal(dueState(inv, new Date("2026-02-10T08:00:00")), "due24");
  assert.equal(dueState(inv, new Date("2026-02-11T00:30:00")), "overdue");
  assert.equal(dueState({ ...inv, status: "COMPLETED" }, new Date("2026-03-01T00:00:00")), "none");
  assert.equal(defaultInvestigationDueDate("2026-01-01"), "2026-01-31");
});
