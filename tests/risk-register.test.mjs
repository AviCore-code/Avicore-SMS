import test from "node:test";
import assert from "node:assert/strict";
import {
  canRateControl, controlCoverage, controlProblems, groupFitsRegister, groupSummary, groupsForRegister, ratingProblems
} from "../src/domain/riskRegister.js";

test("groups belong to a register; Risk & Opportunities fits both", () => {
  assert.deepEqual(groupsForRegister("AVIATION").map((g) => g.key), ["FLIGHT_OPS", "GROUND_OPS", "ENGINEERING", "RISK_OPPORTUNITY"]);
  assert.deepEqual(groupsForRegister("HSE").map((g) => g.key), ["GENERAL_HSE", "ENVIRONMENT", "RISK_OPPORTUNITY"]);
  assert.equal(groupFitsRegister("ENVIRONMENT", "AVIATION"), false);
  assert.equal(groupFitsRegister("RISK_OPPORTUNITY", "HSE"), true);
});

test("coverage finds sides with no effective control", () => {
  assert.deepEqual(controlCoverage([]).gaps, ["PREVENTIVE", "RECOVERY"]);
  const c = controlCoverage([
    { kind: "PREVENTIVE", effectiveness: "EFFECTIVE" },
    { kind: "PREVENTIVE", effectiveness: "INEFFECTIVE" },
    { kind: "RECOVERY", effectiveness: "NOT_ASSESSED" }
  ]);
  assert.deepEqual(c.gaps, ["RECOVERY"]);
  assert.equal(c.PREVENTIVE.total, 2);
  assert.equal(c.weak, 1);
});

test("controls and ratings need their details, and only owners or editors rate", () => {
  assert.equal(controlProblems({ kind: "X", description: "" }).length, 2);
  assert.equal(controlProblems({ kind: "RECOVERY", description: "Life raft" }).length, 0);
  assert.equal(ratingProblems({ effectiveness: "NOT_ASSESSED" }).length, 2);
  assert.equal(ratingProblems({ effectiveness: "PARTIAL", effectiveness_note: "Drill found delay" }).length, 0);
  assert.equal(canRateControl({ owner_id: "u1" }, "reporter", "u1"), true);
  assert.equal(canRateControl({ owner_id: "u1" }, "reporter", "u2"), false);
  assert.equal(canRateControl({ owner_id: "u1" }, "gate_keeper", "u2"), true);
});

test("group summary counts open, high-risk and gapped hazards", () => {
  const s = groupSummary([
    { id: "h1", register_group: "FLIGHT_OPS", status: "OPEN", hazard_risk_assessment: [{ current_tolerability: "UNACCEPTABLE", revised_tolerability: null }] },
    { id: "h2", register_group: "FLIGHT_OPS", status: "OPEN", hazard_risk_assessment: { current_tolerability: "INTOLERABLE", revised_tolerability: "TOLERABLE" } },
    { id: "h3", register_group: "FLIGHT_OPS", status: "CLOSED" }
  ], { h2: [{ kind: "PREVENTIVE", effectiveness: "EFFECTIVE" }, { kind: "RECOVERY", effectiveness: "EFFECTIVE" }] });
  assert.deepEqual(s.FLIGHT_OPS, { open: 2, highRisk: 1, gaps: 1 });
  assert.deepEqual(s.ENVIRONMENT, { open: 0, highRisk: 0, gaps: 0 });
});
