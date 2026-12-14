// Per-report-type entry forms.
// Each kind of report has its own sections and fields, following the field
// sets used by the company's iQSMS reporting module. The form page and the
// report detail page both render from these definitions.
//
// Field names listed in TOP_LEVEL_FIELDS are stored in safety_reports
// columns; every other field is stored in safety_reports.form_data.

import { AIRCRAFT, CUSTOMERS } from "./reportFormCatalog.js";

export const TOP_LEVEL_FIELDS = ["title", "event_date", "event_time", "location", "aircraft_registration", "department", "description", "immediate_action"];

export const REPORT_DEPARTMENTS = ["Office of Management", "Pilot and Flight Operations", "Engineering", "Logistics", "Quality Assurance", "Human Resource", "Accounting & Finance", "Safety", "Commercial", "IT, Facilities and Administration"];
export const OPERATING_BASES = ["Songkhla", "Bangkok", "U-Tapao", "Hat Yai", "Other"];
// Airfields and offshore installations offered as suggestions; any other code can be typed.
export const AIRFIELDS = ["VTBD", "VTBS", "VTSS", "VTPH", "VTSG", "VTSF", "VTSC", "VTSK", "VTSP", "VTSH", "VTSB", "VTST", "VTBU", "AQP", "BQP", "FSO2", "QPS", "K1", "K2", "NAVA", "AFSO", "MDLQ", "CKP", "XMAP", "FPF3", "MIST", "EDRI1", "EDRI2", "ERLQ2", "EFSO2", "PLLQ2", "SALQ", "FULQ", "RT10", "RT11", "RT12", "RT15", "RT17", "RT18", "SKALD"];

const YES_NO = ["YES", "NO"];
const SEVERITY_SCALE = ["None", "Light", "Moderate", "Severe"];

export const FLIGHT_PHASES = ["Parking", "Taxi out", "Take-off", "Initial climb", "Climb", "Cruise", "Change of flight level / altitude", "Descent", "Approach", "Holding", "Hovering", "Landing", "Go-around", "Taxi in", "Other", "Unknown"];
export const WEATHER = ["CAVOK", "Mist", "Fog", "Smoke", "Haze", "Sand", "Volcanic ash", "Hail", "Ice", "Rain", "Snow", "Turbulence", "Wind shear", "Thunderstorm", "Mountain waves", "Tropical cyclone", "Clouds"];
const FLIGHT_TYPES = ["Passenger", "Freight", "Positioning", "Ferry", "Test", "Training", "Business", "Agricultural", "Survey", "Pleasure", "Club", "Group", "Private", "Parachuting", "Towing", "Police", "EMS"];
const AIRSPACE_CLASSES = ["A", "B", "C", "D", "E", "F", "G", "G+", "Not specified"];
const AIRSPACE_TYPES = ["CTR", "CTA", "TMA", "AWY", "UAR", "ADR", "ATZ", "UIR", "TMZ", "FIR", "CAS-T", "Other"];

