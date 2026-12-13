// AW139 QRH-aligned event classification catalog for occurrence reporting.
//
// Source: AW139 QRH Rev. 31 (as supplied by the operator), "Emergency Procedures" and
// "Malfunction Procedures" sections, plus the CAS Warning Message table (QRH p.9), the
// CAS Caution Message table (QRH p.31-34) and the PFD/MFD Message table (QRH p.35-36).
//
// Purpose: let a reporter classify an occurrence directly against the aircraft's own
// emergency/malfunction taxonomy and CAS message vocabulary, instead of free text — so
// occurrences naturally line up with the QRH section the crew would have used, and with
// hazard categories in the Hazard and Threat Log for trend analysis (e.g. how many
// ENGINE FAILURE occurrences this year vs. the HA-# hazard that tracks that risk).
//
// This is reference/classification data only. It is NOT a substitute for the QRH itself
// and carries no procedural guidance — crews always follow the current, controlled QRH
// in the aircraft, never this list, for actual emergency handling.
//
// Structure: two top-level groups (EMERGENCY, MALFUNCTION) matching the QRH's own
// section split, each with named subsections matching the QRH table of contents exactly
// (same order, same wording). CAS Warning/Caution/PFD-MFD messages are kept as a
// separate, searchable list since a reporter recalling "what flashed on the CAS" is a
// different mental model from recalling "which QRH section I opened."

export const QRH_EVENT_GROUPS = Object.freeze([
  { key: "EMERGENCY", label: "Emergency Procedures", description: "Red-coded QRH section — engine, fire, electrical, landing gear, rotor/transmission/controls emergencies." },
  { key: "MALFUNCTION", label: "Malfunction Procedures", description: "Amber-coded QRH section — system malfunctions and cautions across AFCS, avionics, electrical, engine, fuel, hydraulics and more." }
]);

// --- EMERGENCY PROCEDURES (QRH Emerg-Malfunc contents, p.3-8A) -------------------------
export const QRH_EMERGENCY_SECTIONS = Object.freeze([
  {
    key: "WARNING_MSGS",
    label: "CAS Warning System",
    topics: ["Voice Warning Messages and Priorities Logic", "Table of CAS Warning Messages", "Voice Messages", "Safe OEI Flight", "Emergency Landing Guidance"]
  },
  {
    key: "ELEC",
    label: "Electrical System",
    topics: ["Double DC Generator Failure", "Extended Flight Endurance After Double DC Generator Failure", "Services Lost During Bus Failures", "Services Available on Essential Bus 1 and 2", "Main and Auxiliary Battery Hot"]
  },
  {
    key: "ENG_FAIL_SHT_DWN",
    label: "Engine Failure",
    topics: ["Engine Out", "Engine Drive Shaft Failure", "Engine Idle", "Double Engine Failure", "Autorotation Entry and Landing Procedure", "Single Engine Failure in Hover", "General", "Flyaway Procedure", "Landing/Ditching Procedure", "Ditching Procedure (When Flotation and Liferafts Installed)", "After Touchdown Procedure", "Engine Oil Pressure Low", "Engine EEC Fail", "Engine Shutdown in Emergency", "Emergency/Post Crash Shutdown"]
  },
  {
    key: "FIRE",
    label: "Fire",
    topics: ["Engine Bay Fire (Ground)", "Engine Bay Fire (Flight)", "Baggage Bay Fire", "Cockpit / Cabin Fire (Ground)", "Cockpit / Cabin Fire (Flight)", "Electrical Fire/Smoke (Ground)", "Electrical Fire/Smoke (Flight)", "Wheel Brake Fire", "Engine Exhaust Fire After Shutdown"]
  },
  {
    key: "LDG_GR_STC_PRT",
    label: "Landing Gear / Static Port Obstruction",
    topics: ["Landing Gear Fails to Lock Down", "Static Port Obstruction"]
  },
  {
    key: "RTR_XMSN_CTRLS",
    label: "Rotor, Transmission, Controls",
    topics: ["Rotor Under-Speed", "Rotor-Overspeed", "Main Gearbox Oil Pressure Low", "Main Gearbox Oil Temperature High", "Main Rotor Controls Binding", "Yaw Control Diagnostics", "Tail Rotor Drive Failure", "Tail Rotor Control System Failure", "Tail Rotor Control Binding"]
  }
]);

