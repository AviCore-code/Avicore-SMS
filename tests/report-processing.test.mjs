import test from "node:test";
import assert from "node:assert/strict";
import {
  caaDecisionProblems, caaStatus, caaSubmissionProblems, evaluationProblems, processingRights, reportAge, reportsToCsv
} from "../src/domain/reportProcessing.js";

const at = (iso) => new Date(iso);

test("age bands only apply while waiting for gate keeper review", () => {
  const r = { status: "GATEKEEPER_REVIEW", submitted_at: "2026-12-10T00:00:00Z" };
  assert.equal(reportAge(r, at("2026-12-10T23:00:00Z")).band, "lt24");
  assert.equal(reportAge(r, at("2026-12-11T01:00:00Z")).band, "24to48");
  assert.equal(reportAge(r, at("2026-12-12T01:00:00Z")).band, "48to72");
  assert.equal(reportAge(r, at("2026-12-13T01:00:00Z")).band, "gt72");
  assert.equal(reportAge({ ...r, status: "INVESTIGATION" }, at("2026-12-13T01:00:00Z")), null);
});

test("CAAT status follows the decision and the 72 hour deadline", () => {
  const report = { submitted_at: "2026-12-10T00:00:00Z" };
  assert.equal(caaStatus(null, report, at("2026-12-11T00:00:00Z")).key, "pending");
  assert.equal(caaStatus(null, report, at("2026-12-11T00:00:00Z")).overdue, false);
  assert.equal(caaStatus(null, report, at("2026-12-13T01:00:00Z")).overdue, true);
  assert.equal(caaStatus({ caa_decision: "REPORTABLE" }, report, at("2026-12-14T00:00:00Z")).key, "to_send");
  assert.equal(caaStatus({ caa_decision: "REPORTABLE", caa_submitted_at: "2026-12-11", caa_reference: "MOR-1" }, report).key, "submitted");
  assert.equal(caaStatus({ caa_decision: "NOT_REPORTABLE" }, report, at("2027-01-01T00:00:00Z")).overdue, false);
});

test("allocated people get only their own part", () => {
  const allocations = [{ user_id: "u1", role: "RISK_EVALUATOR" }, { user_id: "u2", role: "CAA_RESPONSIBLE" }];
  assert.deepEqual(processingRights("reporter", "u1", allocations), { processor: false, allocate: false, link: false, caa: false, evaluate: true });
  assert.deepEqual(processingRights("reporter", "u2", allocations), { processor: false, allocate: false, link: false, caa: true, evaluate: false });
  assert.equal(processingRights("gate_keeper", "x", []).allocate, true);
  assert.equal(processingRights("viewer", "x", allocations).caa, false);
});

test("decisions, submissions and evaluations need their details", () => {
  assert.equal(caaDecisionProblems({ caa_decision: "PENDING" }).length, 1);
  assert.equal(caaDecisionProblems({ caa_decision: "NOT_REPORTABLE" }).length, 1);
  assert.equal(caaDecisionProblems({ caa_decision: "REPORTABLE" }).length, 0);
  assert.equal(caaSubmissionProblems({ caa_decision: "PENDING" }, {}).length, 3);
  assert.equal(caaSubmissionProblems({ caa_decision: "REPORTABLE" }, { caa_submitted_at: "2026-12-11", caa_reference: "MOR-1" }).length, 0);
  assert.equal(evaluationProblems({ evaluated_likelihood: 3, evaluated_severity: 6 }).length, 1);
  assert.equal(evaluationProblems({ evaluated_likelihood: "3", evaluated_severity: "4" }).length, 0);
});

test("CSV export quotes text and neutralises formulas", () => {
  const csv = reportsToCsv([{ report_no: "SR-1", title: 'Bird strike, "minor"', status: "CLOSED", department: "=cmd", processing: { caa_decision: "NOT_REPORTABLE" } }]);
  const [header, row] = csv.split("\r\n");
  assert.ok(header.startsWith("Report,Title,Type"));
  assert.ok(row.includes('"Bird strike, ""minor"""'));
  assert.ok(row.includes("'=cmd"));
  assert.ok(row.includes("Not reportable"));
});
