import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { INVESTIGATION_STATUS_LABELS } from "../domain/investigation.js";
import { getReport } from "../services/reportService.js";
import { openAttachment, uploadAttachment } from "../services/attachmentService.js";
import { listHazardsForReport, linkReportToHazard, unlinkReportFromHazard, searchHazards, suggestHazardsForReport } from "../services/hazardLogService.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import WorkflowStepper from "../components/WorkflowStepper.jsx";
import { TemSummary } from "../components/TemSection.jsx";
import { summariseReportForm } from "../config/reportTypeForms.js";
import { listAssessmentsForReport } from "../services/riskAssessmentService.js";
import { ASSESSMENT_STATUS_LABELS } from "../domain/riskAssessment.js";
import { listBarrierEventsForReport } from "../services/bowtieService.js";

// Risk assessments raised from this report (reactive SRM), with a shortcut to start one.
function ReportRiskAssessmentsPanel({ reportId, canStart }) {
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    listAssessmentsForReport(reportId).then(setItems).catch(() => setItems([])).finally(() => setLoaded(true));
  }, [reportId]);
  return (
    <section className="panel hazard-link-panel">
      <h2>Risk Assessments</h2>
      <ul className="hazard-link-list">
        {items.map((a) => (
          <li key={a.id}>
            <div><strong>{a.assessment_no} rev {a.revision}</strong> — {a.title}</div>
            <div className="hazard-link-meta"><span className="workflow-status">{ASSESSMENT_STATUS_LABELS[a.status] || a.status}</span><Link to={`/risk-assessment?open=${a.id}`}>Open</Link></div>
          </li>
        ))}
        {loaded && !items.length && <li className="dashboard-empty">No risk assessment has been raised from this report.</li>}
      </ul>
      {canStart && <Link className="button-link" to={`/risk-assessment?report=${reportId}`}>+ Start risk assessment from this report</Link>}
    </section>
  );
}
// Bow tie barriers whose performance (worked / failed) was recorded against this report.
function ReportBarrierPanel({ reportId }) {
  const [events, setEvents] = useState([]);
  useEffect(() => { listBarrierEventsForReport(reportId).then(setEvents).catch(() => setEvents([])); }, [reportId]);
  if (!events.length) return null;
  return (
    <section className="panel hazard-link-panel">
      <h2>Barrier performance</h2>
      <ul className="hazard-link-list">
        {events.map((ev) => (
          <li key={ev.id}>
            <div><strong>{ev.bowtie_barriers?.barrier_no}</strong> — {ev.bowtie_barriers?.description}</div>
            <div className="hazard-link-meta">
              <span className={`bt-health bt-${ev.outcome === "WORKED" ? "healthy" : "degraded"}`}>{ev.outcome === "WORKED" ? "Worked" : "Failed"}</span>
              {ev.bowtie_barriers?.bowties && <Link to={`/bowtie?open=${ev.bowtie_barriers.bowties.id}`}>{ev.bowtie_barriers.bowties.bowtie_no}</Link>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
import { QRH_EVENT_GROUPS, QRH_EMERGENCY_SECTIONS, QRH_MALFUNCTION_SECTIONS, QRH_CAS_WARNING_MESSAGES, QRH_CAS_CAUTION_MESSAGES } from "../config/qrhEventCatalog.js";
import ReportProcessingPanel from "../components/ReportProcessingPanel.jsx";

const QRH_SECTIONS_BY_GROUP = { EMERGENCY: QRH_EMERGENCY_SECTIONS, MALFUNCTION: QRH_MALFUNCTION_SECTIONS };
const QRH_CAS_ALL = [...QRH_CAS_WARNING_MESSAGES.map((m) => ({ ...m, kind: "WARNING" })), ...QRH_CAS_CAUTION_MESSAGES.map((m) => ({ ...m, kind: "CAUTION" }))];

function ReportFormPanel({ reportType, formData }) {
  const sections = summariseReportForm(reportType, formData);
  if (!sections.length) return null;
  return sections.map((section) => (
    <div key={section.key}>
      <h3>{section.title}</h3>
      <dl className="detail-list">
        {section.items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd className="pre-line">{item.value}</dd></div>)}
      </dl>
    </div>
  ));
}

function ClassificationPanel({ formData }) {
  const d = formData || {};
  const hasBasic = d.area_of_occurrence || d.occurrence_type || d.event_classification;
  const groupLabel = QRH_EVENT_GROUPS.find((g) => g.key === d.qrh_group)?.label;
  const sectionLabel = QRH_SECTIONS_BY_GROUP[d.qrh_group]?.find((s) => s.key === d.qrh_section)?.label;
  const casMatch = QRH_CAS_ALL.find((m) => m.caption === d.qrh_cas_message);
  const hasQrh = d.qrh_group || d.qrh_topic || d.qrh_cas_message;

  if (!hasBasic && !hasQrh) return null;

  return (
    <>
      {hasBasic && (
        <>
          <h3>Classification</h3>
          <dl className="detail-list">
            {d.area_of_occurrence && <div><dt>Area of Occurrence</dt><dd>{d.area_of_occurrence}</dd></div>}
            {d.occurrence_type && <div><dt>Type of Occurrence</dt><dd>{d.occurrence_type}</dd></div>}
            {d.event_classification && <div><dt>Event Classification</dt><dd>{d.event_classification}</dd></div>}
          </dl>
        </>
      )}
      {hasQrh && (
        <>
          <h3>QRH Reference</h3>
          <dl className="detail-list">
            {groupLabel && <div><dt>QRH Section</dt><dd>{groupLabel}</dd></div>}
            {sectionLabel && <div><dt>Procedure Group</dt><dd>{sectionLabel}</dd></div>}
            {d.qrh_topic && <div><dt>Specific Topic</dt><dd>{d.qrh_topic}</dd></div>}
          </dl>
          {d.qrh_cas_message && (
            <p className="qrh-cas-meaning">
              {casMatch && <strong className={casMatch.kind === "WARNING" ? "qrh-cas-warning" : "qrh-cas-caution"}>{casMatch.kind}</strong>}
              {" "}{d.qrh_cas_message}{casMatch ? ` — ${casMatch.meaning}` : ""}
            </p>
          )}
        </>
      )}
    </>
  );
}

function TolerabilityBadge({ tolerability }) {
  if (!tolerability) return <span className="workflow-status">Not assessed</span>;
  return <span className={`risk-badge risk-${tolerability.toLowerCase()}`}>{tolerability}</span>;
}

function SuggestedHazardsPanel({ reportId, formData, description, linkedIds, canLink, onLinked }) {
  const [suggestions, setSuggestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dismissed, setDismissed] = useState(() => new Set());
  const [linkingId, setLinkingId] = useState(null);

  useEffect(() => {
    let active = true;
    const d = formData || {};
    if (!d.qrh_group) { setSuggestions([]); setLoading(false); return undefined; }

    const groupLabel = QRH_EVENT_GROUPS.find((g) => g.key === d.qrh_group)?.label;
    const sectionLabel = QRH_SECTIONS_BY_GROUP[d.qrh_group]?.find((s) => s.key === d.qrh_section)?.label;
    const casMatch = QRH_CAS_ALL.find((m) => m.caption === d.qrh_cas_message);

    setLoading(true);
    suggestHazardsForReport({
      qrhGroupLabel: groupLabel,
      qrhSectionLabel: sectionLabel,
      qrhTopic: d.qrh_topic,
      qrhCasCaption: d.qrh_cas_message,
      qrhCasMeaning: casMatch?.meaning,
      description
    })
      .then((hits) => { if (active) setSuggestions(hits); })
      .catch((e) => { if (active) setError(e.message || "Unable to compute hazard suggestions."); })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [reportId, formData, description]);

  const visible = suggestions.filter((h) => !linkedIds.has(h.id) && !dismissed.has(h.id));
  if (!formData?.qrh_group || (!loading && !visible.length)) return null;

  async function confirmLink(hazardId) {
    setLinkingId(hazardId);
    setError("");
    try {
      await linkReportToHazard(hazardId, reportId, "Auto-suggested from QRH classification, confirmed by reviewer.");
      onLinked();
    } catch (err) {
      setError(err.message || "Unable to link this hazard.");
    } finally {
      setLinkingId(null);
    }
  }

  return (
    <section className="panel hazard-suggest-panel">
      <div className="panel-header">
        <div>
          <h2>Suggested Hazard Matches</h2>
          <p>Based on this report's QRH classification, matched against Open hazards in the Aviation register. Confirm the ones that apply — nothing is linked automatically.</p>
        </div>
      </div>
      {error && <div className="error-message">{error}</div>}
      {loading && <p className="dashboard-empty">Matching against the hazard register...</p>}
      {!loading && (
        <ul className="hazard-suggest-list">
          {visible.map((h) => (
            <li key={h.id}>
              <div>
                <strong>{h.hazard_no}</strong> — {h.hazard_description}
                <small className="hazard-link-note">Matched on: {h.matchedTerms.slice(0, 6).join(", ")} · {Math.round(h.matchScore * 100)}% overlap</small>
              </div>
              {canLink && (
                <div className="hazard-suggest-actions">
                  <button type="button" disabled={linkingId === h.id} onClick={() => confirmLink(h.id)}>
                    {linkingId === h.id ? "Linking..." : "Confirm Link"}
                  </button>
                  <button type="button" className="link-button" onClick={() => setDismissed((prev) => new Set(prev).add(h.id))}>Not relevant</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LinkedHazardsPanel({ reportId, formData, description, canLink }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [note, setNote] = useState("");
  const [searching, setSearching] = useState(false);

  async function refresh() {
    setLoading(true);
    try { setLinks(await listHazardsForReport(reportId)); }
    catch (e) { setError(e.message || "Unable to load linked hazards."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, [reportId]);

  const linkedIds = new Set(links.map((l) => l.hazard_threat_log?.id).filter(Boolean));

  useEffect(() => {
    if (!query.trim()) { setResults([]); return; }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const hits = await searchHazards(query.trim());
        if (active) setResults(hits.filter((h) => !links.some((l) => l.hazard_threat_log?.id === h.id)));
      } catch (e) {
        if (active) setError(e.message || "Unable to search hazard register.");
      } finally {
        if (active) setSearching(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, links]);

  async function link(hazardId) {
    setError("");
    try {
      await linkReportToHazard(hazardId, reportId, note);
      setQuery(""); setResults([]); setNote("");
      refresh();
    } catch (err) {
      setError(err.message || "Unable to link this hazard.");
    }
  }

  async function unlink(linkId) {
    setError("");
    try { await unlinkReportFromHazard(linkId); refresh(); }
    catch (err) { setError(err.message || "Unable to remove this link."); }
  }

  return (
    <>
      <SuggestedHazardsPanel
        reportId={reportId}
        formData={formData}
        description={description}
        linkedIds={linkedIds}
        canLink={canLink}
        onLinked={refresh}
      />
    <section className="panel hazard-link-panel">
      <h2>Linked Hazards</h2>
      <p className="hazard-link-hint">Attach this report to hazards it substantiates in the Hazard and Threat Log. A hazard confirmed by more than one report is a signal to review or escalate it.</p>
      {error && <div className="error-message">{error}</div>}

      {canLink && (
        <div className="hazard-link-search">
          <input
            placeholder="Search hazard no. or description to link..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label className="full">Link note (optional)<input placeholder="Why this report confirms this hazard" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {searching && <small>Searching...</small>}
          {results.length > 0 && (
            <ul className="hazard-link-results">
              {results.map((h) => (
                <li key={h.id}>
                  <span><strong>{h.hazard_no}</strong> {h.hazard_description}</span>
                  <button type="button" onClick={() => link(h.id)}>Link</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ul className="hazard-link-list">
        {links.map((l) => {
          const h = l.hazard_threat_log;
          const tolerability = h?.hazard_risk_assessment?.revised_tolerability || h?.hazard_risk_assessment?.current_tolerability;
          return (
            <li key={l.id}>
              <div>
                <strong>{h?.hazard_no}</strong> — {h?.hazard_description}
                {l.link_note && <small className="hazard-link-note">{l.link_note}</small>}
              </div>
              <div className="hazard-link-meta">
                <TolerabilityBadge tolerability={tolerability} />
                <span className="workflow-status">{h?.status}</span>
                {canLink && <button type="button" className="link-button" onClick={() => unlink(l.id)}>Remove</button>}
              </div>
            </li>
          );
        })}
        {!links.length && <li className="dashboard-empty">{loading ? "Loading..." : "No hazards linked to this report yet."}</li>}
      </ul>
    </section>
    </>
  );
}

export default function ReportDetail() {
  const { id } = useParams();
  const { profile } = useAuth();
  const role = String(profile?.role || "viewer").toLowerCase();
  const canLink = ["admin", "safety_manager", "gate_keeper", "investigator"].includes(role);

  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    try { setReport(await getReport(id)); }
    catch (e) { setError(e.message); }
  }
  useEffect(() => { load(); }, [id]);

  async function handleFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    try { await uploadAttachment(id, f); await load(); }
    catch (err) { setError(err.message); }
  }

  if (error) return <div className="error-message">{error}</div>;
  if (!report) return <div>Loading...</div>;

  const eventDate = report.event_date || report.occurrence_date || "N/A";
  const aircraft = report.aircraft_registration || report.aircraft || "N/A";
  const reportType = report.report_type || report.category || "N/A";
  const riskLevel = report.risk || report.risk_level || "LOW";

  return (
    <>
      <div className="page-heading">
        <div><h1>{report.report_no}</h1><p>{report.title}</p></div>
        <span className={`risk ${riskLevel.toLowerCase()}`}>{riskLevel}{report.risk_score ? ` · ${report.risk_score}` : ""}</span>
      </div>
      <section className="panel"><WorkflowStepper status={report.status} /></section>
      <section className="detail-grid spacing-top">
        <article className="panel">
          <h2>Report Details</h2>
          <dl className="detail-list">
            <div><dt>Status</dt><dd>{report.status?.replaceAll("_", " ")}</dd></div>
            <div><dt>Date</dt><dd>{eventDate}</dd></div>
            <div><dt>Location</dt><dd>{report.location || "N/A"}</dd></div>
            <div><dt>Aircraft</dt><dd>{aircraft}</dd></div>
            <div><dt>Category</dt><dd>{reportType}</dd></div>
            <div><dt>Department</dt><dd>{report.department || "N/A"}</dd></div>
          </dl>
          <ClassificationPanel formData={report.form_data} />
          <ReportFormPanel reportType={report.report_type} formData={report.form_data} />
          <TemSummary tem={report.form_data?.tem} title="Threat & Error Management (reporter)" />
          <TemSummary tem={(Array.isArray(report.investigations) ? report.investigations[0] : report.investigations)?.tem_assessment} title="Threat & Error Management" badge="Validated by investigation" />
          <h3>Description</h3><p className="description">{report.description}</p>
          <h3>Immediate Action</h3><p className="description">{report.immediate_action || "None recorded"}</p>
          <h3>Evidence & Attachments</h3>
          <input type="file" accept="image/*,.pdf" onChange={handleFile} />
          <ul>{(report.attachments || []).map((a) => <li key={a.id}><button type="button" className="link-button" onClick={() => openAttachment(a.storage_path).catch((err) => setError(err?.message || "Unable to open the file."))}>{a.file_name}</button></li>)}</ul>
        </article>
        <aside className="panel">
          <h2>Safety Timeline</h2>
          <ol className="timeline history">
            {(report.workflow_history || []).map((item) => (
              <li className="done" key={item.id}>
                <strong>{item.action?.replaceAll("_", " ")}</strong>
                <span>{item.to_status?.replaceAll("_", " ")}</span>
                <small>{new Date(item.created_at).toLocaleString()}</small>
              </li>
            ))}
          </ol>
        </aside>
      </section>
      <section className="spacing-top">
        <ReportProcessingPanel report={report} role={role} userId={profile?.id} />
      </section>
      <section className="spacing-top">
        <LinkedHazardsPanel reportId={report.id} formData={report.form_data} description={report.description} canLink={canLink} />
      </section>
      <section className="spacing-top">
        {(() => {
          const inv = Array.isArray(report.investigations) ? report.investigations[0] : report.investigations;
          if (!inv?.investigation_no) return null;
          return (
            <section className="panel hazard-link-panel spacing-top">
              <h2>Investigation</h2>
              <p><Link to={`/investigation?open=${inv.id}`}><strong>{inv.investigation_no}</strong></Link> · <span className="workflow-status">{INVESTIGATION_STATUS_LABELS[inv.status] || inv.status}</span>{inv.due_date ? ` · due ${inv.due_date}` : ""}</p>
              {inv.root_cause && <p><strong>Root cause:</strong> {inv.root_cause}</p>}
            </section>
          );
        })()}
        <ReportRiskAssessmentsPanel reportId={report.id} canStart={["admin", "safety_manager"].includes(role)} />
        <ReportBarrierPanel reportId={report.id} />
      </section>
    </>
  );
}
