import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AIAssistant from "../components/AIAssistant.jsx";
import { createReport } from "../services/reportService.js";
import { assessRisk } from "../domain/risk.js";
import { AIRCRAFT, CUSTOMERS, EVENT_CLASSIFICATIONS, OCCURRENCE_AREAS, OCCURRENCE_TYPES, REPORT_TYPES } from "../config/reportFormCatalog.js";
import { TemEditor } from "../components/TemSection.jsx";
import { emptyTem, hasTemContent, normalizeTem, validateTem } from "../domain/tem.js";
import { QRH_EVENT_GROUPS, QRH_EMERGENCY_SECTIONS, QRH_MALFUNCTION_SECTIONS, QRH_CAS_WARNING_MESSAGES, QRH_CAS_CAUTION_MESSAGES } from "../config/qrhEventCatalog.js";

const initial={title:"",event_date:new Date().toISOString().slice(0,10),event_time:"",location:"",aircraft_registration:"",report_type:"",department:"",area_of_occurrence:"",occurrence_type:"",event_classification:"",reporter_display:"",commander:"",departure:"",destination:"",departure_datetime:"",arrival_datetime:"",flight_number:"",phase_of_flight:"",customer:"",weather:"",damage_aircraft:"NO",description:"",immediate_action:"",likelihood:3,severity:3,qrh_group:"",qrh_section:"",qrh_topic:"",qrh_cas_message:"",tem:emptyTem()};
const likelihoodOptions=[[1,"Rare"],[2,"Unlikely"],[3,"Possible"],[4,"Likely"],[5,"Almost Certain"]];
const severityOptions=[[1,"Negligible"],[2,"Minor"],[3,"Moderate"],[4,"Major"],[5,"Catastrophic"]];
const sections=[["classification","1. Classification"],["general","2. General Information"],["flight","3. Operational Details"],["narrative","4. Report & Risk"]];
const QRH_SECTIONS_BY_GROUP={EMERGENCY:QRH_EMERGENCY_SECTIONS,MALFUNCTION:QRH_MALFUNCTION_SECTIONS};
const QRH_CAS_ALL=[...QRH_CAS_WARNING_MESSAGES.map(m=>({...m,kind:"WARNING"})),...QRH_CAS_CAUTION_MESSAGES.map(m=>({...m,kind:"CAUTION"}))];