// --- MALFUNCTION PROCEDURES (QRH Emerg-Malfunc contents, p.4-8) ------------------------
export const QRH_MALFUNCTION_SECTIONS = Object.freeze([
  {
    key: "CAUTION_MSGS",
    label: "CAS Caution System",
    topics: ["Cautions with Voice Messages", "Table of CAS Caution Messages", "Table of PFD and MFD Messages"]
  },
  {
    key: "AFCS",
    label: "Automatic Flight Control System",
    topics: ["Autopilot Fail", "Autopilot Off", "Autopilot Axis Off", "Autopilot Axis Disengage", "Attitude System Off", "AFCS Trim Failure", "Pitch, Roll, Yaw Trim Fail", "Mistrim", "AFCS Degraded", "SAS Degraded", "AP Test Abort", "Cyclic Force Trim Off or Fail", "Cyclic Force Trim Release Failure", "Collective Force Trim Off or Fail", "Collective Force Trim Release Failure", "AFCS Quick Disconnect Procedure", "Guidance Control Panel Failure", "Single Collective Autopilot Failure", "Dual Collective Autopilot Failure", "MAU Failure with FD Engaged"]
  },
  {
    key: "AVIONIC",
    label: "Avionic Systems",
    topics: ["Primary or/and Multifunctional Flight Display Unit Failure", "Display Unit Overheating", "Display Unit Degraded", "ADS Failure", "AHRS Failure", "Aural Warning System Failure", "Avionic Fault", "Modular Avionics Unit Overheat/Fail", "Multifunction Control Display Unit Overheating", "System Configuration Failure", "Validate Configuration", "Flight Data Recorder Failure", "Cockpit Voice Recorder Failure", "FMS Failure", "GPS Failure (Single/Double GPS Installation)", "Single/Dual FMS/GPS Miscompare", "FMS/GPS Miscompare Unavailable", "Double/Single LPV Unavailable Caution", "Flight Path Miscompare (Phase 8 and later)", "Display Unit Database Degraded (Phase 8 and later)", "Double GPS Failure During Custom Approach (Phase 8 and later)"]
  },
  {
    key: "AVIONIC_COMMS",
    label: "Communication System",
    topics: ["VHF Overheat", "Audio Panel Failure", "MRC Overheat"]
  },
  {
    key: "ELEC_MALFUNC",
    label: "Electrical",
    topics: ["Single DC Generator Failure", "DC Generator Overheat", "DC Generator Overload", "Main Battery Off", "Auxiliary Battery Off", "Loss of Main and/or Auxiliary Battery Supply", "Bus Tie Open", "DC Main Bus Failure"]
  },
  {
    key: "ENG",
    label: "Engine",
    topics: ["Compressor Stall", "Unusual Engine Noise", "Engine Limit Exceedance", "Engine Oil Temperature", "Engine Oil Pressure High", "Engine Chip Detector", "Engine Fire Detector System", "Engine Control Lever", "Engine Control Lever Position", "Engine Mode Select Switch", "Engine Power Turbine Overspeed", "Engine Electronic Control Data", "Degradation of Engine Control Functions", "Engine Hot Start", "Torque Limiter", "Inter Turbine Temperature Limiter", "Engine Power Turbine Overspeed Detect Failure", "Fuel Filter By-Pass", "Fuel Icing", "Fuel Heater", "Engine and Rotor Parameters Miscompare", "Engine Analogue Sensor Failure"]
  },
  {
    key: "ENG_FLT_RESTART",
    label: "Engine In Flight Restart Procedure",
    topics: ["Engine Manual Starting", "Engine Manual Starting on Ground Procedure", "Manual Start Procedure", "Engine Manual In Flight Restart Procedure", "Engine Shutdown Using ECL/Manual"]
  },
  {
    key: "FUEL",
    label: "Fuel System",
    topics: ["Fuel Low", "Fuel Pressure Low", "Double Fuel Pump Failure", "Fuel Contents Gauging Unit Failure", "Fuel Low Sensor Failure", "Fuel Probe Failure", "Fuel Contents Gauging Unit Test System Failure", "Abnormal Fuel Consumption"]
  },
  {
    key: "HYD_LDG_GR",
    label: "Hydraulic System / Landing Gear",
    topics: ["Hydraulic Pressure Low", "Normal Landing Gear Pressure Low", "Emergency Landing Gear Pressure Low", "Hydraulic Fluid Overheating", "Hydraulic Fluid Level Low", "Hydraulic Pump 1, 2 or 4 Failure", "Main Valve Seizure in Main or Tail Rotor Servo", "Nosewheel Unlocked (In Flight)", "Park Brake Malfunction", "Park Brake On in Flight", "Landing Gear Retracted", "Landing Gear Fails to Raise"]
  },
  {
    key: "MISC",
    label: "Miscellaneous Systems",
    topics: ["Pitot Heater Failure", "Pitot Heater Off", "Aircraft Never Exceed Speed", "Aircraft Never Exceed Speed Miscompare", "Weight on Wheels Switch Failure", "Cockpit Door Open", "Cabin Door Open", "Baggage Bay Door Open", "External Power Socket Door Open", "Vent Fan Failure", "Nose Avionic Fans Failure", "Rotor Brake Fail", "Heater Failure", "Cond Failure", "Ice Protection System (If Applicable)", "Limited Ice Protection System (If Applicable)"]
  },
  {
    key: "PFD_MFD_MSGS",
    label: "PFD and MFD Display Messages",
    topics: ["Attitude Display Failure", "Heading Display Failure", "ADS Failure", "CAS Warning and Caution Message List Discrepancy", "MAU Message on PFD", "Display Unit Graphic Malfunction", "2.5 Minute Rating Message on PFD", "Decision Height Caption", "AHRS Miscompare", "ADS Miscompare", "LOC/GS Miscompare", "Flight Director Failure", "Single/Dual RAD ALT Failure with RHT (or SAR modes) Engaged", "RAD ALT Miscompare with RHT (or SAR modes) Engaged", "Vertical Track Alert Caption", "Groundspeed Velocity Fail", "Groundspeed Velocity Miscompare", "Height Limit Caption", "OAT Sensor Miscompare"]
  },
  {
    key: "ROTOR_XMSN",
    label: "Rotor and Transmission",
    topics: ["Rotor Speed Selector", "Main Gearbox Overtorque", "Main Gearbox Chip Detector", "Main Gearbox Oil Filter", "Main Gearbox Oil Low", "Main Gearbox Input Bearing Temperature", "Main Gearbox Input Oil Pressure", "Intermediate or Tail Gearbox Chip Detector", "Intermediate or Tail Gearbox Oil Low", "Intermediate Gearbox Oil Temperature High", "Tail Rotor Gearbox Oil Temperature High", "Gearbox Chip Detect Unit Malfunction", "Gearbox Chip Detector Sensor Failure"]
  },
  {
    key: "CAT_AB_PROCS",
    label: "CAT A/B and In Flight Procedures for Engine Failure",
    topics: ["Cat B Single Engine Failure Procedures", "Cat A Single Engine Failure Procedures", "Vertical/Short Field/Back Up/Confined Area/Offshore Procedures (RTO/CTO)", "Balked Landing Procedures", "OEI Landing Procedures"]
  }
]);

