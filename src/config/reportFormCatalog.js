// Report classification, mirrored from the operator's previous reporting system (iQSMS)
// on 2026-12-14. Four levels: kind of report -> area of occurrence -> type of occurrence
// -> event classification. Some branches stop at the type level; those have an empty
// event list and the event classification is then not required.
// Report-kind names are stored on every report: do not rename them without a data migration.

export const REPORT_TYPES = ["Aircraft Technical, Maintenance and Repair Report","Aviation Security Report","Facilities Maintenance Report","Flight Operations Report","HSE (General Safety) Report","Improvement Suggestion Report","Emergency Response Exercise Report"];

const FDM_EVENTS = ["FDME-01 Abnormal Lateral G","FDME-02 Abnormal Lateral G (ground)","FDME-03 Abnormal Lateral G (ground)","FDME-04 Abnormal Long G","FDME-05 Abnormal Longitudinal G (ground)","FDME-06 Abnormal Longitudinal G (ground)","FDME-07 Abnormal Rate of Climb","FDME-08 Aft Long Cyclic (Aft - Ground)(Post Landing)","FDME-09 Aft Long Cyclic (Aft - Ground)(Pre T/O)","FDME-10 ALT A Mode Engaged - IAS < 70Kts","FDME-11 ALT A Mode Engaged - IAS < 70Kts (On Dep)","FDME-12 ALT A Mode Engaged (<100ft)","FDME-13 ALT A Mode Engaged (<100ft) (On Dep)","FDME-14 Alt Hold Engaged - Below 100Ft","FDME-15 Alt Hold Engaged - Low Level (On Dep)","FDME-16 ALT Mode Engaged (<70kts)","FDME-17 ALT Mode Engaged (<70kts) (On Dep)","FDME-18 AP 1 Disengaged in Flight","FDME-19 AP 1 Disengaged in Flight","FDME-20 AP 2 Disengaged in Flight","FDME-21 AP Disengaged in Flight","FDME-22 AP Out - Inadvertent Take-Off","FDME-23 Downwind Approach (Offshore)","FDME-24 Downwind Approach (Onshore)","FDME-25 EGPWS - Dont Sink","FDME-26 EGPWS - Gear","FDME-27 EGPWS - Glideslope","FDME-28 EGPWS - Obstacle","FDME-29 EGPWS - Pull Up","FDME-30 EGPWS - Sink Rate","FDME-31 EGPWS - Tail Low","FDME-32 EGPWS - Tail Low","FDME-33 EGPWS - Terrain","FDME-34 EGPWS - Too Low","FDME-35 EGPWS Warning","FDME-36 ENG #1 Fail","FDME-37 ENG #2 Fail","FDME-38 Engine Fire Warning - Air","FDME-39 Engine Oil Temp High","FDME-40 Excessive Flare Offshore","FDME-41 Excessive Longitudinal Cyclic on Start","FDME-42 Excessive Longitudinal Cyclic on Start","FDME-43 Excessive Negative G","FDME-44 Excessive Ng Split","FDME-45 Excessive Pedal LH (Ground)","FDME-46 Excessive Pedal LH (Ground)","FDME-47 Excessive Pedal RH (Ground)","FDME-48 Excessive Pedal RH (Ground)","FDME-49 Excessive Positive G","FDME-50 Excessive power during taxi (post)","FDME-51 Excessive power during taxi (pre)","FDME-52 Excessive Roll on Ground","FDME-53 Excessive Roll on Ground","FDME-54 Excessive Roll on Ground","FDME-55 Excessive Roll on Ground","FDME-56 Excessive Wind Speed on Helideck","FDME-57 Excessive Wind Speed on Helideck","FDME-58 Fwd Long Cyclic (Fwd - Ground)(Post Landing)","FDME-59 Fwd Long Cyclic (Fwd - Ground)(Pre T/O)","FDME-60 Gear Warning (Not Down)","FDME-61 Glideslope Deviation Above","FDME-62 Go-Around Mode Engaged < 80 Kts","FDME-63 Go-Around Mode Engaged < 80 Kts (On Dep)","FDME-64 Groundspeed High (Offshore Approach)","FDME-65 Hard Landing","FDME-66 HDG Mode Engaged (<70kts)","FDME-67 HDG Mode Engaged (<70kts) (On Dep)","FDME-68 High Airspeed (Vno/Vne)","FDME-69 High Airspeed (Vno/Vne) (Power Off)","FDME-70 High Altitude","FDME-71 High G with NR=102 & IAS>90Kts","FDME-72 High Groundspeed (<100ft Gear Up)","FDME-73 High Groundspeed (<100ft)","FDME-74 High Nr - Power Off","FDME-75 High Nr - Power On","FDME-76 High Pitch Down (onshore take-off)","FDME-77 High Pitch Rate (Onshore take-off)","FDME-78 High Pitch Rate (Onshore take-off)","FDME-79 High Pitch Rate (rig take-off)","FDME-80 High Pitch Up Attitude","FDME-81 High Pitch-rate In Flight","FDME-82 High Pitch-up Attitude Offshore Approach","FDME-83 High Rotation Height (Rig Take-Off)","FDME-84 High Taxi Speed","FDME-85 High Taxi Speed","FDME-86 Hot Gas (Approach)","FDME-87 Hot Gas (Take Off)","FDME-88 IAS Hold Engaged - Below 100Ft","FDME-89 IAS Mode Engaged (Too Slow)","FDME-90 IAS Mode Engaged (Too Slow) (On Dep)","FDME-91 Late Gear Extension","FDME-92 Lateral Cyclic Excessive Left (Ground)","FDME-93 Lateral Cyclic Excessive Left (Ground)","FDME-94 Lateral Cyclic Excessive Right (Ground)","FDME-95 Lateral Cyclic Excessive Right (Ground)","FDME-96 Localiser Deviation Right","FDME-97 Low Airspeed (>500ft AGL)","FDME-98 Low Level with GS>100Kts","FDME-99 Low Nr - Power Off","FDME-100 Low Nr - Power On","FDME-101 Low Nr - Power On","FDME-102 Low Rotation Height (Rig Take-Off)","FDME-103 Low Rotation Height (Rig Take-Off)","FDME-104 Ng - 2/2.5 Min Rating Time OEI","FDME-105 Ng - Max Continuous Limit AEO","FDME-106 Ng - Max Continuous OEI","FDME-107 Ng - T/O Limit AEO","FDME-108 Ng - T/O Time Limit AEO","FDME-109 Ng - Transient Limit AEO","FDME-110 Ng - Transient Time Limit AEO","FDME-111 Ng - Transient Time OEI","FDME-112 Nose Down Offshore Dep","FDME-113 Nose Down Offshore Dep","FDME-114 NR High (IAS>90Kts)","FDME-115 NR High Selected (IAS>110Kts)","FDME-116 NR High Selected (IAS>90Kts)","FDME-117 Pilot Workload","FDME-118 Pitch Down Attitude","FDME-119 Pitch on Vessel (Offshore)","FDME-120 Pitch on Vessel (Offshore)","FDME-121 Power Check","FDME-122 Power Check","FDME-123 Rate of Descent High","FDME-124 Rate of Descent High (<30 kts)","FDME-125 Rate of Descent Offshore Approach","FDME-126 Rate of Descent Onshore Approach","FDME-127 Roll Attitude (<300ft AGL)","FDME-128 Roll Attitude (>300ft AGL)","FDME-129 Roll on Vessel (Offshore)","FDME-130 Roll on Vessel (Offshore)","FDME-131 Roll Rate High","FDME-132 Roll Rate High","FDME-133 Rotor Brake with High Nr","FDME-134 Rotor Brake with High Nr","FDME-135 T4 - 2/2.5 Min Rating Time OEI","FDME-136 T4 - Max Continuous Limit AEO","FDME-137 T4 - Max Continuous OEI","FDME-138 T4 - T/O Limit AEO","FDME-139 T4 - T/O Time Limit AEO","FDME-140 T4 - Transient Time Limit AEO","FDME-141 T4 - Transient Time OEI","FDME-142 T4 > Continuous Limit (start)","FDME-143 T4 Start - Transient Time","FDME-144 Tail Rotor Excessive (Ground)","FDME-145 TCAS Traffic Alert (<500 ft)","FDME-146 TCAS Traffic Alert (>500ft)","FDME-147 Torque - 2/2.5 Min Rating Time OEI","FDME-148 Torque - Max Continuous Limit AEO","FDME-149 Torque - Max Continuous Limit AEO","FDME-150 Torque - Max Continuous OEI","FDME-151 Torque - Transient Time OEI","FDME-152 Torque Split or Engine Out","FDME-153 Torque T/O Limit AEO","FDME-154 Torque Transient Limit AEO","FDME-155 Torque Transient Time Limit AEO","FDME-156 Training Flight","FDME-157 Unstable Approach (Heading) Onshore","FDME-158 Unstable Approach (Heading) Offshore","FDME-159 Unstable Approach (Rate of Descent) @300Ft","FDME-160 Unstable Approach (Rate of Descent) @500Ft","FDME-161 Unstable Approach (Rate of Descent) @300Ft","FDME-162 Unstable Approach (Rate of Descent) @500Ft","FDME-163 V/S Mode Active < 70kts","FDME-164 Vertical Speed Duration < 300ft AGL (Offshore App)","FDME-165 Vertical Speed Duration < 300ft AGL (Onshore App)","FDME-166 Vertical Speed Duration < 500ft AAL (Offshore App)","FDME-167 Vertical Speed Duration < 500ft AAL (Onshore App)","FDME-168 VS Hold Engaged - Below 100Ft","FDME-169 VS Hold Engaged - Below 100Ft (On Dep)","FDME-170 Pilot Workload Algorithm","FDME-171 Yaw Rate in Hover","FDME-172 Landing Windspeed (derived)","FDME-173 Landing Windspeed (Param)","FDME-174 Average Airspeed","FDME-175 Average Alt - Pressure Alt (1013mb)","FDME-176 Fuel Burn - During Cruise per engine","FDME-177 Total Fuel Burn - During Cruise"];

