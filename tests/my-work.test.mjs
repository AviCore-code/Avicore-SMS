import test from "node:test";
import assert from "node:assert/strict";
import { collectMyWork } from "../src/domain/myWork.js";

const today = "2026-12-14";
const me = { id: "u1", role: "reporter", email: "Me@Test.local", department: "Engineering" };
const manager = { id: "m1", role: "safety_manager", email: "m@test.local" };

test("gathers work assigned to the person across modules", () => {
  const work = collectMyWork({
    findings: [{ id: "f1", finding_no: "FND-0001", auditee_id: "u1", state: "OPEN", due_date: "2026-12-01" }],
    assessments: [{ id: "a1", assessment_no: "RA-0001", title: "T", risk_owner_id: "u1", status: "PENDING_APPROVAL", risk_assessment_items: [{ risk_mitigations: [{ id: "m1", action: "Fit guard", responsible_id: "u1", status: "OPEN", due_date: "2027-01-10" }] }] }],
    changes: [{ id: "c1", moc_no: "MOC-0001", title: "C", status: "IMPLEMENTATION", moc_tasks: [{ id: "t1", title: "Train staff", assignee_id: "u1", status: "OPEN" }, { id: "t2", title: "Other", assignee_id: "x", status: "OPEN" }] }],
    capaActions: [{ id: "k1", action: "Update checklist", owner_email: "me@test.local", status: "OPEN", due_date: "2026-12-20" }],
    barriers: [{ id: "b1", description: "Pre-flight check", owner_id: "u1", effectiveness: "NOT_ASSESSED", bowties: { id: "bt1", bowtie_no: "BT-0001", status: "ACTIVE" } }],
    investigations: [{ id: "i1", investigation_no: "INV-0001", lead_investigator_id: "u1", status: "OPEN" }]
  }, me, today);
  assert.deepEqual(work.map((w) => w.action).sort(), [
    "Approve risk assessment", "Carry out investigation", "Complete checklist task", "Complete corrective action",
    "Implement mitigation", "Rate barrier effectiveness", "Submit root cause and corrective action plan"
  ]);
  assert.equal(work[0].action, "Submit root cause and corrective action plan", "overdue items come first");
  assert.equal(work[0].overdue, true);
  assert.equal(work[0].link, "/quality?open=f1");
});

test("manager-only steps are not given to other roles", () => {
  const data = {
    reports: [{ id: "r1", report_no: "SR-1", status: "GATEKEEPER_REVIEW" }],
    findings: [{ id: "f1", finding_no: "FND-1", auditee_id: "zz", state: "CAP_SUBMITTED" }, { id: "f2", finding_no: "FND-2", auditee_id: "zz", state: "IMPLEMENTED" }],
    investigations: [{ id: "i1", status: "PENDING_REVIEW" }]
  };
  assert.equal(collectMyWork(data, me, today).length, 0);
  assert.deepEqual(collectMyWork(data, manager, today).map((w) => w.action).sort(), ["Decide if reportable to CAAT", "Review corrective action plan", "Review investigation", "Review new report", "Verify and close finding"]);
});

test("tasks are only due while the change is being implemented, and drafts need nothing", () => {
  const data = {
    changes: [{ id: "c1", moc_no: "MOC-1", title: "C", status: "DRAFT", moc_tasks: [{ id: "t1", title: "T", assignee_id: "u1", status: "OPEN" }] }],
    barriers: [{ id: "b1", description: "B", owner_id: "u1", effectiveness: null, bowties: { id: "x", status: "DRAFT" } }]
  };
  assert.equal(collectMyWork(data, me, today).length, 0);
});

