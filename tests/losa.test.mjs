import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_MARKERS, canEditObservation, emptyObservation, normalizeObservation, observationProblems, summarizeLosa
} from "../src/domain/losa.js";
import { THREAT_CATEGORIES } from "../src/domain/tem.js";

const allRated = (value) => Object.fromEntries(Object.keys(CRM_MARKERS).map((k) => [k, value]));
const category = Object.keys(THREAT_CATEGORIES)[0];
const threat = { category, type: THREAT_CATEGORIES[category].types[0] };

test("a draft needs a past date and a known operation; submitting needs phases and every marker", () => {
  const today = "2026-12-14";
  assert.ok(observationProblems(emptyObservation(), { today }).includes("Give the date of the observed flight."));
  assert.ok(observationProblems({ ...emptyObservation(), observed_on: "2026-12-15" }, { today }).includes("The observed flight cannot be in the future."));
  const draft = { ...emptyObservation(), observed_on: "2026-12-10" };
  assert.deepEqual(observationProblems(draft, { today }), []);
  const submitProblems = observationProblems(draft, { submit: true, today });
  assert.ok(submitProblems.includes("Tick the flight phases you observed."));
  assert.ok(submitProblems.some((p) => p.startsWith("Rate every crew performance marker")));
  assert.deepEqual(observationProblems({ ...draft, phases: ["CLIMB_CRUISE"], crm_ratings: allRated(3) }, { submit: true, today }), []);
});

test("bad ratings and TEM problems are reported", () => {
  const obs = { ...emptyObservation(), observed_on: "2026-12-10", crm_ratings: { BRIEFING: 7, NOPE: 2 }, tem: { threats: [{ category: threat.category, type: "", management: "MANAGED" }], errors: [], uas: [], countermeasures: [] } };
  const problems = observationProblems(obs, { today: "2026-12-14" });
  assert.ok(problems.some((p) => p.includes("from 1 to 4")));
  assert.ok(problems.some((p) => p.includes("Unknown crew performance marker")));
  assert.ok(problems.some((p) => p.includes("select a type")));
});

test("normalising keeps only known values", () => {
  const n = normalizeObservation({ observed_on: "2026-12-10", operation_type: "CARGO", aircraft_type: "  S-76D ", phases: ["LANDING", "LANDING", "X"], crm_ratings: { BRIEFING: "4", WORKLOAD: 9 }, tem: { threats: [{ ...threat, management: "MANAGED" }, { category: threat.category, type: "" }] }, notes: " " });
  assert.equal(n.aircraft_type, "S-76D");
  assert.deepEqual(n.phases, ["LANDING"]);
  assert.deepEqual(n.crm_ratings, { BRIEFING: 4 });
  assert.equal(n.tem.threats.length, 1);
  assert.equal(n.notes, null);
});

test("only the observer edits, and only while a draft", () => {
  assert.equal(canEditObservation({ status: "DRAFT", observer_id: "u1" }, "u1"), true);
  assert.equal(canEditObservation({ status: "SUBMITTED", observer_id: "u1" }, "u1"), false);
  assert.equal(canEditObservation({ status: "DRAFT", observer_id: "u1" }, "u2"), false);
});

test("programme summary uses submitted observations only", () => {
  const s = summarizeLosa([
    { status: "SUBMITTED", phases: ["CLIMB_CRUISE"], crm_ratings: allRated(3), tem: { threats: [{ ...threat, management: "MISMANAGED" }, { ...threat, management: "MANAGED" }], errors: [], uas: [] } },
    { status: "SUBMITTED", phases: ["CLIMB_CRUISE", "LANDING"], crm_ratings: { ...allRated(4), BRIEFING: 2 }, tem: { threats: [], errors: [], uas: [] } },
    { status: "DRAFT", phases: ["LANDING"], crm_ratings: allRated(1), tem: { threats: [{ ...threat, management: "MANAGED" }], errors: [], uas: [] } }
  ]);
  assert.equal(s.flights, 2);
  assert.equal(s.flightsWithThreats, 50);
  assert.equal(s.threatsPerFlight, 1);
  assert.equal(s.mismanagedThreats, 50);
  assert.equal(s.noTem, 1);
  assert.deepEqual(s.markers.BRIEFING, { average: 2.5, poor: 1 });
  assert.deepEqual(s.byPhase, { CLIMB_CRUISE: 2, LANDING: 1 });
});