const DAMAGE_VISIBILITY = ["Daylight", "Twilight", "Darkness", "Apron lighting", "Other"];
const KIND_OF_FLIGHT = ["Scheduled", "Charter", "Demonstration", "Delivery", "Ferry", "Check flight", "Training flight", "Other"];
const DAMAGE_LOCATIONS = ["Apron position", "Terminal position", "Taxiway", "Runway", "Helideck", "Hangar", "Hangar apron", "Engine run-up area", "Other"];
const MOVEMENT_PHASES = ["Parking", "Lay-over time", "Maintenance, repair, overhaul", "Engine test (run-up)", "Standstill with engines running", "Towing", "Taxiing", "Taxiing - after touch down", "Taxiing - to parking position", "Taxiing - to take-off", "Taxiing - take-off run", "Taxiing - after aborted take-off", "In flight", "In flight - climb", "In flight - cruise", "In flight - descent", "Other"];
const DAMAGE_ORIGINATORS = ["Own staff", "Contractor / ground handler", "Third party", "Unknown", "Other"];
const LOAD_TYPES = ["Container", "Mail", "Baggage", "Cargo"];
const VEHICLES = ["Fuel truck", "Passenger bus", "Aircraft tow truck", "Tow bar", "Catering truck", "Pallet / container highlift", "Forklift", "Conveyor belt", "Conveyor belt van", "Pallet / container transporter", "Pallet / container dolly", "Passenger steps", "Air jetty", "Toilet service unit", "Water truck", "Ground power unit (GPU)", "Air start unit (ASU)", "Other"];
const OTHER_CAUSES = ["Lightning strike", "Hail", "Snow / blizzard", "Splashing water", "Storm", "Ice (slipperiness)", "Bird strike", "Other animals", "Stones", "Sand", "Foreign object (FOD)", "Chemicals", "Liquid / water", "Fire", "Explosion", "Self-ignition", "Other"];
const HUMAN_ERRORS = ["Error in manoeuvring / handling vehicle or equipment", "Neglect of traffic regulations / procedures", "Lack of assistance during manoeuvring", "Other"];
const STRUCTURES = ["Skin", "Cabin", "Cabin equipment", "Cargo compartment", "Fixed guide and restraint devices"];

const text = (name, label, extra = {}) => ({ name, label, type: "text", ...extra });
const textarea = (name, label, extra = {}) => ({ name, label, type: "textarea", full: true, ...extra });
const select = (name, label, options, extra = {}) => ({ name, label, type: "select", options, ...extra });
const suggest = (name, label, options, extra = {}) => ({ name, label, type: "text", suggestions: options, ...extra });
const number = (name, label, extra = {}) => ({ name, label, type: "number", ...extra });
const datetime = (name, label, extra = {}) => ({ name, label, type: "datetime-local", ...extra });

const COMMON_GENERAL = [
  select("reporter_mode", "Report as", ["Named", "Anonymous"], { required: true }),
  text("title", "Report title", { required: true }),
  { name: "event_date", label: "Date of event", type: "date", required: true },
  { name: "event_time", label: "Time of event (UTC)", type: "time" }
];

const ORGANISATION_FIELDS = [
  select("department", "Department", REPORT_DEPARTMENTS, { required: true }),
  select("operating_base", "Operating base", OPERATING_BASES, { required: true }),
  text("location", "Location found", { required: true })
];

const FLIGHT_DETAIL_FIELDS = [
  select("phase_of_flight", "Flight phase", FLIGHT_PHASES),
  number("crew_count", "Number of crew"),
  number("passenger_count", "Number of passengers"),
  text("state_district", "State / district"),
  select("altitude_reference", "Altitude reference", ["ALT / HT", "FL"]),
  text("altitude_value", "Altitude / height / flight level"),
  select("etops", "ETOPS / EROPS", YES_NO)
];

