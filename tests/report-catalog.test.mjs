import test from "node:test";
import assert from "node:assert/strict";
import { REPORT_CLASSIFICATION, REPORT_TYPES, areasFor, eventsFor, typesFor } from "../src/config/reportFormCatalog.js";

test("every kind of report has areas and every area has types", () => {
  for (const kind of REPORT_TYPES) {
    assert.ok(areasFor(kind).length > 0, kind);
    for (const area of areasFor(kind)) assert.ok(typesFor(kind, area).length > 0, `${kind} > ${area}`);
  }
  assert.deepEqual(Object.keys(REPORT_CLASSIFICATION).sort(), [...REPORT_TYPES].sort());
});

test("pick lists have no duplicate entries", () => {
  for (const kind of REPORT_TYPES) for (const area of areasFor(kind)) for (const type of typesFor(kind, area)) {
    const events = eventsFor(kind, area, type);
    assert.equal(new Set(events).size, events.length, `${kind} > ${area} > ${type}`);
  }
});

test("classification follows the four iQSMS levels", () => {
  assert.equal(eventsFor("Flight Operations Report", "FDM Event", "FDM Event").length, 177);
  assert.ok(eventsFor("Flight Operations Report", "Flight Operations", "Pilot").includes("Situation Awareness"));
  assert.equal(typesFor("HSE (General Safety) Report", "Hazard Identification Report (HID)").length, 10);
  assert.equal(eventsFor("Aviation Security Report", "Ramp", "Sharp Objects").length, 9);
  assert.equal(eventsFor("Aircraft Technical, Maintenance and Repair Report", "Engineering", "Human Factors").length, 12);
  assert.equal(eventsFor("Aircraft Technical, Maintenance and Repair Report", "Continuing Airworthiness", "Documents").length, 29);
  // Branches that stop at the type level have no event classification.
  assert.deepEqual(eventsFor("Aircraft Technical, Maintenance and Repair Report", "Engineering", "Other"), []);
  assert.deepEqual(typesFor("Unknown", "x"), []);
});
