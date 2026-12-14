import test from "node:test";
import assert from "node:assert/strict";
import { REPORT_TYPES } from "../src/config/reportFormCatalog.js";
import { REPORT_FORMS, TOP_LEVEL_FIELDS, formFor, missingRequired, splitReportValues, summariseReportForm, visibleSections } from "../src/config/reportTypeForms.js";

const FLIGHT = "Flight Operations Report";

test("every kind of report has its own form with unique field names", () => {
  assert.deepEqual(Object.keys(REPORT_FORMS).sort(), [...REPORT_TYPES].sort());
  for (const type of REPORT_TYPES) {
    const form = formFor(type);
    const names = [...form.sections.flatMap((s) => s.fields || []), ...form.text].map((f) => f.name);
    assert.equal(new Set(names).size, names.length, type);
    for (const f of [...form.sections.flatMap((s) => s.fields || []), ...form.text]) if (f.type === "select") assert.ok(f.options.length > 0, `${type} ${f.name}`);
    assert.ok(form.text.some((f) => f.name === "description" && f.required), `${type} needs a description`);
    // Every form asks for the columns the database needs.
    for (const required of ["title", "event_date", "location"]) assert.ok(names.includes(required), `${type} ${required}`);
  }
});

test("forms differ by kind of report", () => {
  const sectionsOf = (t) => visibleSections(t, {}).map((s) => s.key);
  assert.deepEqual(sectionsOf(FLIGHT), ["general", "flight", "configuration", "meteo", "conditions", "qrh_tem"]);
  assert.deepEqual(sectionsOf("HSE (General Safety) Report"), ["general"]);
  assert.ok(formFor("Improvement Suggestion Report").text.some((f) => f.name === "supporting_reason"));
  assert.ok(formFor("HSE (General Safety) Report").text.some((f) => f.name === "recommendation"));
  assert.ok(formFor("Aircraft Technical, Maintenance and Repair Report").sections[0].fields.some((f) => f.name === "detected_during"));
});

test("damage section appears only when the aircraft was damaged", () => {
  assert.ok(!visibleSections(FLIGHT, { damage_aircraft: "NO" }).some((s) => s.key === "damage"));
  assert.ok(visibleSections(FLIGHT, { damage_aircraft: "YES" }).some((s) => s.key === "damage"));
  assert.ok(visibleSections("Aviation Security Report", { damage_aircraft: "YES" }).some((s) => s.key === "damage"));
});

test("missingRequired names the section to go back to", () => {
  const values = { reporter_mode: "Named", title: "Bird strike", event_date: "2026-12-14", aircraft_registration: "HS-UOA", damage_aircraft: "YES", location: "VTSS" };
  const missing = missingRequired(FLIGHT, values);
  assert.deepEqual(missing.map((m) => [m.section, m.name]), [["damage", "damage_extent"], ["narrative", "description"]]);
  assert.deepEqual(missingRequired(FLIGHT, { ...values, damage_aircraft: "NO", description: "x" }), []);
});

test("splitReportValues keeps columns apart and drops hidden or empty fields", () => {
  const { top, formData } = splitReportValues(FLIGHT, {
    title: " Hard landing ", event_date: "2026-12-14", location: "K1", aircraft_registration: "HS-UOL",
    description: "text", damage_aircraft: "NO", damage_extent: "left over from before", weather: "Rain", customer: "PTTEP", customer_other: "ignored", wind_speed: ""
  });
  assert.equal(top.title, "Hard landing");
  assert.deepEqual(Object.keys(top).sort(), ["aircraft_registration", "description", "event_date", "location", "title"]);
  assert.deepEqual(formData, { damage_aircraft: "NO", customer: "PTTEP", weather: "Rain" });
  for (const key of Object.keys(formData)) assert.ok(!TOP_LEVEL_FIELDS.includes(key));
});

test("summary lists answered fields by section", () => {
  const summary = summariseReportForm("HSE (General Safety) Report", { reporter_mode: "Anonymous", operating_base: "Songkhla", recommendation: "Fit a guard rail" });
  assert.deepEqual(summary.map((s) => s.title), ["General Information", "Further Details"]);
  assert.deepEqual(summary[0].items.map((i) => i.label), ["Report as", "Operating base"]);
  assert.deepEqual(summariseReportForm("Unknown", { a: 1 }), []);
});
