import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import AIAssistant from "../components/AIAssistant.jsx";
import { createReport } from "../services/reportService.js";
import { assessRisk } from "../domain/risk.js";
import { REPORT_TYPES, areasFor, eventsFor, typesFor } from "../config/reportFormCatalog.js";
import { formFor, missingRequired, splitReportValues, visibleFields, visibleSections } from "../config/reportTypeForms.js";
import { TemEditor } from "../components/TemSection.jsx";
import { emptyTem, hasTemContent, normalizeTem, validateTem } from "../domain/tem.js";
import { QRH_EVENT_GROUPS, QRH_EMERGENCY_SECTIONS, QRH_MALFUNCTION_SECTIONS, QRH_CAS_WARNING_MESSAGES, QRH_CAS_CAUTION_MESSAGES } from "../config/qrhEventCatalog.js";

const initial={report_type:"",area_of_occurrence:"",occurrence_type:"",event_classification:"",reporter_mode:"Named",event_date:new Date().toISOString().slice(0,10),damage_aircraft:"NO",likelihood:3,severity:3,qrh_group:"",qrh_section:"",qrh_topic:"",qrh_cas_message:"",tem:emptyTem()};
const likelihoodOptions=[[1,"Rare"],[2,"Unlikely"],[3,"Possible"],[4,"Likely"],[5,"Almost Certain"]];
const severityOptions=[[1,"Negligible"],[2,"Minor"],[3,"Moderate"],[4,"Major"],[5,"Catastrophic"]];
const QRH_SECTIONS_BY_GROUP={EMERGENCY:QRH_EMERGENCY_SECTIONS,MALFUNCTION:QRH_MALFUNCTION_SECTIONS};
const QRH_CAS_ALL=[...QRH_CAS_WARNING_MESSAGES.map(m=>({...m,kind:"WARNING"})),...QRH_CAS_CAUTION_MESSAGES.map(m=>({...m,kind:"CAUTION"}))];
const CLASSIFICATION_KEYS=["area_of_occurrence","occurrence_type","event_classification"];
const pad=n=>String(n).padStart(2,"0");

