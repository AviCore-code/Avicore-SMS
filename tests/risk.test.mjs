import test from "node:test";
import assert from "node:assert/strict";
import { assessRisk, calculateRiskScore, getRiskLevel } from "../src/domain/risk.js";

test("risk score covers every 5x5 matrix cell", () => {
  for (let likelihood = 1; likelihood <= 5; likelihood += 1) {
    for (let severity = 1; severity <= 5; severity += 1) {
      const result = assessRisk(likelihood, severity);
      assert.equal(result.score, likelihood * severity);
      assert.ok(["LOW", "MEDIUM", "HIGH"].includes(result.level));
    }
  }
});

test("approved three-band thresholds remain stable", () => {
  assert.equal(getRiskLevel(1), "LOW");
  assert.equal(getRiskLevel(7), "LOW");
  assert.equal(getRiskLevel(8), "MEDIUM");
  assert.equal(getRiskLevel(14), "MEDIUM");
  assert.equal(getRiskLevel(15), "HIGH");
  assert.equal(getRiskLevel(25), "HIGH");
});

test("invalid risk inputs fail closed", () => {
  assert.throws(() => calculateRiskScore(0, 3), /1 to 5/);
  assert.throws(() => calculateRiskScore(3, 6), /1 to 5/);
  assert.throws(() => calculateRiskScore("unknown", 2), /1 to 5/);
  assert.throws(() => getRiskLevel(26), /between 1 and 25/);
});