const DAMAGE_WHEN = ["damage_aircraft", "YES"];
const DAMAGE_SECTION = {
  key: "damage",
  title: "Damage of Aircraft",
  copy: "Shown because aircraft damage was reported. Record when, where and how the damage happened.",
  when: DAMAGE_WHEN,
  fields: [
    select("damage_reported_by", "Reported by", ["Captain", "Maintenance"]),
    text("tlb_number", "Technical log (TLB) number"),
    datetime("damage_discovered_at", "Damage discovered on (local time)"),
    text("damage_discovered_location", "Damage discovered at (location)"),
    datetime("damage_occurred_at", "Damage occurred on (local time)"),
    text("damage_occurred_location", "Damage occurred at (location)"),
    suggest("damage_route_from", "On route from", AIRFIELDS),
    suggest("damage_route_to", "On route to", AIRFIELDS),
    select("damage_visibility", "Visibility at time of damage", DAMAGE_VISIBILITY),
    select("damage_kind_of_flight", "Kind of flight", KIND_OF_FLIGHT),
    select("damage_location_type", "Location of damage occurrence", DAMAGE_LOCATIONS),
    text("damage_location_other", "Location, if other", { when: ["damage_location_type", "Other"] }),
    select("damage_movement_phase", "Phase of standstill or movement", MOVEMENT_PHASES),
    select("damage_originator", "Originator or cause of damage", DAMAGE_ORIGINATORS),
    text("damage_originator_company", "Company of person who caused the damage"),
    select("damage_person_licensed", "Person held all required licences", ["YES", "NO", "Partially"]),
    select("damage_person_on_duty", "Person was on duty at the place of damage", YES_NO),
    select("damage_load_type", "Loading material / load", LOAD_TYPES),
    textarea("damage_load_details", "Load details (contents, package condition, kind of loading)"),
    select("damage_vehicle", "Vehicle / equipment involved", VEHICLES),
    text("damage_vehicle_id", "Vehicle licence plate / identification"),
    select("damage_vehicle_serviceability", "Serviceability of vehicle / equipment", ["Perfect", "Diminished"]),
    select("damage_other_cause", "Other causes", OTHER_CAUSES),
    select("damage_human_error", "Supposed human error", HUMAN_ERRORS),
    select("damage_structure", "Structure affected", STRUCTURES),
    text("damage_parts", "Part(s) damaged"),
    text("damage_part_serial", "Part serial number"),
    select("damage_wheel_position", "Wheel position", ["Nose gear", "Main gear"]),
    textarea("damage_extent", "Extent of damage at time of recording", { required: true }),
    textarea("damage_description", "Detailed description of the damage"),
    text("damage_witnesses", "Witness(es) (department, company)"),
    select("damage_other_record", "Damage also recorded by others", YES_NO),
    text("damage_other_reference", "Their reference number", { when: ["damage_other_record", "YES"] }),
    textarea("damage_consequences", "Consequences caused by the damage"),
    textarea("damage_measures", "Measures taken by the station")
  ]
};

const DESCRIPTION = textarea("description", "Report text: what happened?", { required: true, rows: 7 });

