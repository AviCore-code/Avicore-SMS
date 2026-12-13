import test from "node:test";
import assert from "node:assert/strict";
import {
  effectiveTem, emptyTem, emptyTemItem, hasTemContent, normalizeTem, summarizeTem, topEntries, validateTem
} from "../src/domain/tem.js";

const weather = { category: "ENVIRONMENTAL", type: "Weather (wind, turbulence, visibility, CB)", management: "MANAGED", note: "" };
const callout = { category: "PROCEDURAL", type: "Callouts", management: "MISMANAGED", outcome: "UAS", note: "" };
const unstable = { category: "AIRCRAFT_HANDLING", type: "Unstable approach", management: "MANAGED", note: "" };

test("empty TEM is valid and has no content", () => {
  assert.equal(hasTemContent(emptyTem()), false);
  assert.deepEqual(validateTem(emptyTem()), []);
  assert.deepEqual(validateTem(null), []);
});

test("new rows start in the first category with sensible defaults", () => {
  assert.equal(emptyTemItem("threats").category, "ENVIRONMENTAL");
  assert.equal(emptyTemItem("errors").outcome, "INCONSEQUENTIAL");
  assert.equal("outcome" in emptyTemItem("uas"), false);
  assert.throws(() => emptyTemItem("bogus"), /Unknown TEM item kind/);
});

test("a complete threat -> error -> UAS chain validates", () => {
  assert.deepEqual(validateTem({ threats: [weather], errors: [callout], uas: [unstable], countermeasures: ["BRIEFING"] }), []);
});

test("validation catches missing type, wrong-category type, missing outcome and missing UAS", () => {
  assert.match(validateTem({ threats: [{ ...weather, type: "" }] }).join(" "), /select a type/);
  assert.match(validateTem({ threats: [{ ...weather, category: "ORGANISATIONAL" }] }).join(" "), /does not belong/);
  assert.match(validateTem({ errors: [{ ...callout, outcome: "" }], uas: [unstable] }).join(" "), /select the outcome/);
  assert.match(validateTem({ errors: [callout] }).join(" "), /add the UAS/);
  assert.match(validateTem({ countermeasures: ["MAGIC"] }).join(" "), /Unknown countermeasure/);
});

test("normalize drops blank rows, unknown countermeasures and stray fields", () => {
  const out = normalizeTem({ threats: [weather, { category: "ENVIRONMENTAL", type: "" }], uas: [{ ...unstable, outcome: "X", extra: 1 }], countermeasures: ["BRIEFING", "BRIEFING", "NOPE"] });
  assert.equal(out.threats.length, 1);
  assert.equal("outcome" in out.uas[0], false);
  assert.equal("extra" in out.uas[0], false);
  assert.deepEqual(out.countermeasures, ["BRIEFING"]);
});

test("investigator's TEM overrides the reporter's", () => {
  const reporter = { threats: [weather], errors: [], uas: [] };
  const investigator = { threats: [], errors: [{ ...callout, outcome: "INCONSEQUENTIAL" }], uas: [] };
  assert.equal(effectiveTem({ form_data: { tem: reporter } }).validated, false);
  const both = effectiveTem({ form_data: { tem: reporter }, investigations: [{ tem_assessment: investigator }] });
  assert.equal(both.validated, true);
  assert.equal(both.tem, investigator);
  assert.equal(effectiveTem({ form_data: {} }).tem, null);
});

test("summary counts kinds, types, mismanagement and error->UAS chains", () => {
  const reports = [
    { form_data: { tem: { threats: [weather], errors: [callout], uas: [unstable], countermeasures: ["BRIEFING"] } } },
    { form_data: { tem: { threats: [weather, { ...weather, management: "NOT_DETECTED" }], errors: [], uas: [] } } },
    { form_data: {} }
  ];
  const s = summarizeTem(reports);
  assert.equal(s.reportsWithTem, 2);
  assert.equal(s.totals.threats, 3);
  assert.equal(s.mismanaged.threats, 1);
  assert.equal(s.mismanaged.errors, 1);
  assert.equal(s.errorToUas, 1);
  assert.equal(s.byKind.threats.ENVIRONMENTAL, 3);
  assert.deepEqual(topEntries(s.byType.threats, 1), [["Weather (wind, turbulence, visibility, CB)", 3]]);
  assert.equal(s.countermeasures.BRIEFING, 1);
});