// --- CAS WARNING MESSAGES (QRH p.9 — red CAS captions, always paired with an aural tone) -
export const QRH_CAS_WARNING_MESSAGES = Object.freeze([
  { caption: "ROTOR LOW", meaning: "Power ON: NR below 98% (AEO), or below 90% (OEI). Power OFF: NR below 95%." },
  { caption: "1(2) ENG OUT", meaning: "Engine NG below 34.3% or NG rate of change outside limits." },
  { caption: "1(2) ENG FIRE", meaning: "Engine bay high temperature, fire or hot gas leak." },
  { caption: "ROTOR HIGH", meaning: "Power ON: NR above 104%. Power OFF: NR above 110%." },
  { caption: "1(2) ENG IDLE", meaning: "Engine in IDLE and collective being raised. (Triggered on ground.)" },
  { caption: "1(2) EEC FAIL", meaning: "Automatic reversion of associated engine to manual mode." },
  { caption: "MGB OIL PRESS", meaning: "Low pressure in MGB lubricating systems (less than 3.1 bar)." },
  { caption: "MGB OIL TEMP", meaning: "Overheating of MGB lubricating system (greater than 109 degC)." },
  { caption: "1(2) ENG OIL PRESS", meaning: "Low oil pressure in associated engine (less than 4.2 bar)." },
  { caption: "1-2 DC GEN", meaning: "Failure of both generators." },
  { caption: "MAIN BATT HOT", meaning: "Main battery overheating." },
  { caption: "AUX BATT HOT", meaning: "Auxiliary battery overheating." },
  { caption: "BAG FIRE", meaning: "Smoke detected in baggage bay." }
]);

