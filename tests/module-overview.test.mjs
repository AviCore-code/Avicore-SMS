import test from "node:test";
import assert from "node:assert/strict";
import { summariseModules } from "../src/domain/moduleOverview.js";

const today = "2026-12-14";
const stat = (cards, key, label) => cards.find((c) => c.key === key).stats.find((s) => s.label === label).value;

test("empty data gives every module a calm card", () => {
  const cards = summariseModules({}, today);
  assert.deepEqual(cards.map((c) => c.key), ["reports", "investigation", "quality", "risk", "hazard", "moc", "bowtie", "losa", "documents"]);
  assert.ok(cards.every((c) => c.tone === "good"));
});

test("late items turn a card to warning", () => {
  const cards = summariseModules({
    investigations: [{ status: "OPEN", due_date: "2026-12-01" }, { status: "PENDING_REVIEW" }, { status: "COMPLETED", due_date: "2026-01-01" }],
    findings: [{ state: "OPEN", level: 1, due_date: "2027-01-01" }, { state: "CAP_ACCEPTED", level: 2, due_date: "2026-12-10" }, { state: "CLOSED", level: 1, due_date: "2026-01-01" }],
    changes: [{ status: "IMPLEMENTATION", planned_date: "2026-12-01" }, { status: "POST_REVIEW", planned_date: "2026-01-01" }, { status: "CLOSED" }],
    documents: [{ status: "ACTIVE", current: { valid_from: "2026-01-01", expires_on: "2026-12-20" } }, { status: "ACTIVE", current: { valid_from: "2025-01-01", expires_on: "2026-06-30" } }]
  }, today);
  assert.equal(stat(cards, "investigation", "Open"), 1);
  assert.equal(stat(cards, "investigation", "Overdue"), 1);
  assert.equal(stat(cards, "quality", "Open findings"), 2);
  assert.equal(stat(cards, "quality", "Level 1 open"), 1);
  assert.equal(stat(cards, "quality", "Overdue"), 1);
  assert.equal(stat(cards, "moc", "Active"), 2);
  assert.equal(stat(cards, "moc", "Past planned date"), 1, "a change in post-implementation review is not late");
  assert.equal(stat(cards, "documents", "Expire within 30 days"), 1);
  assert.equal(stat(cards, "documents", "Expired"), 1);
  assert.equal(cards.find((c) => c.key === "investigation").tone, "warn");
});

test("barriers count only on active bow ties, using recorded failures", () => {
  const cards = summariseModules({
    bowties: [{ id: "b1", status: "ACTIVE", review_date: "2026-12-01" }, { id: "b2", status: "DRAFT" }],
    barriers: [
      { id: "x1", bowtie_id: "b1", effectiveness: "EFFECTIVE" },
      { id: "x2", bowtie_id: "b1", effectiveness: "NOT_ASSESSED" },
      { id: "x3", bowtie_id: "b2", effectiveness: "INEFFECTIVE" }
    ],
    barrierEvents: [{ barrier_id: "x1", outcome: "FAILED" }, { barrier_id: "x1", outcome: "FAILED" }]
  }, today);
  assert.equal(stat(cards, "bowtie", "Active bow ties"), 1);
  assert.equal(stat(cards, "bowtie", "Degraded barriers"), 1);
  assert.equal(stat(cards, "bowtie", "Not assessed"), 1);
  assert.equal(stat(cards, "bowtie", "Review overdue"), 1);
});

test("risk and hazard reviews past their date are flagged", () => {
  const cards = summariseModules({
    assessments: [{ status: "APPROVED", review_date: "2026-11-01", risk_assessment_items: [] }, { status: "MITIGATION", risk_assessment_items: [] }],
    hazards: [{ status: "OPEN", target_review_date: "2026-11-01" }, { status: "OPEN", target_review_date: "2026-11-01", date_review_completed: "2026-11-02" }, { status: "CLOSED", target_review_date: "2026-01-01" }]
  }, today);
  assert.equal(stat(cards, "risk", "In progress"), 1);
  assert.equal(stat(cards, "risk", "Review overdue"), 1);
  assert.equal(stat(cards, "hazard", "Open hazards"), 2);
  assert.equal(stat(cards, "hazard", "Review overdue"), 1);
});

test("risk register card counts high risk and control gaps", async () => {
  const { summariseModules } = await import("../src/domain/moduleOverview.js");
  const cards = summariseModules({
    hazards: [
      { id: "h1", status: "OPEN", register_group: "FLIGHT_OPS", hazard_risk_assessment: { current_tolerability: "INTOLERABLE" } },
      { id: "h2", status: "OPEN", register_group: "GENERAL_HSE", hazard_risk_assessment: null }
    ],
    hazardControls: [{ hazard_id: "h2", kind: "PREVENTIVE", effectiveness: "EFFECTIVE" }, { hazard_id: "h2", kind: "RECOVERY", effectiveness: "EFFECTIVE" }]
  }, "2026-12-14");
  const card = cards.find((c) => c.key === "hazard");
  assert.equal(card.title, "Risk register");
  assert.equal(card.stats.find((s) => s.label === "High risk").value, 1);
  assert.equal(card.stats.find((s) => s.label === "Control gaps").value, 1);
});

test("LOSA card shows programme rates from submitted observations", async () => {
  const { summariseModules } = await import("../src/domain/moduleOverview.js");
  const cards = summariseModules({ losa: [
    { status: "SUBMITTED", phases: ["LANDING"], crm_ratings: {}, tem: { threats: [{ category: "x", type: "y", management: "MISMANAGED" }], errors: [], uas: [] } },
    { status: "DRAFT", phases: [], crm_ratings: {}, tem: { threats: [], errors: [], uas: [] } }
  ] }, "2026-12-14");
  const card = cards.find((c) => c.key === "losa");
  assert.equal(card.stats.find((s) => s.label === "Flights observed").value, 1);
  assert.equal(card.stats.find((s) => s.label === "Threats mismanaged").display, "100%");
  assert.equal(card.tone, "warn");
});