const HSE_HID_AREAS = ["Aviation Operations / ปฏิบัติการอากาศยาน","Environmental Impact / ผลกระทบต่อสิ่งแวดล้อม","Fire and Explosion / ไฟไหม้และการระเบิด","Injury and Illness / บาดเจ็บและการเจ็บป่วย","Motor Vehicle Crash / อุบัติเหตุด้านยานพาหนะ","Other / อื่น โปรดระบุ","Policy, Law Non-Compliance / การละเมิดกฎ","Process Upset / ระบบกระบวนการผลิตขัดข้อง","Property, Equipment Damage / ทรัพย์สินเสียหาย","Spill or Release / การรั่วไหลของก๊าซและของเหลว"];
const HSE_HID_TYPES = ["Chemical / สารเคมี","Electrical / ไฟฟ้า","Fall Hazard Management / การจัดการงานบนที่สูง","Housekeeping / ความเป็นระเบียบเรียบร้อย","Hygiene, Sanitation / อนามัยและความสะอาด","Labelling / Marking / Signs / ฉลาก, เครื่องหมาย, ป้าย","Lifting Appliances / อุปกรณ์การยก ผูกและเคลื่อนย้าย","Mechanical / เครื่องจักรกล","Other / อื่น โปรดระบุ","Personal Protective Equipment (PPE) / อุปกรณ์ความปลอดภัยส่วนบุคคล","Safety, Life Saving Equipment / อุปกรณ์ความปลอดภัย","Vehicles / ยานพาหนะ การขนส่ง","Walking, Surface, Railings, Ladders / ทางเดิน, บันได","Welding, Burning / งานเชื่อม, งานเกี่ยวกับความร้อน"];
const SUB_PEOPLE = ["Company Staff","Contractor / Outsource","Passenger","Visitor / Other"];
const FACILITY_OWNERS = ["The facilities belonging to the area owner","The facilities belonging to the company"];
const REQUESTS = ["Request to improve","Request to provide","Request to remove"];
const IMPROVEMENT_TOPICS = ["Communication","Manpower","Process, Procedure, Documentation","Tools, Equipment, Machine","Training and Competency","Other"];
const AVSEC_ITEMS = ["AUI","Firearm & Ammunition","Replica Weapons","Sharp Objects","Sporting Equipment","Tools"];
const ERE_EXERCISES = ["Bomb Threat (against aircraft operation) exercise","Bomb Threat (against parcel or property) exercise","Chemical spill exercise","Crowd control and Media handling exercise","Discovery of suspect or prohibited items exercise","Emergency number update exercise","Equipment malfunction and power failure exercise","Fire Evacuation exercise","Flooding + BCP exercise","Ground Transportation Accident exercise","Helicopter Overdue or accident exercise","High risk flight exercise","Hijack exercise","Hostage exercise","MEDEVAC exercise","Medical Case exercise","Next of Kin update and validity exercise","Other or Ad hoc","Radiation exercise","Sabotage exercise","Security breach exercise","Stop work exercise"];

