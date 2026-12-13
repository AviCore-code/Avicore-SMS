import test from "node:test";
import assert from "node:assert/strict";
import { isAcknowledgementOverdue, normalizeApplicableDepartments, summarizeCompliance } from "../src/domain/documentCompliance.js";

test("compliance summary separates acknowledged, pending and overdue users", () => {
  const assignments = [
    { user_id: "1", acknowledged_at: "2026-08-10T10:00:00Z" },
    { user_id: "2", acknowledged_at: null },
    { user_id: "3", acknowledged_at: null },
  ];
  assert.deepEqual(summarizeCompliance(assignments, "2026-08-15", new Date("2026-08-16T00:00:00Z")), {
    total: 3, acknowledged: 1, pending: 2, overdue: 2,
  });
});

test("a due date remains open through the end of its local calendar day", () => {
  assert.equal(isAcknowledgementOverdue("2026-08-16", null, new Date("2026-08-16T12:00:00")), false);
  assert.equal(isAcknowledgementOverdue("2026-08-15", null, new Date("2026-08-16T00:00:00")), true);
  assert.equal(isAcknowledgementOverdue("2026-08-15", "2026-08-16T01:00:00Z"), false);
});

test("applicable departments are trimmed, deduplicated and empty values removed", () => {
  assert.deepEqual(normalizeApplicableDepartments(["Safety", " Safety ", "", "Quality"]), ["Safety", "Quality"]);
});