// --- CAS CAUTION MESSAGES (QRH p.31-34 — amber CAS captions) ---------------------------
export const QRH_CAS_CAUTION_MESSAGES = Object.freeze([
  { caption: "1(2) ADS FAIL", meaning: "Associated ADS failed" },
  { caption: "AFCS DEGRADED", meaning: "AFCS functioning degraded" },
  { caption: "1(2) AHRS FAIL", meaning: "Associated AHRS failed" },
  { caption: "1(2) AP FAIL", meaning: "Associated autopilot failed" },
  { caption: "1(2) AP OFF", meaning: "Associated autopilot switched OFF" },
  { caption: "1(2) AP TEST ABORT", meaning: "AFCS Test procedure aborted (only active on ground)" },
  { caption: "ATT OFF", meaning: "AFCS attitude mode OFF" },
  { caption: "1(2)-(8) AUDIO FAIL", meaning: "Associated audio system failed" },
  { caption: "AUX BATT OFF", meaning: "Auxiliary battery off line" },
  { caption: "AVIONIC FAULT", meaning: "Avionic fault" },
  { caption: "AWG FAIL", meaning: "Aural warning generator failed" },
  { caption: "BAG DOOR", meaning: "Baggage door open" },
  { caption: "BATT OFF LINE", meaning: "MAIN battery and/or AUX battery not connected to ESS BUS" },
  { caption: "1(2) BRG TEMP", meaning: "Associated ENG-MGB input bearing overheating" },
  { caption: "BUS TIE OPEN", meaning: "DC MAIN bus tie open" },
  { caption: "CABIN DOOR", meaning: "Cabin door open" },
  { caption: "CHIP DET TEST", meaning: "Drive system chip detect testing system failed" },
  { caption: "CHIP DET UNIT", meaning: "Drive system chip detect unit failed" },
  { caption: "CHIP MAST FAIL", meaning: "Chip detector on main gearbox mast failed" },
  { caption: "CHIP SUMP FAIL", meaning: "Chip detector on main gearbox sump failed" },
  { caption: "COCKPIT DOOR", meaning: "Cockpit door open" },
  { caption: "1(2) COLL FAIL", meaning: "Collective Autopilot Failure" },
  { caption: "CVR FAIL", meaning: "Cockpit voice recorder failed" },
  { caption: "DC BUS FAIL", meaning: "DC bus failed" },
  { caption: "1(2) DC GEN", meaning: "Associated generator failed" },
  { caption: "1(2) DC GEN HOT", meaning: "Associated generator overheating" },
  { caption: "1(2) DCU", meaning: "Associated engine control functions degraded" },
  { caption: "1(2)(3)(4) DU DB DGRD", meaning: "Display unit database degraded (Phase 8 and later)" },
  { caption: "1(2)(3)(4) DU OVHT", meaning: "Associated display unit overheating" },
  { caption: "1(2)(3)(4) DU DEGRADED", meaning: "Associated display unit degraded" },
  { caption: "1(2) ECL FAIL", meaning: "Associated engine control lever beep trim failed" },
  { caption: "1(2) ECL POS", meaning: "Associated engine control lever out of flight position" },
  { caption: "1(2) EEC DATA", meaning: "Associated engine data degraded" },
  { caption: "EMER LDG PRESS", meaning: "Emergency landing gear deployment system pressure low" },
  { caption: "ENG ANALOG FAILURE", meaning: "Engine analogue monitoring systems failed" },
  { caption: "1(2) ENG CHIP", meaning: "Associated engine chip detected" },
  { caption: "1(2) ENG LIM EXPIRE", meaning: "Associated engine exceeded 2.5 min OEI rating" },
  { caption: "1(2) ENG MODE SEL", meaning: "Associated engine MODE switch failed" },
  { caption: "1(2) ENG OIL TEMP", meaning: "Associated engine oil overtemp (> 140 degC)" },
  { caption: "EXT PWR DOOR", meaning: "External Power door open" },
  { caption: "1(2) FCU FAIL", meaning: "Associated fuel contents gauging unit failed" },
  { caption: "1(2) FCU TEST FAIL", meaning: "Associated fuel contents gauging unit self test failed (only active on ground)" },
  { caption: "FDR FAIL", meaning: "Flight data recorder failed" },
  { caption: "1(2) FIRE DET", meaning: "Associated fire detect system failed" },
  { caption: "1(2) FMS FAIL", meaning: "Associated FMS failed" },
  { caption: "1(2) FMS/GPS MSCP", meaning: "Miscompare between associated FMS and GPS position data" },
  { caption: "FMS/GPS MSCP UNAVL", meaning: "FMS/GPS position comparison function not available" },
  { caption: "FPA MISCOMPARE", meaning: "Flight path angle miscompare (Phase 8 and later)" },
  { caption: "1(2) FUEL FILTER", meaning: "Associated fuel filter impending bypass" },
  { caption: "1(2) FUEL HEATER", meaning: "Fuel heater system failed" },
  { caption: "1(2) FUEL ICING", meaning: "Associated fuel temperature less than 5 degC" },
  { caption: "1(2) FUEL LOW", meaning: "Associated fuel level less that 92 kg" },
  { caption: "1(2) FUEL LOW FAIL", meaning: "Associated fuel low sensor failed" },
  { caption: "1(2) FUEL PROBE", meaning: "Associated fuel contents probe failed" },
  { caption: "1(2) FUEL PUMP", meaning: "Associated fuel pump failed (< 0.6 bar)" },
  { caption: "1-2 FUEL PUMP", meaning: "Double fuel pumps failure (< 0.6 bar)" },
  { caption: "FWD(AFT) COND FAIL", meaning: "Crew(PAX) conditioner failure" },
  { caption: "1(2) GEN OVLD", meaning: "Associated DC Generator Overload (EPIC Phase 5, or later)" },
  { caption: "GPS FAIL", meaning: "Single/Double GPS Failure (incl. during Custom Approach Phase 8 and later)" },
  { caption: "HEATER FAIL", meaning: "Heater system failed" },
  { caption: "1(2) HOT START", meaning: "Associated engine ITT limits exceeded on engine starting" },
  { caption: "1(2) HYD MIN", meaning: "Associated hydraulic system fluid level low" },
  { caption: "1(2) HYD OIL PRESS", meaning: "Associated hydraulic system pressure low (less than 163 bar)" },
  { caption: "1(2) HYD OIL TEMP", meaning: "Associated hydraulic system overtemp (greater than 134 degC)" },
  { caption: "1(2)(4) HYD PUMP", meaning: "Associated hydraulic pump failed" },
  { caption: "HYD UTIL PRESS", meaning: "Utility hydraulic pressure low" },
  { caption: "IGB CHIP", meaning: "Intermediate gearbox chip detected" },
  { caption: "IGB CHIP FAIL", meaning: "Chip detector on intermediate gearbox failed" },
  { caption: "IGB OIL LOW", meaning: "Intermediate gearbox oil level low (only active on ground)" },
  { caption: "IGB OIL TEMP", meaning: "Intermediate gearbox oil overtemp (greater than 109 degC)" },
  { caption: "1(2) ITT LIMITER", meaning: "Associated ITT limiter not functioning" },
  { caption: "1(2) ITT MISCOMPARE", meaning: "Discrepancy between EEC and analog value of ITT" },
  { caption: "LANDING GEAR", meaning: "Landing gear retracted and aircraft below 150 ft AGL" },
  { caption: "LPV UNAVAIL", meaning: "LPV not available or loss of redundancy (EPIC Phase 7 and later)" },
  { caption: "MAIN BATT OFF", meaning: "Main battery off line" },
  { caption: "1(2) MAU OVHT", meaning: "Associated MAU overtemp" },
  { caption: "1(2) MCDU OVHT", meaning: "Associated MCDU overtemp" },
  { caption: "MGB CHIP MAST", meaning: "Main gearbox mast chip detected" },
  { caption: "MGB CHIP SUMP", meaning: "Main gearbox sump chip detected" },
  { caption: "MGB OIL FILTER", meaning: "Main gearbox oil filter in bypass" },
  { caption: "MGB OIL LOW", meaning: "Main gearbox oil level low (only active on ground)" },
  { caption: "1(2) MGB OIL PRESS", meaning: "Associated MGB engine input oil pressure low (less than 3.1 bar)" },
  { caption: "MISTRIM", meaning: "Linear actuators not re-centered by trim" },
  { caption: "1(2) MRC OVHT", meaning: "Modular Radio/NAV unit overheat" },
  { caption: "1(2) NF MISCOMPARE", meaning: "Discrepancy between EEC and analogue value of NF" },
  { caption: "1(2) NG MISCOMPARE", meaning: "Discrepancy between EEC and analog value of NG" },
  { caption: "NOSE WHL UNLK", meaning: "Nose wheel unlocked" },
  { caption: "NR MISCOMPARE", meaning: "Discrepancy between EEC and analogue value of NR" },
  { caption: "1(2) OVSPD", meaning: "Associated engine NF overspeed triggered" },
  { caption: "1(2) OVSPD DET", meaning: "Associated engine overspeed detection system failed" },
  { caption: "PARK BRK ON", meaning: "Park brake on" },
  { caption: "PARK BRK PRESS", meaning: "Park brake system low pressure" },
  { caption: "1(2) PITOT FAIL", meaning: "Associated pitot heating failed" },
  { caption: "1(2) PITOT HEAT OFF", meaning: "Associated pitot heating system switched off and OAT less than 4 degC" },
  { caption: "1(2) P(R)(Y) AP FAIL", meaning: "Associated AP Pitch, Roll or Yaw axis failed" },
  { caption: "1(2) P(R)(Y) AP OFF", meaning: "Associated AP Pitch, Roll or Yaw axis OFF" },
  { caption: "P(R)(Y) TRIM 1(2) FAIL", meaning: "Pitch, Roll or Yaw trim system failure" },
  { caption: "ROTOR BRK FAIL", meaning: "Rotor brake system in failure a failure condition" },
  { caption: "RPM SELECT", meaning: "RPM selector switch failed" },
  { caption: "1(2) SAS DEGRADED", meaning: "Associated SAS system degraded" },
  { caption: "SYS CONFIG FAIL", meaning: "Software or hardware system configuration error (only active on ground)" },
  { caption: "TGB CHIP", meaning: "Tail gearbox chip detected" },
  { caption: "TGB CHIP FAIL", meaning: "Tail gearbox chip detect system failed" },
  { caption: "TGB OIL LOW", meaning: "Tail gearbox oil low (only active on ground)" },
  { caption: "TGB OIL TEMP", meaning: "Tail gearbox oil overtemp (> 109 degC)" },
  { caption: "1(2) TQ LIMITER", meaning: "Associated engine torque limiter failed" },
  { caption: "1(2) TQ MISCOMPARE", meaning: "Discrepancy between EEC and analogue value of TQ" },
  { caption: "1(2) TRIM FAIL", meaning: "Trim system failed" },
  { caption: "VALIDATE CONFIG", meaning: "Software or hardware configuration needs validation." },
  { caption: "VENT FAIL", meaning: "Cockpit ventilation fan failed or nose avionic fans failure" },
  { caption: "VNE MISCOMPARE", meaning: "Miscompare between ADS 1 and 2 value of VNE" },
  { caption: "1(2) VHF COM OVHT", meaning: "Associated VHF radio overheat" },
  { caption: "1(2) WOW FAIL", meaning: "Associated Weight On Wheels (WOW) switch failed" },
  { caption: "XMSN OVTQ", meaning: "Main gearbox overtorque" }
]);