export default function NewReport(){
 const navigate=useNavigate(),[form,setForm]=useState(initial),[section,setSection]=useState("classification"),[error,setError]=useState(""),[saving,setSaving]=useState(false);
 const risk=useMemo(()=>assessRisk(form.likelihood,form.severity),[form.likelihood,form.severity]);
 const areas=OCCURRENCE_AREAS[form.report_type]||[],types=OCCURRENCE_TYPES[form.area_of_occurrence]||(form.area_of_occurrence?["General","Other"]:[]),events=EVENT_CLASSIFICATIONS[form.occurrence_type]||(form.occurrence_type?["Unsafe Act","Unsafe Condition","Equipment","Procedure","Other"]:[]);
 const isFlightOps=form.report_type==="Flight Operations Report";
 const temProblems=useMemo(()=>validateTem(form.tem),[form.tem]);
 const qrhSections=QRH_SECTIONS_BY_GROUP[form.qrh_group]||[];
 const qrhTopics=qrhSections.find(s=>s.key===form.qrh_section)?.topics||[];
 function change(e){const{name,value}=e.target;setForm(c=>({...c,...(name==="report_type"?{area_of_occurrence:"",occurrence_type:"",event_classification:""}:{}),...(name==="area_of_occurrence"?{occurrence_type:"",event_classification:""}:{}),...(name==="occurrence_type"?{event_classification:""}:{}),...(name==="qrh_group"?{qrh_section:"",qrh_topic:""}:{}),...(name==="qrh_section"?{qrh_topic:""}:{}),[name]:["likelihood","severity"].includes(name)?Number(value):value}));}
 function applyAI(r){setForm(c=>({...c,description:r?.english_translation||c.description,report_type:r?.category||r?.report_type||c.report_type}));}
 async function submit(e){e.preventDefault();if(saving)return;if(isFlightOps&&temProblems.length){setSection("flight");setError("Complete or remove the incomplete Threat & Error Management rows.");return;}setSaving(true);setError("");try{const form_data={};["area_of_occurrence","occurrence_type","event_classification","reporter_display","commander","departure","destination","departure_datetime","arrival_datetime","flight_number","phase_of_flight","customer","weather","damage_aircraft","qrh_group","qrh_section","qrh_topic","qrh_cas_message"].forEach(k=>form_data[k]=form[k]);if(isFlightOps&&hasTemContent(form.tem))form_data.tem=normalizeTem(form.tem);const report=await createReport({...form,form_data,risk_score:risk.score});navigate(`/reports/${report.id}`);}catch(err){setError(err?.message||"Unable to submit the report.");}finally{setSaving(false);}}
 const next=k=><div className="form-actions full"><button type="button" onClick={()=>setSection(k)}>Continue →</button></div>;
 return <><div className="page-heading"><div><h1>Enter Safety Report</h1><p>Classify the occurrence, complete the relevant sections, then submit to Gate Keeper.</p></div><span className={`risk ${risk.level.toLowerCase()}`}>INITIAL RISK: {risk.level} ({risk.score})</span></div><form className="panel form-grid structured-report-form" onSubmit={submit}>
 <div className="report-form-tabs full" role="tablist">{sections.map(([k,l])=><button type="button" key={k} className={section===k?"active":""} onClick={()=>setSection(k)}>{l}</button>)}</div>
 {section==="classification"&&<><Heading n="01" title="Classify the Report" copy="Select the hierarchy used to route the report and load relevant fields."/><Select label="Kind of Report" name="report_type" value={form.report_type} options={REPORT_TYPES} change={change} required/><Select label="Area of Occurrence" name="area_of_occurrence" value={form.area_of_occurrence} options={areas} change={change} required/><Select label="Type of Occurrence" name="occurrence_type" value={form.occurrence_type} options={types} change={change} required/><Select label="Event Classification" name="event_classification" value={form.event_classification} options={events} change={change} required/>{next("general")}</>}
 {section==="general"&&<><Heading n="02" title="General Information" copy="Reporter, occurrence, aircraft and organisational information."/><Field label="Reporter name / Anonymous" name="reporter_display" form={form} change={change}/><Field label="Report title" name="title" form={form} change={change} required/><Field label="Occurrence date" name="event_date" type="date" form={form} change={change} required/><Field label="Occurrence time (UTC)" name="event_time" type="time" form={form} change={change}/><Field label="Location / Base" name="location" form={form} change={change} required/><Select label="Aircraft Registration" name="aircraft_registration" value={form.aircraft_registration} options={AIRCRAFT} change={change}/><Select label="Department" name="department" value={form.department} options={["Flight Operations","Ground Operations","Engineering","Safety","Security","Administration"]} change={change}/>{next("flight")}</>}
 {section==="flight"&&<><Heading n="03" title="Flight / Operational Details" copy="Complete aviation fields where applicable; otherwise leave blank."/><Field label="Commander" name="commander" form={form} change={change}/><Field label="Flight number" name="flight_number" form={form} change={change}/><Field label="Departure" name="departure" form={form} change={change}/><Field label="Destination" name="destination" form={form} change={change}/><Field label="Date / Time of Departure" name="departure_datetime" type="datetime-local" form={form} change={change}/><Field label="Date / Time of Arrival" name="arrival_datetime" type="datetime-local" form={form} change={change}/><Select label="Phase of Flight" name="phase_of_flight" value={form.phase_of_flight} options={["Pre-flight","Taxi","Take-off","Climb","Cruise","Approach","Landing","Ground / Post-flight","Not Applicable"]} change={change}/><Select label="Customer" name="customer" value={form.customer} options={CUSTOMERS} change={change}/><label className="full">Meteorological Conditions<textarea rows="3" name="weather" value={form.weather} onChange={change}/></label><Select label="Damage to Aircraft?" name="damage_aircraft" value={form.damage_aircraft} options={["NO","YES","UNKNOWN"]} change={change}/>
  {isFlightOps&&<QrhReferencePicker form={form} change={change} qrhSections={qrhSections} qrhTopics={qrhTopics}/>}
  {isFlightOps&&<TemEditor value={form.tem} onChange={tem=>setForm(c=>({...c,tem}))} problems={temProblems}/>}
  {next("narrative")}</>}
 {section==="narrative"&&<><Heading n="04" title="Report Text & Initial Risk" copy="Describe what happened, why it happened and immediate action taken."/><label className="full">What happened? / Report description<textarea rows="7" name="description" value={form.description} onChange={change} required/></label><label className="full">Immediate action taken<textarea rows="3" name="immediate_action" value={form.immediate_action} onChange={change}/></label><Select label="Likelihood" name="likelihood" value={form.likelihood} options={likelihoodOptions.map(([v,l])=>`${v} — ${l}`)} values={likelihoodOptions.map(([v])=>v)} change={change}/><Select label="Severity" name="severity" value={form.severity} options={severityOptions.map(([v,l])=>`${v} — ${l}`)} values={severityOptions.map(([v])=>v)} change={change}/><label>Risk score<input value={risk.score} readOnly/></label><div className="full"><AIAssistant sourceText={form.description} onApply={applyAI}/></div>{error&&<div className="error-message full">{error}</div>}<div className="form-actions full"><button disabled={saving}>{saving?"Submitting...":"Save & Submit Report"}</button></div></>}
 </form></>;
}
function Heading({n,title,copy}){return <div className="form-section-heading full"><span>{n}</span><div><h2>{title}</h2><p>{copy}</p></div></div>}
function Field({label,name,type="text",form,change,required=false}){return <label>{label}<input type={type} name={name} value={form[name]} onChange={change} required={required}/></label>}
function Select({label,name,value,options,values,change,required=false}){return <label>{label}<select name={name} value={value} onChange={change} required={required}><option value="">Please select</option>{options.map((o,i)=><option key={String(o)} value={values?values[i]:o}>{o}</option>)}</select></label>}