const FLIGHT_OPERATIONS = {
  sections: [
    {
      key: "general", title: "General Information", copy: "Reporter, aircraft, route and customer.",
      fields: [
        ...COMMON_GENERAL,
        text("commander", "Commander"),
        select("aircraft_registration", "Aircraft registration", AIRCRAFT, { required: true }),
        select("airport_of_occurrence", "Airport of occurrence", ["Departure airport", "In flight", "Arrival airport", "None"]),
        suggest("departure", "Departure", AIRFIELDS),
        datetime("departure_datetime", "Date / time of departure"),
        suggest("destination", "Destination", AIRFIELDS),
        datetime("arrival_datetime", "Date / time of arrival"),
        suggest("diversion", "Diversion", AIRFIELDS),
        text("flight_number", "Flight number"),
        select("customer", "Customer", CUSTOMERS),
        text("customer_other", "Customer, if other", { when: ["customer", "Other Contractor"] }),
        select("damage_aircraft", "Aircraft damaged?", YES_NO, { required: true })
      ]
    },
    {
      key: "flight", title: "Flight Details", copy: "Where the aircraft was and what it was doing.",
      fields: [
        text("location", "Location / position / runway", { required: true }),
        ...FLIGHT_DETAIL_FIELDS
      ]
    },
    {
      key: "configuration", title: "Aircraft Configuration", copy: "State of the aircraft systems at the time of the event.",
      fields: [
        select("autopilot", "Autopilot", ["PFD1", "PFD2", "SAS", "ATT", "Coupled", "Decoupled"]),
        select("landing_gear", "Landing gear", ["Up", "Down", "In transit"]),
        select("floats", "Emergency floats", ["Off", "Armed", "Deployed"]),
        select("parking_brake", "Parking brake", ["On", "Off"])
      ]
    },
    {
      key: "meteo", title: "Meteorological Conditions", copy: "Weather at the time and place of the event.",
      fields: [
        select("weather", "Weather", WEATHER),
        select("weather_intensity", "Weather intensity", ["Nil", "Light", "Moderate", "Heavy", "Severe"]),
        select("lighting", "Lighting conditions", ["Day", "Dusk", "Night - dark", "Night - moonlit", "Dawn", "IMC", "VMC", "Unknown"]),
        select("wind", "Wind", ["Steady", "Gusty", "Variable"]),
        number("wind_direction", "Wind direction (°)"),
        number("wind_speed", "Wind speed (kt)"),
        text("cloud_type", "Cloud type"),
        text("cloud_height", "Cloud height"),
        select("pressure_reference", "Pressure setting", ["QNH", "QFE"]),
        text("pressure_value", "Pressure value"),
        select("turbulence", "Turbulence", SEVERITY_SCALE),
        select("icing", "Icing", SEVERITY_SCALE),
        number("oat", "OAT (°C)"),
        text("visibility", "Visibility / RVR")
      ]
    },
    {
      key: "conditions", title: "Flight Conditions", copy: "Type of flight, rules and airspace.",
      fields: [
        select("flight_type", "Type of flight", FLIGHT_TYPES),
        select("flight_rules", "Flight rules", ["IFR", "VFR"]),
        number("ias", "IAS (kt)"),
        select("runway_condition", "Runway / helideck condition", ["Dry", "Wet", "Ice", "Snow", "Slush"]),
        select("approach_category", "Approach category", ["I", "II", "III"]),
        select("airspace_class", "Class of airspace", AIRSPACE_CLASSES),
        select("airspace_type", "Type of airspace", AIRSPACE_TYPES)
      ]
    },
    { key: "qrh_tem", title: "QRH & TEM", copy: "Optional QRH reference and Threat & Error Management.", custom: "flight_operations" },
    DAMAGE_SECTION
  ],
  text: [DESCRIPTION, textarea("immediate_action", "Immediate action taken", { rows: 3 })]
};

const GENERAL_SAFETY = {
  sections: [{ key: "general", title: "General Information", copy: "Reporter, department and where it was found.", fields: [...COMMON_GENERAL, ...ORGANISATION_FIELDS] }],
  text: [
    DESCRIPTION,
    textarea("immediate_action", "Immediate correction", { rows: 3 }),
    textarea("recommendation", "Recommendation to correct", { rows: 3 })
  ]
};

const SUGGESTION_TEXT = [
  textarea("description", "Suggestion: what should change?", { required: true, rows: 7 }),
  textarea("supporting_reason", "Supporting reason", { rows: 4 }),
  textarea("recommendation", "Other recommendations", { rows: 3 })
];

const AIRCRAFT_TECHNICAL = {
  sections: [{
    key: "general", title: "General Information", copy: "Reporter, aircraft and where the issue was detected.",
    fields: [
      ...COMMON_GENERAL,
      select("detected_during", "Detected during", ["Maintenance", "Operations", "Pre-flight inspection"], { required: true }),
      text("detection_phase", "Detection phase (task or check)"),
      select("aircraft_registration", "Aircraft registration", AIRCRAFT, { required: true }),
      text("location", "Maintenance facility / location", { required: true })
    ]
  }],
  text: [DESCRIPTION, textarea("immediate_action", "Immediate action taken", { rows: 3 })]
};