// --- PFD / MFD MESSAGES (QRH p.35-36) ---------------------------------------------------
export const QRH_PFD_MFD_MESSAGES = Object.freeze([
  { severity: "RED", message: "ATT FAIL", meaning: "Failure of attitude information (on associated side)" },
  { severity: "RED", message: "1(2)CASMSCP on PFD", meaning: "MAU 1 (MAU 2) CAS WARNING message list discrepancy" },
  { severity: "RED", message: "HDG FAIL", meaning: "Failure of heading information (on associated side)" },
  { severity: "RED", message: "RAD on display", meaning: "Double RAD ALT failure (incl. during Custom Approach with level segment)" },
  { severity: "RED", message: "VEL FAIL on compass display", meaning: "Double AHRS groundspeed failure" },
  { severity: "AMBER", message: "(1)(2)(3)(4) DU on attitude indicator", meaning: "Display unit graphics symbology malfunction" },
  { severity: "AMBER", message: "2.5m on side of PI", meaning: "Associated side engine in 2.5 minute rating; flashes 10 sec before 2.5 min limit expires" },
  { severity: "AMBER", message: "ADS1(2) on attitude indicator", meaning: "Pilot and Copilot ADS information from the same source" },
  { severity: "AMBER", message: "AHRS1(2) on attitude indicator", meaning: "Pilot and Copilot attitude information from the same source" },
  { severity: "AMBER", message: "ALT on altitude display tape", meaning: "Miscompare between ADS 1 & 2 for altitude information (+/-150 ft)" },
  { severity: "AMBER", message: "ATT on attitude indicator", meaning: "Miscompare between AHRS 1 & 2 for Pitch and Roll information" },
  { severity: "AMBER", message: "1(2)CASMSCP on PFD", meaning: "MAU 1 (MAU 2) CAS CAUTION message list discrepancy" },
  { severity: "AMBER", message: "DG1(2)", meaning: "Pilot and Copilot heading information from the same source and selection of AHRS 1(2)" },
  { severity: "AMBER", message: "FD FAIL on PFD", meaning: "Dual Flight Director failure" },
  { severity: "AMBER", message: "HDG on attitude indicator", meaning: "Miscompare between AHRS 1 & 2 for Heading information (+/-10 deg heading)" },
  { severity: "AMBER", message: "HTML on attitude indicator", meaning: "Aircraft passed Safety Height and/or Ultimate Fly Up Limit (EPIC Phase 5, or later)" },
  { severity: "AMBER", message: "IAS on airspeed tape", meaning: "Miscompare between ADS 1 & 2 airspeed information (+/-20 kts)" },
  { severity: "AMBER", message: "LOC on HSI", meaning: "Miscompare between LOC Lateral and/or Vertical deviation" },
  { severity: "AMBER", message: "MAG 1(2)", meaning: "Pilot and Copilot heading information from the same source and selection of AHRS 1(2)" },
  { severity: "AMBER", message: "1(2) MAU", meaning: "Associated MAU degraded" },
  { severity: "AMBER", message: "MIN on attitude indicator", meaning: "Altitude equal or less than decision height (DH)" },
  { severity: "AMBER", message: "LOC/GS on HSI", meaning: "Miscompare between navigation LOC/GS information from NAV 1 and NAV 2" },
  { severity: "AMBER", message: "OAT ##degC amber on PFD", meaning: "Miscompare between the two OAT probes is 6 degC or greater (EPIC Phase 5, or later)" },
  { severity: "AMBER", message: "PITCH on attitude indicator", meaning: "Miscompare between AHRS 1 & 2 for Pitch information" },
  { severity: "AMBER", message: "RAD 1(2) on RAD ALT display", meaning: "RAD ALT failure, on double RAD ALT system, reconfiguration to functioning system" },
  { severity: "AMBER", message: "RAD on RAD ALT display", meaning: "Miscompare between MAU 1 & 2 Radio Altimeter altitude information" },
  { severity: "AMBER", message: "ROLL on attitude indicator", meaning: "Miscompare between AHRS 1 & 2 for Roll information" },
  { severity: "AMBER", message: "VEL on compass display", meaning: "Miscompare between AHRS 1 & 2 GS data when groundspeed below 20 kts (EPIC Phase 5, or later)" },
  { severity: "AMBER", message: "VTA on attitude indicator", meaning: "During VGP approach when RAD ALT height between MAP and MAP+100 ft" }
]);