test("documents to acknowledge respect the audience and earlier acknowledgements", () => {
  const doc = (id, audience, revId) => ({ id, document_no: id, title: id, status: "ACTIVE", folder_id: "f", requires_acknowledgement: true, audience, current: { id: revId, revision_no: "Rev 1" } });
  const data = {
    folders: [{ id: "f", requires_acknowledgement: false }],
    documents: [doc("D1", [{ kind: "DEPARTMENT", value: "Engineering" }], "r1"), doc("D2", [{ kind: "DEPARTMENT", value: "Logistics" }], "r2"), doc("D3", [{ kind: "ALL", value: null }], "r3")],
    acknowledgements: [{ revision_id: "r3" }]
  };
  assert.deepEqual(collectMyWork(data, me, today).map((w) => w.title), ["D1 D1 (Rev 1)"]);
});

test("approved assessments past their review date come back to the owner", () => {
  const data = { assessments: [{ id: "a1", assessment_no: "RA-1", title: "T", risk_owner_id: "u1", status: "APPROVED", review_date: "2026-11-30", risk_assessment_items: [] }] };
  const work = collectMyWork(data, me, today);
  assert.equal(work.length, 1);
  assert.equal(work[0].action, "Review is due");
});

test("report processing duties go to the allocated person, or to processors when nobody holds CAAT", () => {
  const r1 = { id: "r1", report_no: "SR-1", title: "A", status: "INVESTIGATION", submitted_at: "2026-12-10T00:00:00Z" };
  const r2 = { id: "r2", report_no: "SR-2", title: "B", status: "INVESTIGATION", submitted_at: "2026-12-14T00:00:00Z" };
  const data = {
    reports: [r1, r2],
    processing: [{ report_id: "r2", caa_decision: "NOT_REPORTABLE" }],
    allocations: [{ report_id: "r1", user_id: "u1", role: "CAA_RESPONSIBLE", safety_reports: r1 }, { report_id: "r1", user_id: "u1", role: "RISK_EVALUATOR", safety_reports: r1 }]
  };
  const mine = collectMyWork(data, me, "2026-12-14");
  assert.deepEqual(mine.map((w) => w.action).sort(), ["Decide if reportable to CAAT", "Evaluate reported risk"]);
  assert.equal(mine.find((w) => w.action === "Decide if reportable to CAAT").overdue, true);
  const gk = collectMyWork(data, { id: "g1", role: "gate_keeper" }, "2026-12-14");
  assert.equal(gk.filter((w) => w.module === "reports" && w.action.includes("CAAT")).length, 0, "r1 is held by its CAAT responsible person and r2 is decided");
});

test("control owners are asked to rate their risk register controls", async () => {
  const { collectMyWork } = await import("../src/domain/myWork.js");
  const items = collectMyWork({ hazardControls: [
    { id: "c1", description: "Harness", owner_id: "u9", effectiveness: "NOT_ASSESSED", hazard_threat_log: { id: "h1", hazard_no: "HH-1.01", status: "OPEN" } },
    { id: "c2", description: "Rated", owner_id: "u9", effectiveness: "EFFECTIVE", hazard_threat_log: { id: "h1", hazard_no: "HH-1.01", status: "OPEN" } },
    { id: "c3", description: "Closed hazard", owner_id: "u9", effectiveness: "NOT_ASSESSED", hazard_threat_log: { id: "h2", hazard_no: "HH-1.02", status: "CLOSED" } }
  ] }, { id: "u9", role: "reporter" }, "2026-12-14");
  assert.deepEqual(items.map((i) => i.title), ["HH-1.01 · Harness"]);
  assert.equal(items[0].action, "Rate control effectiveness");
});

test("observers are reminded to submit their LOSA drafts", () => {
  const items = collectMyWork({ losaDrafts: [
    { id: "o1", observation_no: "LOSA-0001", observer_id: "u5", observed_on: "2026-12-10", status: "DRAFT" },
    { id: "o2", observation_no: "LOSA-0002", observer_id: "u6", observed_on: "2026-12-10", status: "DRAFT" }
  ] }, { id: "u5", role: "investigator" }, "2026-12-14");
  assert.deepEqual(items.map((i) => i.action), ["Finish and submit LOSA observation"]);
});