const each = (keys, value) => Object.fromEntries(keys.map((k) => [k, typeof value === "function" ? value(k) : value]));
const leaves = (keys) => each(keys, []);

export const REPORT_CLASSIFICATION = {
  "Flight Operations Report": {
    "Confidential Report": { "Confidential Report": ["Confidential Report"] },
    "FDM Event": { "FDM Event": FDM_EVENTS },
    "Flight Operations": {
      "Aircraft": ["Abnormal Vibration","AFCS (Automatic Flight Control System)","Aircraft Structure","Additional Equipment","Avionics Systems","Brake System","Engine Shutdown","Environmental Control System","Electrical System","External / Internal Lighting","Fire Warning System","Flight Controls","Fuel System","Hydraulic System","Landing Gear","PFD / MFD Message(s)","Power Plant","Rotor Brake","Rotor and Transmission","Others (specify)"],
      "Other Personnel and Equipment": ["ATC","Coordination / Communication","Dangerous Goods","Decision Making","Defect (specify)","Fire Extinguishing / Oxygen","Ground Support / Ramp","Other Traffic","Physical and Mental","Procedural","Situation Awareness","Technical Knowledge / Skills / Experience","Others (specify)"],
      "Pilot": ["Crew Coordination / Communication","Decision Making","Physical and Mental","Procedural","Situation Awareness","Technical Knowledge / Skills / Experience","Others (specify)"],
      "Weather / External Condition": ["Aerodrome Facilities","Climb Out / Approach","Diversion","FOD / Bird / Live Animal","Fog, Mist, Haze, Smoke","Heavy Precipitation","Landing / Surrounding","Low Visibility","Take Off / Surrounding","Thunderstorm","Turbulence","Wind Gust / Wind Shear","Others (specify)"]
    }
  },
  "HSE (General Safety) Report": {
    "Confidential Report": { "Confidential Report": ["Confidential Report"] },
    "Hazard Identification Report (HID)": each(HSE_HID_AREAS, HSE_HID_TYPES),
    "Safe and Unsafe Behaviour (SUB)": { "Safe Behaviour": SUB_PEOPLE, "Unsafe Behaviour": SUB_PEOPLE }
  },
  "Aircraft Technical, Maintenance and Repair Report": {
    "Confidential Report": leaves(["Confidential Report"]),
    "Continuing Airworthiness": leaves(["Airworthiness Review","Documents"]),
    "Engineering": leaves(["Human Factors","Procedure / Document","Property Damage","Other"]),
    "Logistics": leaves(["Discrepancy","Other"])
  },
  "Facilities Maintenance Report": each(["Hangar","Office","Other Area"], () => ({ "Fixing or Repairing": FACILITY_OWNERS, "Request to provide": FACILITY_OWNERS, "Request to remove": FACILITY_OWNERS })),
  "Improvement Suggestion Report": {
    ...each(["Account and Financial","Administrator","Commercial","Engineering","Facilities","Human Resources"], () => each(REQUESTS, IMPROVEMENT_TOPICS)),
    ...each(["Flight Operations","IT","Logistics","Office of Management","Quality Assurance","Safety"], () => leaves(REQUESTS))
  },
  "Aviation Security Report": each(["Aircraft","Check-In (CPOC Building)","Check-In (PTTEP Building)","Hangar","In-Flight","Office","Ramp","Other"], () => leaves(AVSEC_ITEMS)),
  "Emergency Response Exercise Report": each(ERE_EXERCISES, () => leaves(["Finding","Recommendation"]))
};

export function areasFor(reportType) {
  return Object.keys(REPORT_CLASSIFICATION[reportType] || {});
}

export function typesFor(reportType, area) {
  return Object.keys(REPORT_CLASSIFICATION[reportType]?.[area] || {});
}

export function eventsFor(reportType, area, type) {
  return REPORT_CLASSIFICATION[reportType]?.[area]?.[type] || [];
}

export const OCCURRENCE_AREAS = Object.fromEntries(REPORT_TYPES.map((t) => [t, areasFor(t)]));

// Aircraft on the operator's register in iQSMS (2026-12-14).
export const AIRCRAFT = ["HS-UOA","HS-UOL","HS-UOM","HS-UON","HS-PDG","Third Party","Not Applicable"];
export const CUSTOMERS = ["PTTEP","PRP","CPOC","CHOC","Valeura Energy","Other Contractor","Not Applicable"];
