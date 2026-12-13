import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { summarizeCompliance } from "../domain/documentCompliance.js";
import { acknowledgeDocument, DOCUMENT_CATEGORIES, DOCUMENT_DEPARTMENTS, getRevisionCompliance, listDocuments, openDocument, publishDocumentRevision, sendRevisionReminders } from "../services/documentService.js";

function dateAfter(days) { const value = new Date(); value.setDate(value.getDate() + days); return value.toISOString().slice(0, 10); }
const initialForm = { documentCode: "", title: "", department: "Flight Operations", category: "Manual", revisionNo: "", effectiveDate: new Date().toISOString().slice(0, 10), reviewDueDate: dateAfter(365), acknowledgementDueDate: dateAfter(7), applicableDepartments: ["Flight Operations"], description: "", changeSummary: "" };

export default function Documents() {
  const { profile } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [department, setDepartment] = useState("ALL");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [file, setFile] = useState(null);
  const [complianceDocument, setComplianceDocument] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [complianceLoading, setComplianceLoading] = useState(false);
  const [reminding, setReminding] = useState(false);
  const canPublish = ["admin", "safety_manager"].includes(String(profile?.role || "").toLowerCase());

  async function load() {
    try { setLoading(true); setError(""); setDocuments(await listDocuments()); }
    catch (err) { setError(err?.message || "ไม่สามารถโหลดเอกสารได้ กรุณาตรวจสอบว่าได้ติดตั้งฐานข้อมูลโมดูลแล้ว"); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => documents.filter((item) => {
    const matchesDepartment = department === "ALL" || item.department === department;
    const needle = search.trim().toLowerCase();
    return matchesDepartment && (!needle || [item.document_code, item.title, item.category, item.revision?.revision_no].some((value) => String(value || "").toLowerCase().includes(needle)));
  }), [documents, department, search]);
  const pending = documents.filter((item) => item.revision?.requires_acknowledgement && !item.acknowledgement?.acknowledged_at).length;
  const reviewDue = documents.filter((item) => item.revision?.review_due_date && new Date(`${item.revision.review_due_date}T23:59:59`) <= new Date(Date.now() + 30 * 86400000)).length;
  const departments = [...new Set(documents.map((item) => item.department))];
  const complianceSummary = summarizeCompliance(assignments, complianceDocument?.revision?.acknowledgement_due_date);

  async function handleOpen(item) { try { setError(""); await openDocument(item); await load(); } catch (err) { setError(err?.message || "ไม่สามารถเปิดเอกสารได้"); } }
  async function handleAcknowledge(item) { try { setError(""); await acknowledgeDocument(item.revision.id); setMessage(`รับทราบ ${item.document_code} Rev. ${item.revision.revision_no} แล้ว`); await load(); } catch (err) { setError(err?.message || "ไม่สามารถบันทึกการรับทราบได้"); } }
  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) return setError("กรุณาเลือกไฟล์เอกสาร");
    try { setError(""); setMessage(""); await publishDocumentRevision(form, file); setMessage("เผยแพร่เอกสาร revision ใหม่และกำหนดผู้รับทราบเรียบร้อยแล้ว"); setForm(initialForm); setFile(null); setShowUpload(false); await load(); }
    catch (err) { setError(err?.message || "ไม่สามารถเผยแพร่เอกสารได้"); }
  }
  function toggleApplicableDepartment(value) {
    setForm((current) => ({ ...current, applicableDepartments: current.applicableDepartments.includes(value) ? current.applicableDepartments.filter((item) => item !== value) : [...current.applicableDepartments, value] }));
  }
  async function showCompliance(item) {
    try { setComplianceDocument(item); setComplianceLoading(true); setError(""); setAssignments(await getRevisionCompliance(item.revision.id)); }
    catch (err) { setError(err?.message || "ไม่สามารถโหลดสถานะการรับทราบได้"); }
    finally { setComplianceLoading(false); }
  }
  async function handleReminder() {
    try { setReminding(true); setError(""); const count = await sendRevisionReminders(complianceDocument.revision.id); setMessage(`ส่งการแจ้งเตือนในแอปให้ผู้ที่ยังไม่รับทราบ ${count} คนแล้ว`); setAssignments(await getRevisionCompliance(complianceDocument.revision.id)); }
    catch (err) { setError(err?.message || "ไม่สามารถส่งการแจ้งเตือนได้"); }
    finally { setReminding(false); }
  }

  return <div className="document-control">
    <div className="page-heading"><div><h1>Document Control</h1><p>คลังเอกสารควบคุม แยกตามแผนก พร้อมติดตามการอ่านและรับทราบ revision ใหม่</p></div>{canPublish && <button onClick={() => setShowUpload((value) => !value)}>{showUpload ? "ยกเลิก" : "+ เพิ่ม Revision"}</button>}</div>
    <div className="document-metrics"><article><span>เอกสารที่เข้าถึงได้</span><strong>{documents.length}</strong></article><article className={pending ? "attention" : ""}><span>รอรับทราบ</span><strong>{pending}</strong></article><article className={reviewDue ? "attention" : ""}><span>ทบทวนภายใน 30 วัน</span><strong>{reviewDue}</strong></article><article><span>แผนกของฉัน</span><strong>{profile?.department || "—"}</strong></article></div>
    {error && <div className="error-message">{error}</div>}{message && <div className="status-message">{message}</div>}
    {showUpload && <form className="panel document-upload form-grid" onSubmit={handleSubmit}>
      <div className="full"><h2>เผยแพร่เอกสาร / Revision ใหม่</h2><p>ใช้รหัสเอกสารและแผนกเดิมเพื่อเพิ่ม revision ใหม่ในเอกสารเดิม</p></div>
      <label>รหัสเอกสาร<input required value={form.documentCode} onChange={(e) => setForm({...form, documentCode:e.target.value})} placeholder="เช่น FOM-001" /></label>
      <label>ชื่อเอกสาร<input required value={form.title} onChange={(e) => setForm({...form, title:e.target.value})} /></label>
      <label>แผนกเจ้าของเอกสาร<select value={form.department} onChange={(e) => setForm({...form, department:e.target.value})}>{DOCUMENT_DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>หมวดหมู่<select value={form.category} onChange={(e) => setForm({...form, category:e.target.value})}>{DOCUMENT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Revision<input required value={form.revisionNo} onChange={(e) => setForm({...form, revisionNo:e.target.value})} placeholder="เช่น 03" /></label>
      <label>วันที่มีผล<input required type="date" value={form.effectiveDate} onChange={(e) => setForm({...form, effectiveDate:e.target.value})} /></label>
      <label>วันครบกำหนดทบทวน<input required type="date" min={form.effectiveDate} value={form.reviewDueDate} onChange={(e) => setForm({...form, reviewDueDate:e.target.value})} /></label>
      <label>วันครบกำหนดรับทราบ<input required type="date" min={new Date().toISOString().slice(0, 10)} value={form.acknowledgementDueDate} onChange={(e) => setForm({...form, acknowledgementDueDate:e.target.value})} /></label>
      <fieldset className="full department-checklist"><legend>แผนกที่ต้องรับทราบ</legend>{DOCUMENT_DEPARTMENTS.map((item) => <label key={item}><input type="checkbox" checked={form.applicableDepartments.includes(item)} onChange={() => toggleApplicableDepartment(item)} />{item}</label>)}</fieldset>
      <label className="full">สรุปการเปลี่ยนแปลง<textarea rows="3" value={form.changeSummary} onChange={(e) => setForm({...form, changeSummary:e.target.value})} /></label>
      <label className="full">ไฟล์เอกสาร<input required type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
      <div className="form-actions full"><button type="submit">เผยแพร่และส่งให้รับทราบ</button></div>
    </form>}
    {canPublish && complianceDocument && <section className="panel compliance-panel">
      <div className="panel-header"><div><h2>สถานะการรับทราบ</h2><p>{complianceDocument.document_code} · Rev. {complianceDocument.revision.revision_no} · ครบกำหนด {complianceDocument.revision.acknowledgement_due_date ? new Date(`${complianceDocument.revision.acknowledgement_due_date}T00:00:00`).toLocaleDateString("th-TH") : "—"}</p></div><button className="secondary" onClick={() => setComplianceDocument(null)} aria-label="ปิด">×</button></div>
      <div className="compliance-metrics"><span>ทั้งหมด <b>{complianceSummary.total}</b></span><span className="complete">รับทราบแล้ว <b>{complianceSummary.acknowledged}</b></span><span className="pending">ยังไม่รับทราบ <b>{complianceSummary.pending}</b></span><span className="overdue">เกินกำหนด <b>{complianceSummary.overdue}</b></span></div>
      {complianceLoading ? <div className="empty-state">กำลังโหลดสถานะ...</div> : <div className="table-wrap"><table><thead><tr><th>พนักงาน</th><th>แผนก</th><th>อ่านเมื่อ</th><th>สถานะ</th><th>เตือนล่าสุด</th></tr></thead><tbody>{assignments.map((item) => <tr key={item.user_id}><td>{item.assignee_name}</td><td>{item.department}</td><td>{item.read_at ? new Date(item.read_at).toLocaleString("th-TH") : "—"}</td><td>{item.acknowledged_at ? <span className="compliance-status complete">รับทราบแล้ว</span> : <span className="compliance-status pending">ยังไม่รับทราบ</span>}</td><td>{item.last_reminded_at ? `${new Date(item.last_reminded_at).toLocaleString("th-TH")} (${item.reminder_count})` : "—"}</td></tr>)}</tbody></table></div>}
      <div className="compliance-actions"><button disabled={reminding || complianceSummary.pending === 0} onClick={handleReminder}>{reminding ? "กำลังส่ง..." : `ส่งแจ้งเตือน ${complianceSummary.pending} คน`}</button></div>
    </section>}
    <section className="panel document-toolbar"><div className="department-tabs"><button className={department === "ALL" ? "active" : ""} onClick={() => setDepartment("ALL")}>ทั้งหมด</button>{departments.map((item) => <button className={department === item ? "active" : ""} key={item} onClick={() => setDepartment(item)}>{item}</button>)}</div><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหารหัส ชื่อ หมวดหมู่ หรือ revision..." /></section>
    <section className="document-list">{loading ? <div className="panel empty-state">กำลังโหลดเอกสาร...</div> : filtered.length ? filtered.map((item) => {
      const acknowledged = Boolean(item.acknowledgement?.acknowledged_at);
      return <article className={`panel document-card ${!acknowledged ? "unread" : ""}`} key={item.id}>
        <div className="document-icon">{item.category === "Manual" ? "M" : "D"}</div><div className="document-main"><div className="document-eyebrow"><span>{item.department}</span><span>{item.category}</span>{!acknowledged && <b>NEW REVISION</b>}</div><h2>{item.title}</h2><p>{item.document_code} · Rev. {item.revision?.revision_no || "—"} · มีผล {item.revision?.effective_date ? new Date(`${item.revision.effective_date}T00:00:00`).toLocaleDateString("th-TH") : "—"}</p>{item.revision?.review_due_date && <small>ทบทวนภายใน {new Date(`${item.revision.review_due_date}T00:00:00`).toLocaleDateString("th-TH")}</small>}{item.revision?.acknowledgement_due_date && <small>รับทราบภายใน {new Date(`${item.revision.acknowledgement_due_date}T00:00:00`).toLocaleDateString("th-TH")}</small>}{item.revision?.change_summary && <small>{item.revision.change_summary}</small>}</div>
        <div className="document-actions"><button className="secondary" onClick={() => handleOpen(item)}>อ่านเอกสาร</button>{canPublish && <button className="secondary" onClick={() => showCompliance(item)}>สถานะ</button>}{acknowledged ? <span className="acknowledged">✓ รับทราบแล้ว</span> : <button disabled={!item.acknowledgement?.read_at} title={!item.acknowledgement?.read_at ? "กรุณาเปิดอ่านเอกสารก่อน" : ""} onClick={() => handleAcknowledge(item)}>ยืนยันรับทราบ</button>}</div>
      </article>;
    }) : <div className="panel empty-state">ไม่พบเอกสารในหมวดที่เลือก</div>}</section>
  </div>;
}
