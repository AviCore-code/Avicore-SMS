import test from "node:test";
import assert from "node:assert/strict";
import {
  barrierHealth, barrierPerformance, canBowtieTransition, canRecordBarrierEvent, checkBarrierAssessment,
  checkBowtieTransition, completenessIssues, isReviewDue, weakLines
} from "../src/domain/bowtie.js";

const bowtie = (status, extra = {}) => ({ status, hazard: "Helideck operations", top_event: "Loss of control on helideck", owner_id: "o1", review_date: "2027-12-01", ...extra });
const threats = [{ id: "t1", description: "Excessive deck motion" }];
const consequences = [{ id: "c1", description: "Rollover" }];
const pb = (extra = {}) => ({ id: "b1", side: "PREVENTIVE", threat_id: "t1", effectiveness: "EFFECTIVE", owner_id: "bo", ...extra });
const rb = (extra = {}) => ({ id: "b2", side: "RECOVERY", consequence_id: "c1", effectiveness: "EFFECTIVE", ...extra });
const SM = "safety_manager";

test("transitions", () => {
  assert.equal(canBowtieTransition("DRAFT", "ACTIVE"), true);
  assert.equal(canBowtieTransition("ARCHIVED", "ACTIVE"), false);
});

test("completeness: every threat and consequence needs a barrier", () => {
  assert.deepEqual(completenessIssues(bowtie("DRAFT"), { threats, consequences, barriers: [pb(), rb()] }), []);
  const issues = completenessIssues(bowtie("DRAFT", { top_event: "" }), { threats, consequences, barriers: [pb()] });
  assert.equal(issues.length, 2);
  assert.match(issues[1], /no recovery barrier/);
  assert.match(completenessIssues(bowtie("DRAFT"), { threats: [], consequences, barriers: [rb()] })[0], /threat/);
});

test("activating needs a complete diagram, owner and review date; others need a reason", () => {
  const full = { threats, consequences, barriers: [pb(), rb()], role: SM };
  assert.equal(checkBowtieTransition({ ...full, bowtie: bowtie("DRAFT"), to: "ACTIVE" }).allowed, true);
  assert.equal(checkBowtieTransition({ ...full, barriers: [pb()], bowtie: bowtie("DRAFT"), to: "ACTIVE" }).allowed, false);
  assert.equal(checkBowtieTransition({ ...full, bowtie: bowtie("DRAFT", { owner_id: null }), to: "ACTIVE" }).allowed, false);
  assert.equal(checkBowtieTransition({ ...full, bowtie: bowtie("DRAFT", { review_date: null }), to: "ACTIVE" }).allowed, false);
  assert.equal(checkBowtieTransition({ ...full, bowtie: bowtie("DRAFT", { review_date: null }), to: "ACTIVE", input: { review_date: "2027-01-01" } }).allowed, true);
  assert.equal(checkBowtieTransition({ ...full, role: "investigator", bowtie: bowtie("DRAFT"), to: "ACTIVE" }).allowed, false);
  assert.equal(checkBowtieTransition({ ...full, bowtie: bowtie("ACTIVE"), to: "DRAFT" }).allowed, false);
  assert.equal(checkBowtieTransition({ ...full, bowtie: bowtie("ACTIVE"), to: "DRAFT", input: { comment: "New threat found" } }).allowed, true);
});

test("barrier assessment: owner or manager, on an active bow tie, with evidence", () => {
  const ok = { effectiveness: "PARTIAL", assessment_note: "Audit found gaps" };
  assert.equal(checkBarrierAssessment({ barrier: pb(), bowtie: bowtie("ACTIVE"), role: "viewer", userId: "bo", input: ok }).allowed, true);
  assert.equal(checkBarrierAssessment({ barrier: pb(), bowtie: bowtie("ACTIVE"), role: "viewer", userId: "x", input: ok }).allowed, false);
  assert.equal(checkBarrierAssessment({ barrier: pb(), bowtie: bowtie("DRAFT"), role: SM, userId: "sm", input: ok }).allowed, false);
  assert.equal(checkBarrierAssessment({ barrier: pb(), bowtie: bowtie("ACTIVE"), role: SM, userId: "sm", input: { effectiveness: "EFFECTIVE" } }).allowed, false);
  assert.equal(checkBarrierAssessment({ barrier: pb(), bowtie: bowtie("ACTIVE"), role: SM, userId: "sm", input: { effectiveness: "NOT_ASSESSED", assessment_note: "x" } }).allowed, false);
});

test("performance and health from recorded events", () => {
  const events = [{ outcome: "WORKED" }, { outcome: "FAILED" }, { outcome: "FAILED" }];
  assert.deepEqual(barrierPerformance(events), { worked: 1, failed: 2, total: 3, failureRate: 2 / 3 });
  assert.equal(barrierHealth(pb(), events).level, "DEGRADED");
  assert.equal(barrierHealth(pb(), [{ outcome: "FAILED" }]).level, "WEAK");
  assert.equal(barrierHealth(pb({ effectiveness: "INEFFECTIVE" }), []).level, "DEGRADED");
  assert.equal(barrierHealth(pb({ effectiveness: "NOT_ASSESSED" }), []).level, "UNKNOWN");
  assert.equal(barrierHealth(pb(), [{ outcome: "WORKED" }]).level, "HEALTHY");
});

test("weak lines are threats or consequences with no healthy barrier", () => {
  const barriers = [pb({ effectiveness: "PARTIAL" }), rb()];
  assert.deepEqual(weakLines({ threats, consequences, barriers }), ["t1"]);
  assert.deepEqual(weakLines({ threats, consequences, barriers: [pb(), rb()] }), []);
});

test("event recording roles and review due", () => {
  assert.equal(canRecordBarrierEvent("investigator"), true);
  assert.equal(canRecordBarrierEvent("reporter"), false);
  assert.equal(isReviewDue(bowtie("ACTIVE", { review_date: "2027-01-01" }), new Date("2027-02-01")), true);
  assert.equal(isReviewDue(bowtie("DRAFT", { review_date: "2027-01-01" }), new Date("2027-02-01")), false);
});