export default function NewReport(){
 const navigate=useNavigate(),[form,setForm]=useState(initial),[section,setSection]=useState("classification"),[error,setError]=useState(""),[saving,setSaving]=useState(false);
 const risk=useMemo(()=>assessRisk(form.likelihood,form.severity),[form.likelihood,form.severity]);
 const areas=areasFor(form.report_type),types=typesFor(form.report_type,form.area_of_occurrence),events=eventsFor(form.report_type,form.area_of_occurrence,form.occurrence_type);
 const typeForm=formFor(form.report_type);
 const typeSections=visibleSections(form.report_type,form);
 const tabs=[["classification","Classification"],...typeSections.map(s=>[s.key,s.title]),["narrative","Report & Risk"]];
 const isFlightOps=form.report_type==="Flight Operations Report";
 const temProblems=useMemo(()=>validateTem(form.tem),[form.tem]);
 const qrhSections=QRH_SECTIONS_BY_GROUP[form.qrh_group]||[];
 const qrhTopics=qrhSections.find(s=>s.key===form.qrh_section)?.topics||[];
 const current=typeSections.find(s=>s.key===section);
 const tabIndex=tabs.findIndex(([k])=>k===section);
 const nextKey=tabs[tabIndex+1]?.[0];
 function change(e){const{name,value}=e.target;setForm(c=>({...c,...(name==="report_type"?{area_of_occurrence:"",occurrence_type:"",event_classification:""}:{}),...(name==="area_of_occurrence"?{occurrence_type:"",event_classification:""}:{}),...(name==="occurrence_type"?{event_classification:""}:{}),...(name==="qrh_group"?{qrh_section:"",qrh_topic:""}:{}),...(name==="qrh_section"?{qrh_topic:""}:{}),[name]:["likelihood","severity"].includes(name)?Number(value):value}));}
 function applyAI(r){setForm(c=>{const type=r?.category||r?.report_type;const changed=type&&type!==c.report_type&&REPORT_TYPES.includes(type);return{...c,description:r?.english_translation||c.description,...(changed?{report_type:type,area_of_occurrence:"",occurrence_type:"",event_classification:""}:{})};});}
 async function submit(e){
  e.preventDefault();if(saving)return;
  if(!form.report_type||!form.area_of_occurrence||!form.occurrence_type||(events.length>0&&!form.event_classification)){setSection("classification");setError("Complete the classification first.");return;}
  const missing=missingRequired(form.report_type,form);
  if(missing.length){setSection(missing[0].section);setError(`Please complete: ${missing.map(m=>m.label).join(", ")}.`);return;}
  if(isFlightOps&&temProblems.length){setSection("qrh_tem");setError("Complete or remove the incomplete Threat & Error Management rows.");return;}
  setSaving(true);setError("");
  try{
   const{top,formData}=splitReportValues(form.report_type,form);
   const form_data={...formData};
   CLASSIFICATION_KEYS.forEach(k=>{if(form[k])form_data[k]=form[k];});
   if(isFlightOps){["qrh_group","qrh_section","qrh_topic","qrh_cas_message"].forEach(k=>{if(form[k])form_data[k]=form[k];});if(hasTemContent(form.tem))form_data.tem=normalizeTem(form.tem);}
   const report=await createReport({...top,report_type:form.report_type,likelihood:form.likelihood,severity:form.severity,is_confidential:form.area_of_occurrence==="Confidential Report",form_data});
   navigate(`/reports/${report.id}`);
  }catch(err){setError(err?.message||"Unable to submit the report.");}finally{setSaving(false);}
 }
 const next=()=>nextKey&&<div className="form-actions full"><button type="button" onClick={()=>{setError("");setSection(nextKey);}}>Continue →</button></div>;
 return <><div className="page-heading"><div><h1>Enter Safety Report</h1><p>Choose the kind of report first; the form then shows the sections for that kind of report.</p></div><span className={`risk ${risk.level.toLowerCase()}`}>INITIAL RISK: {risk.level} ({risk.score})</span></div><form className="panel form-grid structured-report-form" onSubmit={submit} noValidate>
 <div className="report-form-tabs full" role="tablist">{tabs.map(([k,l],i)=><button type="button" key={k} className={section===k?"active":""} disabled={!typeForm&&k!=="classification"} onClick={()=>{setError("");setSection(k);}}>{i+1}. {l}</button>)}</div>
 {section==="classification"&&<><Heading n="01" title="Classify the Report" copy="The kind of report decides which sections and fields you will be asked for."/><Select label="Kind of Report" name="report_type" value={form.report_type} options={REPORT_TYPES} change={change} required/><Select label="Area of Occurrence" name="area_of_occurrence" value={form.area_of_occurrence} options={areas} change={change} required/><Select label="Type of Occurrence" name="occurrence_type" value={form.occurrence_type} options={types} change={change} required/>{events.length>0&&<Select label="Event Classification" name="event_classification" value={form.event_classification} options={events} change={change} required/>}{form.area_of_occurrence==="Confidential Report"&&<p className="moc-hint full">Confidential reports are visible only to the safety team.</p>}{typeForm&&next()}</>}
 {current&&!current.custom&&<><Heading n={pad(tabIndex+1)} title={current.title} copy={current.copy}/>{visibleFields(current,form).map(f=><SchemaField key={f.name} field={f} form={form} change={change}/>)}{next()}</>}
 {current?.custom==="flight_operations"&&<><Heading n={pad(tabIndex+1)} title={current.title} copy={current.copy}/><QrhReferencePicker form={form} change={change} qrhSections={qrhSections} qrhTopics={qrhTopics}/><TemEditor value={form.tem} onChange={tem=>setForm(c=>({...c,tem}))} problems={temProblems}/>{next()}</>}
 {section==="narrative"&&typeForm&&<><Heading n={pad(tabIndex+1)} title="Report Text & Initial Risk" copy="Describe what happened and give your first view of the risk."/>{typeForm.text.map(f=><SchemaField key={f.name} field={f} form={form} change={change}/>)}<Select label="Likelihood" name="likelihood" value={form.likelihood} options={likelihoodOptions.map(([v,l])=>`${v} — ${l}`)} values={likelihoodOptions.map(([v])=>v)} change={change}/><Select label="Severity" name="severity" value={form.severity} options={severityOptions.map(([v,l])=>`${v} — ${l}`)} values={severityOptions.map(([v])=>v)} change={change}/><label>Risk score<input value={risk.score} readOnly/></label><div className="full"><AIAssistant sourceText={form.description||""} onApply={applyAI}/></div><div className="form-actions full"><button disabled={saving}>{saving?"Submitting...":"Save & Submit Report"}</button></div></>}
 {error&&<div className="error-message full">{error}</div>}
 </form></>;
}
function Heading({n,title,copy}){return <div className="form-section-heading full"><span>{n}</span><div><h2>{title}</h2><p>{copy}</p></div></div>}
function SchemaField({field,form,change}){
 const value=form[field.name]??"";
 const label=<span>{field.label}{field.required&&<span className="required-mark" aria-hidden="true"> *</span>}</span>;
 if(field.type==="textarea")return <label className={field.full?"full":""}>{label}<textarea rows={field.rows||3} name={field.name} value={value} onChange={change} required={field.required}/></label>;
 if(field.type==="select")return <Select label={label} name={field.name} value={value} options={field.options} change={change} required={field.required}/>;
 const listId=field.suggestions?`list-${field.name}`:undefined;
 return <label className={field.full?"full":""}>{label}<input type={field.type} name={field.name} value={value} onChange={change} required={field.required} list={listId} autoComplete={listId?"off":undefined}/>{listId&&<datalist id={listId}>{field.suggestions.map(o=><option key={o} value={o}/>)}</datalist>}</label>;
}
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