const AVIATION_SECURITY = {
  sections: [
    {
      key: "general", title: "General Information", copy: "Reporter, base and location.",
      fields: [
        ...COMMON_GENERAL,
        select("operating_base", "Operating base", OPERATING_BASES, { required: true }),
        text("location", "Location", { required: true }),
        select("aircraft_registration", "Aircraft registration", AIRCRAFT),
        select("damage_aircraft", "Aircraft damaged?", YES_NO, { required: true })
      ]
    },
    { key: "flight", title: "Flight Details", copy: "Complete when the event involved a flight.", fields: FLIGHT_DETAIL_FIELDS },
    DAMAGE_SECTION
  ],
  text: [DESCRIPTION, textarea("immediate_action", "Immediate action taken", { rows: 3 })]
};

export const REPORT_FORMS = {
  "Flight Operations Report": FLIGHT_OPERATIONS,
  "HSE (General Safety) Report": GENERAL_SAFETY,
  "Facilities Maintenance Report": GENERAL_SAFETY,
  "Aircraft Technical, Maintenance and Repair Report": AIRCRAFT_TECHNICAL,
  "Aviation Security Report": AVIATION_SECURITY,
  "Improvement Suggestion Report": { sections: GENERAL_SAFETY.sections, text: SUGGESTION_TEXT },
  "Emergency Response Exercise Report": { sections: GENERAL_SAFETY.sections, text: SUGGESTION_TEXT }
};

export function formFor(reportType) {
  return REPORT_FORMS[reportType] || null;
}

function matches(when, values) {
  if (!when) return true;
  const [field, expected] = when;
  return String(values?.[field] ?? "") === expected;
}

export function visibleSections(reportType, values) {
  return (formFor(reportType)?.sections || []).filter((s) => matches(s.when, values));
}

export function visibleFields(section, values) {
  return (section.fields || []).filter((f) => matches(f.when, values));
}

function allVisibleFields(reportType, values) {
  const form = formFor(reportType);
  if (!form) return [];
  return [...visibleSections(reportType, values).flatMap((s) => visibleFields(s, values)), ...form.text];
}

const isBlank = (v) => v === undefined || v === null || String(v).trim() === "";

// Required fields left empty, with the section to send the user to.
export function missingRequired(reportType, values) {
  const form = formFor(reportType);
  if (!form) return [];
  const missing = [];
  for (const section of visibleSections(reportType, values)) {
    for (const field of visibleFields(section, values)) if (field.required && isBlank(values?.[field.name])) missing.push({ section: section.key, name: field.name, label: field.label });
  }
  for (const field of form.text) if (field.required && isBlank(values?.[field.name])) missing.push({ section: "narrative", name: field.name, label: field.label });
  return missing;
}

// Split the form values into safety_reports columns and form_data.
// Only fields that are visible for the chosen kind of report are kept.
export function splitReportValues(reportType, values) {
  const top = {};
  const formData = {};
  for (const field of allVisibleFields(reportType, values)) {
    const value = values?.[field.name];
    if (isBlank(value)) continue;
    const clean = typeof value === "string" ? value.trim() : value;
    if (TOP_LEVEL_FIELDS.includes(field.name)) top[field.name] = clean;
    else formData[field.name] = clean;
  }
  return { top, formData };
}

// Sections of answers for the report detail page. Top-level columns are
// shown elsewhere on that page, so they are left out here.
export function summariseReportForm(reportType, formData) {
  const data = formData || {};
  return visibleSections(reportType, data)
    .filter((s) => !s.custom)
    .map((s) => ({
      key: s.key,
      title: s.title,
      items: visibleFields(s, data)
        .filter((f) => !TOP_LEVEL_FIELDS.includes(f.name) && !isBlank(data[f.name]))
        .map((f) => ({ label: f.label, value: String(data[f.name]) }))
    }))
    .concat(formFor(reportType) ? [{
      key: "text",
      title: "Further Details",
      items: formFor(reportType).text
        .filter((f) => !TOP_LEVEL_FIELDS.includes(f.name) && !isBlank(data[f.name]))
        .map((f) => ({ label: f.label, value: String(data[f.name]) }))
    }] : [])
    .filter((s) => s.items.length > 0);
}
