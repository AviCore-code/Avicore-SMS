import test from "node:test";
import assert from "node:assert/strict";
import { acknowledgementProgress, audienceIncludes, describeAudience, documentProblems, folderTree, isDocumentManager, requiresAcknowledgement, revisionProblems, revisionState } from "../src/domain/documents.js";

const pilot = { id: "u1", role: "reporter", department: "Pilot and Flight Operations" };

test("audience matches everyone, role, department or named person", () => {
  assert.ok(audienceIncludes([{ kind: "ALL" }], pilot));
  assert.ok(audienceIncludes([{ kind: "ROLE", value: "Reporter" }], pilot));
  assert.ok(audienceIncludes([{ kind: "DEPARTMENT", value: "pilot and flight operations" }], pilot));
  assert.ok(audienceIncludes([{ kind: "USER", value: "u1" }], pilot));
  assert.ok(!audienceIncludes([{ kind: "DEPARTMENT", value: "Engineering" }, { kind: "USER", value: "u2" }], pilot));
  assert.ok(!audienceIncludes([{ kind: "DEPARTMENT", value: "Engineering" }], { id: "u3", role: "viewer", department: null }));
  assert.ok(!audienceIncludes([], pilot));
  assert.equal(describeAudience([{ kind: "ROLE", value: "investigator" }, { kind: "USER", value: "u1" }], { u1: { full_name: "A. Pilot" } }), "Role: investigator, A. Pilot");
});

test("only admin and safety manager manage documents", () => {
  assert.ok(isDocumentManager("Safety_Manager"));
  assert.ok(!isDocumentManager("investigator"));
});

test("revision state follows valid-from and expiry dates", () => {
  const today = "2026-12-14";
  assert.equal(revisionState({ valid_from: "2026-12-20" }, today), "not_yet");
  assert.equal(revisionState({ valid_from: "2026-01-01" }, today), "valid");
  assert.equal(revisionState({ valid_from: "2026-01-01", expires_on: "2026-12-31" }, today), "expiring");
  assert.equal(revisionState({ valid_from: "2026-01-01", expires_on: "2026-12-13" }, today), "expired");
  assert.equal(revisionState({ valid_from: "2026-01-01", expires_on: "2026-12-14" }, today), "expiring");
  assert.equal(revisionState(null, today), "none");
});

test("acknowledgement is required by the document or its folder", () => {
  assert.ok(requiresAcknowledgement({ requires_acknowledgement: false }, { requires_acknowledgement: true }));
  assert.ok(requiresAcknowledgement({ requires_acknowledgement: true }, null));
  assert.ok(!requiresAcknowledgement({}, {}));
});

test("revision and document checks", () => {
  const pdf = { size: 1000, type: "application/pdf" };
  assert.deepEqual(revisionProblems({ revision_no: "Rev 2", valid_from: "2026-12-14" }, pdf), []);
  assert.equal(revisionProblems({ revision_no: "", valid_from: "" }, null).length, 3);
  assert.ok(revisionProblems({ revision_no: "1", valid_from: "2026-12-14", expires_on: "2026-12-01" }, pdf).some((p) => p.includes("before")));
  assert.ok(revisionProblems({ revision_no: "1", valid_from: "2026-12-14" }, { size: 60 * 1024 * 1024, type: "application/pdf" }).some((p) => p.includes("50 MB")));
  assert.ok(revisionProblems({ revision_no: "1", valid_from: "2026-12-14" }, { size: 10, type: "application/x-msdownload" }).length === 1);
  assert.deepEqual(documentProblems({ title: "Safety Policy", folder_id: "f1", audience: [{ kind: "ALL" }] }), []);
  assert.equal(documentProblems({ title: " ", audience: [] }).length, 3);
});

test("acknowledgement progress counts who has confirmed", () => {
  const p = acknowledgementProgress([{ id: "a" }, { id: "b" }, { id: "c" }], [{ user_id: "b" }, { user_id: "x" }]);
  assert.deepEqual([p.total, p.acknowledged, p.outstanding], [3, 1, 2]);
  assert.deepEqual(p.people.filter((x) => x.acknowledged).map((x) => x.id), ["b"]);
});

test("folder tree is ordered and indented", () => {
  const tree = folderTree([
    { id: "2", name: "02. Chart", parent_id: null, sort_order: 2 },
    { id: "1", name: "01. Policies", parent_id: null, sort_order: 1 },
    { id: "3", name: "Safety Alerts", parent_id: "1", sort_order: 0 },
    { id: "4", name: "Loop", parent_id: "4" }
  ]);
  assert.deepEqual(tree.map((f) => [f.path, f.depth]), [["01. Policies", 0], ["01. Policies / Safety Alerts", 1], ["02. Chart", 0]]);
});
