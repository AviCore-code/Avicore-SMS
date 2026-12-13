import test from "node:test";
import assert from "node:assert/strict";
import {
  canAssessmentTransition, checkAssessmentTransition, checkMitigationTransition, highestRisk,
  isMitigationOverdue, isReviewOverdue, itemNeedsMitigation, scoreStage
} from "../src/domain/riskAssessment.js";

const OWNER = "owner-1";
const RESP = "resp-1";
const mit = (status, extra = {}) => ({ id: "m", status, responsible_id: RESP, ...extra });
// current 4x4 = Unacceptable, target 2x2 = Acceptable
const item = (extra = {}) => ({
  initial_likelihood: 5, initial_severity: 4,
  current_likelihood: 4, current_severity: 4,
  target_likelihood: 2, target_severity: 2,
  mitigations: [mit("OPEN")], ...extra
});
const assessment = (status, extra = {}) => ({ status, risk_owner_id: OWNER, ...extra });

test("stage scoring uses the CAAT matrix", () => {
  assert.equal(scoreStage(item(), "current").tolerability, "UNACCEPTABLE");
  assert.equal(scoreStage(item(), "target").tolerability, "ACCEPTABLE");
  assert.equal(scoreStage({ target_likelihood: "" }, "target"), null);
});

test("highest risk picks the worst tolerability across items", () => {
  const items = [item(), item({ current_likelihood: 5, current_severity: 5 })];
  assert.equal(highestRisk(items, "current").tolerability, "INTOLERABLE");
  assert.equal(highestRisk([], "current"), null);
});

test("acceptable items need no mitigation", () => {
  assert.equal(itemNeedsMitigation(item({ current_likelihood: 1, current_severity: 1 })), false);
  assert.equal(itemNeedsMitigation(item()), true);
});

test("draft cannot start mitigation without items, scores, mitigations or owner", () => {
  const go = (a, items) => checkAssessmentTransition({ assessment: a, items, to: "MITIGATION", role: "safety_manager", userId: "sm" });
  assert.equal(go(assessment("DRAFT"), []).allowed, false);
  assert.equal(go(assessment("DRAFT"), [item({ current_likelihood: null })]).allowed, false);
  assert.equal(go(assessment("DRAFT"), [item({ mitigations: [] })]).allowed, false);
  assert.equal(go(assessment("DRAFT", { risk_owner_id: null }), [item()]).allowed, false);
  assert.equal(go(assessment("DRAFT"), [item()]).allowed, true);
  assert.equal(go(assessment("DRAFT"), [item({ current_likelihood: 1, current_severity: 1, mitigations: [] })]).allowed, true);
});

test("only managers move the workflow; owner may approve", () => {
  assert.equal(checkAssessmentTransition({ assessment: assessment("DRAFT"), items: [item()], to: "MITIGATION", role: "action_owner", userId: OWNER }).allowed, false);
  const ready = [item({ mitigations: [mit("EFFECTIVE")] })];
  assert.equal(checkAssessmentTransition({ assessment: assessment("PENDING_APPROVAL"), items: ready, to: "APPROVED", role: "viewer", userId: OWNER, input: { review_date: "2027-06-01" } }).allowed, true);
  assert.equal(checkAssessmentTransition({ assessment: assessment("PENDING_APPROVAL"), items: ready, to: "APPROVED", role: "viewer", userId: "x", input: { review_date: "2027-06-01" } }).allowed, false);
});

test("verification and approval gates", () => {
  const sm = { role: "safety_manager", userId: "sm" };
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("MITIGATION"), items: [item()], to: "VERIFICATION" }).allowed, false);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("MITIGATION"), items: [item({ mitigations: [mit("IMPLEMENTED")] })], to: "VERIFICATION" }).allowed, true);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("VERIFICATION"), items: [item({ mitigations: [mit("IMPLEMENTED")] })], to: "PENDING_APPROVAL" }).allowed, false);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("VERIFICATION"), items: [item({ mitigations: [mit("EFFECTIVE")], target_likelihood: null })], to: "PENDING_APPROVAL" }).allowed, false);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("VERIFICATION"), items: [item({ mitigations: [mit("EFFECTIVE")] })], to: "PENDING_APPROVAL" }).allowed, true);
});

