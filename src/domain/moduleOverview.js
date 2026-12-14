// One status card per SMS module for the executive dashboard. Pure: takes rows
// already loaded and returns counts, so the same rules are used everywhere.
import { highestRisk } from "./riskAssessment.js";
import { barrierHealth, isReviewDue } from "./bowtie.js";
import { revisionState } from "./documents.js";
import { caaStatus, reportAge } from "./reportProcessing.js";
import { groupSummary } from "./riskRegister.js";
import { summarizeLosa } from "./losa.js";

const before = (date, today) => Boolean(date) && String(date).slice(0, 10) < today;

// tone: "good" when nothing needs attention, "warn" when something is late or weak.
function card(key, title, link, stats) {
  const attention = stats.filter((s) => s.alert && s.value > 0).length;
  return { key, title, link, stats, tone: attention ? "warn" : "good" };
}

export function summariseModules(data, today = new Date().toISOString().slice(0, 10)) {
  const inv = data.investigations || [];
  const findings = data.findings || [];
  const audits = data.audits || [];
  const assessments = data.assessments || [];
  const hazards = data.hazards || [];
  const losa = summarizeLosa(data.losa || []);
  const controlsByHazard = (data.hazardControls || []).reduce((acc, c) => ((acc[c.hazard_id] ||= []).push(c), acc), {});
  const registerSummary = groupSummary(hazards, controlsByHazard);
  const changes = data.changes || [];
  const bowties = data.bowties || [];
  const barriers = data.barriers || [];
  const events = data.barrierEvents || [];
  const documents = data.documents || [];

  const invOpen = inv.filter((i) => ["OPEN", "IN_PROGRESS"].includes(i.status));
  const findingsOpen = findings.filter((f) => f.state !== "CLOSED");
  const raActive = assessments.filter((a) => a.status !== "APPROVED");
  const raApproved = assessments.filter((a) => a.status === "APPROVED");
  const mocActive = changes.filter((c) => !["CLOSED", "REJECTED", "CANCELLED"].includes(c.status));
  const btActive = bowties.filter((b) => b.status === "ACTIVE");
  const activeBowtieIds = new Set(btActive.map((b) => b.id));
  const liveBarriers = barriers.filter((b) => activeBowtieIds.has(b.bowtie_id));
  const eventsByBarrier = events.reduce((acc, e) => ((acc[e.barrier_id] ||= []).push(e), acc), {});
  const docsActive = documents.filter((d) => d.status === "ACTIVE");

  const reports = (data.reports || []).filter((r) => r.status !== "CLOSED");
  const procByReport = Object.fromEntries((data.processing || []).map((p) => [p.report_id, p]));
  const now = new Date(`${today}T12:00:00`);
  const caa = reports.map((r) => caaStatus(procByReport[r.id], r, now));

  return [
    card("reports", "Safety reports", "/reports", [
      { label: "Open reports", value: reports.length },
      { label: "Waiting for review", value: reports.filter((r) => r.status === "GATEKEEPER_REVIEW").length },
      { label: "Waiting over 72 h", value: reports.filter((r) => reportAge(r, now)?.band === "gt72").length, alert: true },
      { label: "CAAT past 72 h", value: caa.filter((s) => s.overdue).length, alert: true }
    ]),
    card("investigation", "Investigations", "/investigation", [
      { label: "Open", value: invOpen.length },
      { label: "Awaiting review", value: inv.filter((i) => i.status === "PENDING_REVIEW").length },
      { label: "Overdue", value: invOpen.filter((i) => before(i.due_date, today)).length, alert: true }
    ]),
    card("quality", "Audits & findings", "/quality", [
      { label: "Audits in progress", value: audits.filter((a) => ["PLANNED", "IN_PROGRESS", "REPORTED"].includes(a.status)).length },
      { label: "Open findings", value: findingsOpen.length },
      { label: "Level 1 open", value: findingsOpen.filter((f) => Number(f.level) === 1).length, alert: true },
      { label: "Overdue", value: findingsOpen.filter((f) => before(f.due_date, today)).length, alert: true }
    ]),
    card("risk", "Risk assessments", "/risk-assessment", [
      { label: "In progress", value: raActive.length },
      { label: "Approved", value: raApproved.length },
      { label: "Current risk unacceptable", value: raActive.filter((a) => ["UNACCEPTABLE", "INTOLERABLE"].includes(highestRisk(a.risk_assessment_items, "current")?.tolerability)).length, alert: true },
      { label: "Review overdue", value: raApproved.filter((a) => before(a.review_date, today)).length, alert: true }
    ]),
    card("hazard", "Risk register", "/hazard-log", [
      { label: "Open hazards", value: hazards.filter((h) => h.status !== "CLOSED").length },
      { label: "High risk", value: Object.values(registerSummary).reduce((n, g) => n + g.highRisk, 0), alert: true },
      { label: "Control gaps", value: Object.values(registerSummary).reduce((n, g) => n + g.gaps, 0), alert: true },
      { label: "Review overdue", value: hazards.filter((h) => h.status !== "CLOSED" && !h.date_review_completed && before(h.target_review_date, today)).length, alert: true }
    ]),
    card("moc", "Management of change", "/moc", [
      { label: "Active", value: mocActive.length },
      { label: "Awaiting approval", value: changes.filter((c) => c.status === "PENDING_APPROVAL").length },
      { label: "Past planned date", value: mocActive.filter((c) => ["DRAFT", "RISK_ASSESSMENT", "PENDING_APPROVAL", "IMPLEMENTATION"].includes(c.status) && before(c.planned_date, today)).length, alert: true }
    ]),
    card("bowtie", "Bow tie barriers", "/bowtie", [
      { label: "Active bow ties", value: btActive.length },
      { label: "Degraded barriers", value: liveBarriers.filter((b) => barrierHealth(b, eventsByBarrier[b.id]).level === "DEGRADED").length, alert: true },
      { label: "Not assessed", value: liveBarriers.filter((b) => b.effectiveness === "NOT_ASSESSED").length },
      { label: "Review overdue", value: btActive.filter((b) => isReviewDue(b, new Date(`${today}T12:00:00`))).length, alert: true }
    ]),
    card("losa", "LOSA observations", "/losa", [
      { label: "Flights observed", value: losa.flights },
      { label: "Flights with threats", value: losa.flightsWithThreats, display: `${losa.flightsWithThreats}%` },
      { label: "Threats mismanaged", value: losa.mismanagedThreats, display: `${losa.mismanagedThreats}%`, alert: true },
      { label: "Flights with UAS", value: losa.flightsWithUas, display: `${losa.flightsWithUas}%`, alert: true }
    ]),
    card("documents", "Documents", "/documents", [
      { label: "Active", value: docsActive.length },
      { label: "Expire within 30 days", value: docsActive.filter((d) => revisionState(d.current, today) === "expiring").length, alert: true },
      { label: "Expired", value: docsActive.filter((d) => revisionState(d.current, today) === "expired").length, alert: true }
    ])
  ];
}
