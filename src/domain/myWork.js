// Collects one person's open work across every module into a single list.
// Pure: takes rows already loaded (and already filtered by database access rules)
// and decides which of them need this person to act.
import { audienceIncludes, requiresAcknowledgement } from "./documents.js";
import { caaStatus, isProcessor } from "./reportProcessing.js";

const MANAGERS = ["admin", "safety_manager"];
const REVIEWERS = ["admin", "safety_manager", "gate_keeper"];

export const MODULE_LABELS = Object.freeze({
  reports: "Safety reports",
  investigation: "Investigations",
  capa: "Corrective actions",
  quality: "Audit findings",
  risk: "Risk assessments",
  moc: "Management of change",
  hazard: "Risk register controls",
  bowtie: "Bow tie barriers",
  losa: "LOSA observations",
  documents: "Documents"
});

function isOverdue(due, today) {
  return Boolean(due) && String(due).slice(0, 10) < today;
}

function item(module, id, title, action, link, due, today, overdue) {
  return { key: `${module}:${id}:${action}`, module, title, action, link, due: due || null, overdue: overdue ?? isOverdue(due, today) };
}

export function collectMyWork(data, person, today = new Date().toISOString().slice(0, 10)) {
  const me = person?.id;
  const role = String(person?.role || "").toLowerCase();
  const email = String(person?.email || "").toLowerCase();
  const manager = MANAGERS.includes(role);
  const out = [];
  if (!me) return out;

  for (const r of data.reports || []) {
    if (r.status === "GATEKEEPER_REVIEW" && REVIEWERS.includes(role)) out.push(item("reports", r.id, `${r.report_no} ${r.title || ""}`.trim(), "Review new report", "/review", null, today));
  }
  // Report processing: CAAT reporting and risk evaluation.
  const now = new Date(`${today}T12:00:00`);
  const processing = Object.fromEntries((data.processing || []).map((p) => [p.report_id, p]));
  const allocations = data.allocations || [];
  const caaItem = (r) => {
    const s = caaStatus(processing[r.id], r, now);
    const label = `${r.report_no} ${r.title || ""}`.trim();
    const due = s.due ? s.due.toISOString().slice(0, 10) : null;
    if (s.key === "pending") out.push(item("reports", r.id, label, "Decide if reportable to CAAT", `/reports/${r.id}`, due, today, s.overdue));
    if (s.key === "to_send") out.push(item("reports", r.id, label, "Send report to CAAT", `/reports/${r.id}`, due, today, s.overdue));
  };
  for (const a of allocations) {
    const r = a.safety_reports;
    if (a.user_id !== me || !r || r.status === "CLOSED") continue;
    if (a.role === "RISK_EVALUATOR" && !processing[r.id]?.evaluated_likelihood) out.push(item("reports", r.id, `${r.report_no} ${r.title || ""}`.trim(), "Evaluate reported risk", `/reports/${r.id}`, null, today));
    if (a.role === "CAA_RESPONSIBLE") caaItem(r);
  }
  if (isProcessor(role)) {
    const caaOwned = new Set(allocations.filter((a) => a.role === "CAA_RESPONSIBLE").map((a) => a.report_id));
    for (const r of data.reports || []) if (r.status !== "CLOSED" && !caaOwned.has(r.id)) caaItem(r);
  }

  for (const inv of data.investigations || []) {
    const label = `${inv.investigation_no || "Investigation"} · ${inv.safety_reports?.report_no || ""}`.trim();
    if (inv.lead_investigator_id === me && ["OPEN", "IN_PROGRESS"].includes(inv.status)) out.push(item("investigation", inv.id, label, "Carry out investigation", `/investigation?open=${inv.id}`, inv.due_date, today));
    if (manager && inv.status === "PENDING_REVIEW") out.push(item("investigation", inv.id, label, "Review investigation", `/investigation?open=${inv.id}`, inv.due_date, today));
  }
  for (const a of data.capaActions || []) {
    if (a.status !== "COMPLETED" && email && String(a.owner_email || "").toLowerCase() === email) out.push(item("capa", a.id, a.action, "Complete corrective action", "/capa", a.due_date, today));
  }
  for (const f of data.findings || []) {
    const label = `${f.finding_no} ${String(f.description || "").slice(0, 80)}`;
    if (f.auditee_id === me && f.state === "OPEN") out.push(item("quality", f.id, label, "Submit root cause and corrective action plan", `/quality?open=${f.id}`, f.due_date, today));
    if (f.auditee_id === me && f.state === "CAP_ACCEPTED") out.push(item("quality", f.id, label, "Implement corrective action plan", `/quality?open=${f.id}`, f.cap_due_date || f.due_date, today));
    if (manager && f.state === "CAP_SUBMITTED") out.push(item("quality", f.id, label, "Review corrective action plan", `/quality?open=${f.id}`, f.due_date, today));
    if (manager && f.state === "IMPLEMENTED") out.push(item("quality", f.id, label, "Verify and close finding", `/quality?open=${f.id}`, f.due_date, today));
  }
  for (const a of data.assessments || []) {
    const label = `${a.assessment_no} ${a.title}`;
    if (a.risk_owner_id === me && a.status === "PENDING_APPROVAL") out.push(item("risk", a.id, label, "Approve risk assessment", `/risk-assessment?open=${a.id}`, null, today));
    if (a.status === "APPROVED" && (a.risk_owner_id === me || manager) && isOverdue(a.review_date, today)) out.push(item("risk", a.id, label, "Review is due", `/risk-assessment?open=${a.id}`, a.review_date, today));
    for (const it of a.risk_assessment_items || []) {
      for (const m of it.risk_mitigations || []) {
        if (m.responsible_id === me && m.status === "OPEN") out.push(item("risk", m.id, `${a.assessment_no} · ${m.action}`, "Implement mitigation", `/risk-assessment?open=${a.id}`, m.due_date, today));
      }
    }
  }
  for (const c of data.changes || []) {
    const label = `${c.moc_no} ${c.title}`;
    if (c.approver_id === me && c.status === "PENDING_APPROVAL") out.push(item("moc", c.id, label, "Approve change", `/moc?open=${c.id}`, c.planned_date, today));
    if (c.owner_id === me && c.status === "POST_REVIEW") out.push(item("moc", c.id, label, "Complete post-implementation review", `/moc?open=${c.id}`, null, today));
    if (c.status === "IMPLEMENTATION") {
      for (const t of c.moc_tasks || []) {
        if (t.assignee_id === me && t.status === "OPEN") out.push(item("moc", t.id, `${c.moc_no} · ${t.title}`, "Complete checklist task", `/moc?open=${c.id}`, t.due_date || c.planned_date, today));
      }
    }
  }
  for (const b of data.barriers || []) {
    if (b.owner_id === me && (!b.effectiveness || b.effectiveness === "NOT_ASSESSED") && b.bowties?.status === "ACTIVE") out.push(item("bowtie", b.id, `${b.bowties.bowtie_no} · ${b.description}`, "Rate barrier effectiveness", `/bowtie?open=${b.bowties.id}`, null, today));
  }
  for (const c of data.hazardControls || []) {
    const h = c.hazard_threat_log;
    if (c.owner_id === me && c.effectiveness === "NOT_ASSESSED" && h && h.status !== "CLOSED") out.push(item("hazard", c.id, `${h.hazard_no} · ${c.description}`, "Rate control effectiveness", "/hazard-log", null, today));
  }
  for (const o of data.losaDrafts || []) {
    if (o.observer_id === me && o.status === "DRAFT") out.push(item("losa", o.id, `${o.observation_no} · flight of ${o.observed_on}`, "Finish and submit LOSA observation", "/losa", null, today));
  }
  const acked = new Set((data.acknowledgements || []).map((a) => a.revision_id));
  const folders = Object.fromEntries((data.folders || []).map((f) => [f.id, f]));
  for (const d of data.documents || []) {
    if (d.status !== "ACTIVE" || !d.current || acked.has(d.current.id)) continue;
    if (!requiresAcknowledgement(d, folders[d.folder_id]) || !audienceIncludes(d.audience, person)) continue;
    out.push(item("documents", d.id, `${d.document_no} ${d.title} (${d.current.revision_no})`, "Read and acknowledge", `/documents?open=${d.id}`, null, today));
  }

  return out.sort((a, b) => Number(b.overdue) - Number(a.overdue) || String(a.due || "9999").localeCompare(String(b.due || "9999")));
}