test("approval refuses unacceptable targets and needs a note for tolerable ones", () => {
  const sm = { role: "safety_manager", userId: "sm" };
  const effective = [mit("EFFECTIVE")];
  const unacceptable = [item({ mitigations: effective, target_likelihood: 4, target_severity: 4 })];
  const tolerable = [item({ mitigations: effective, target_likelihood: 3, target_severity: 3 })];
  assert.match(checkAssessmentTransition({ ...sm, assessment: assessment("PENDING_APPROVAL"), items: unacceptable, to: "APPROVED", input: { review_date: "2027-01-01" } }).reason, /cannot be approved/);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("PENDING_APPROVAL"), items: tolerable, to: "APPROVED", input: { review_date: "2027-01-01" } }).allowed, false);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("PENDING_APPROVAL"), items: tolerable, to: "APPROVED", input: { review_date: "2027-01-01", approval_note: "Accepted by AM" } }).allowed, true);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("PENDING_APPROVAL"), items: tolerable, to: "APPROVED", input: { approval_note: "x" } }).allowed, false);
});

test("sending back needs a reason; approved can reopen for review", () => {
  const sm = { role: "safety_manager", userId: "sm", items: [item()] };
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("PENDING_APPROVAL"), to: "MITIGATION" }).allowed, false);
  assert.equal(checkAssessmentTransition({ ...sm, assessment: assessment("PENDING_APPROVAL"), to: "MITIGATION", input: { comment: "Weak evidence" } }).allowed, true);
  assert.equal(canAssessmentTransition("APPROVED", "MITIGATION"), true);
  assert.equal(canAssessmentTransition("DRAFT", "APPROVED"), false);
});

test("mitigation actors and evidence", () => {
  const base = { assessmentStatus: "MITIGATION" };
  assert.equal(checkMitigationTransition({ ...base, mitigation: mit("OPEN"), to: "IMPLEMENTED", role: "action_owner", userId: RESP, input: { response: "Done" } }).allowed, true);
  assert.equal(checkMitigationTransition({ ...base, mitigation: mit("OPEN"), to: "IMPLEMENTED", role: "action_owner", userId: "other", input: { response: "Done" } }).allowed, false);
  assert.equal(checkMitigationTransition({ ...base, mitigation: mit("OPEN"), to: "IMPLEMENTED", role: "action_owner", userId: RESP }).allowed, false);
  assert.equal(checkMitigationTransition({ ...base, mitigation: mit("IMPLEMENTED"), to: "EFFECTIVE", role: "action_owner", userId: RESP, input: { verification_note: "x" } }).allowed, false);
  assert.equal(checkMitigationTransition({ ...base, mitigation: mit("IMPLEMENTED"), to: "EFFECTIVE", role: "admin", userId: "a", input: { verification_note: "Audit sighted" } }).allowed, true);
  assert.equal(checkMitigationTransition({ assessmentStatus: "APPROVED", mitigation: mit("OPEN"), to: "IMPLEMENTED", role: "admin", userId: "a", input: { response: "x" } }).allowed, false);
});

test("overdue checks", () => {
  const now = new Date("2027-03-10T12:00:00");
  assert.equal(isReviewOverdue({ status: "APPROVED", review_date: "2027-03-09" }, now), true);
  assert.equal(isReviewOverdue({ status: "MITIGATION", review_date: "2027-03-09" }, now), false);
  assert.equal(isMitigationOverdue(mit("OPEN", { due_date: "2027-03-01" }), now), true);
  assert.equal(isMitigationOverdue(mit("EFFECTIVE", { due_date: "2027-03-01" }), now), false);
});