function QrhReferencePicker({form,change,qrhSections,qrhTopics}){
 const selectedCas=QRH_CAS_ALL.find(m=>m.caption===form.qrh_cas_message);
 return <fieldset className="full qrh-reference-block">
  <legend>QRH Reference (optional) — classify against the AW139 QRH Emergency/Malfunction Procedures and CAS message this occurrence relates to, if applicable.</legend>
  <label>QRH Section
   <select name="qrh_group" value={form.qrh_group} onChange={change}>
    <option value="">Not applicable</option>
    {QRH_EVENT_GROUPS.map(g=><option key={g.key} value={g.key}>{g.label}</option>)}
   </select>
  </label>
  <label>Procedure Group
   <select name="qrh_section" value={form.qrh_section} onChange={change} disabled={!form.qrh_group}>
    <option value="">Please select</option>
    {qrhSections.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
   </select>
  </label>
  <label>Specific Topic
   <select name="qrh_topic" value={form.qrh_topic} onChange={change} disabled={!form.qrh_section}>
    <option value="">Please select</option>
    {qrhTopics.map(t=><option key={t} value={t}>{t}</option>)}
   </select>
  </label>
  <label className="full">CAS Message Displayed (if any)
   <input list="qrh-cas-messages" name="qrh_cas_message" value={form.qrh_cas_message} onChange={change} placeholder="Start typing a CAS caption, e.g. 1(2) ENG OUT, MGB OIL TEMP..." autoComplete="off"/>
   <datalist id="qrh-cas-messages">{QRH_CAS_ALL.map(m=><option key={m.caption} value={m.caption}>{m.kind} — {m.meaning}</option>)}</datalist>
  </label>
  {selectedCas&&<p className="qrh-cas-meaning full"><strong className={selectedCas.kind==="WARNING"?"qrh-cas-warning":"qrh-cas-caution"}>{selectedCas.kind}</strong> {selectedCas.meaning}</p>}
 </fieldset>;
}
