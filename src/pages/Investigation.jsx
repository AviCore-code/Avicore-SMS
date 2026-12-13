import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase.js";
import { listReports, updateReportStatus } from "../services/reportService.js";
import { listHazardsForReport, linkReportToHazard, unlinkReportFromHazard, searchHazards, suggestHazardsForReport } from "../services/hazardLogService.js";
import { TemEditor, TemSummary } from "../components/TemSection.jsx";
import { emptyTem, hasTemContent, normalizeTem, validateTem } from "../domain/tem.js";
import { QRH_EVENT_GROUPS, QRH_EMERGENCY_SECTIONS, QRH_MALFUNCTION_SECTIONS, QRH_CAS_WARNING_MESSAGES, QRH_CAS_CAUTION_MESSAGES } from "../config/qrhEventCatalog.js";

const QRH_SECTIONS_BY_GROUP = { EMERGENCY: QRH_EMERGENCY_SECTIONS, MALFUNCTION: QRH_MALFUNCTION_SECTIONS };
const QRH_CAS_ALL = [...QRH_CAS_WARNING_MESSAGES.map((m) => ({ ...m, kind: "WARNING" })), ...QRH_CAS_CAUTION_MESSAGES.map((m) => ({ ...m, kind: "CAUTION" }))];

function TolerabilityBadge({ tolerability }) {
  if (!tolerability) return <span className="workflow-status">Not assessed</span>;
  return <span className={`risk-badge risk-${tolerability.toLowerCase()}`}>{tolerability}</span>;
}

// Root-cause-driven hazard linkage: once an investigation records a root cause, that root
// cause is exactly the kind of finding the Hazard and Threat Log exists to capture (ICAO
// Doc 9859 reactive hazard identification). This panel suggests matching Open hazards from
// the report's own QRH classification AND the investigator's root-cause / contributing
// factors text, and lets the investigator confirm-link — same pattern as Report Detail,
// nothing here writes hazard_report_link automatically.
function RootCauseHazardPanel({ report, form }) {
  const [links, setLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestLoading, setSuggestLoading] = useState(true);
  const [dismissed, setDismissed] = useState(() => new Set());
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [note, setNote] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    try { setLinks(await listHazardsForReport(report.id)); }
    catch (e) { setError(e.message || "Unable to load linked hazards."); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, [report.id]);

  useEffect(() => {
    let active = true;
    const d = report.form_data || {};
    const groupLabel = QRH_EVENT_GROUPS.find((g) => g.key === d.qrh_group)?.label;
    const sectionLabel = QRH_SECTIONS_BY_GROUP[d.qrh_group]?.find((s) => s.key === d.qrh_section)?.label;
    const casMatch = QRH_CAS_ALL.find((m) => m.caption === d.qrh_cas_message);
    const rootCauseText = [form.root_cause, form.contributing_factors, form.immediate_cause].filter(Boolean).join(" ");

    if (!d.qrh_group && !rootCauseText.trim()) { setSuggestions([]); setSuggestLoading(false); return undefined; }

    setSuggestLoading(true);
    suggestHazardsForReport({
      qrhGroupLabel: groupLabel,
      qrhSectionLabel: sectionLabel,
      qrhTopic: d.qrh_topic,
      qrhCasCaption: d.qrh_cas_message,
      qrhCasMeaning: casMatch?.meaning,
      description: [report.description, rootCauseText].filter(Boolean).join(" ")
    })
      .then((hits) => { if (active) setSuggestions(hits); })
      .catch((e) => { if (active) setError(e.message || "Unable to compute hazard suggestions."); })
      .finally(() => { if (active) setSuggestLoading(false); });

    return () => { active = false; };
    // Re-runs when the investigator edits root cause / contributing factors, since that
    // text is part of the match query.
  }, [report.id, report.form_data, form.root_cause, form.contributing_factors, form.immediate_cause]);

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

  const linkedIds = new Set(links.map((l) => l.hazard_threat_log?.id).filter(Boolean));
  const visibleSuggestions = suggestions.filter((h) => !linkedIds.has(h.id) && !dismissed.has(h.id));

  async function link(hazardId, linkNote) {
    setError("");
    try {
      await linkReportToHazard(hazardId, report.id, linkNote);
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
    <section className="panel hazard-link-panel spacing-top">
      <h2>Root Cause &amp; Hazard Register</h2>
      <p className="hazard-link-hint">A confirmed root cause is exactly the kind of finding the Hazard and Threat Log exists to capture. Link this investigation to the hazard(s) it substantiates before completing it — recurring root causes are a signal the hazard needs to be reviewed or escalated.</p>
      {error && <div className="error-message">{error}</div>}

      {!suggestLoading && visibleSuggestions.length > 0 && (
        <ul className="hazard-suggest-list">
          {visibleSuggestions.map((h) => (
            <li key={h.id}>
              <div>
                <strong>{h.hazard_no}</strong> — {h.hazard_description}
                <small className="hazard-link-note">Matched on: {h.matchedTerms.slice(0, 6).join(", ")} · {Math.round(h.matchScore * 100)}% overlap</small>
              </div>
              <div className="hazard-suggest-actions">
                <button type="button" onClick={() => link(h.id, "Auto-suggested from investigation root cause, confirmed by investigator.")}>Confirm Link</button>
                <button type="button" className="link-button" onClick={() => setDismissed((prev) => new Set(prev).add(h.id))}>Not relevant</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {suggestLoading && <p className="dashboard-empty">Matching root cause against the hazard register...</p>}

      <div className="hazard-link-search">
        <input placeholder="Search hazard no. or description to link..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="full">Link note (optional)<input placeholder="Why this investigation confirms this hazard" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {searching && <small>Searching...</small>}
        {results.length > 0 && (
          <ul className="hazard-link-results">
            {results.map((h) => (
              <li key={h.id}>
                <span><strong>{h.hazard_no}</strong> {h.hazard_description}</span>
                <button type="button" onClick={() => link(h.id, note)}>Link</button>
              </li>
            ))}
          </ul>
        )}
      </div>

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
                <button type="button" className="link-button" onClick={() => unlink(l.id)}>Remove</button>
              </div>
            </li>
          );
        })}
        {!links.length && <li className="dashboard-empty">{loading ? "Loading..." : "No hazards linked to this investigation yet."}</li>}
      </ul>
    </section>
  );
}

export default function Investigation() {
  const [reports, setReports] = useState([]);
  const [reportId, setReportId] = useState("");
  const [form, setForm] = useState({ immediate_cause: "", contributing_factors: "", root_cause: "", recommendation: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { listReports().then((r) => setReports(r.filter((x) => x.status === "INVESTIGATION"))); }, []);

  const selectedReport = reports.find((r) => r.id === reportId) || null;
  const isFlightOps = selectedReport?.report_type === "Flight Operations Report";

  // TEM validation: start from the reporter's TEM so the investigator confirms or corrects it.
  const [tem, setTem] = useState(emptyTem());
  useEffect(() => {
    const reported = selectedReport?.form_data?.tem;
    setTem(hasTemContent(reported) ? normalizeTem(reported) : emptyTem());
  }, [reportId]);
  const temProblems = validateTem(tem);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    if (temProblems.length) { setError("Complete or remove the incomplete Threat & Error Management rows."); return; }
    setSaving(true); setError("");
    try {
      const record = { report_id: reportId, ...form };
      if (hasTemContent(tem)) record.tem_assessment = normalizeTem(tem);
      const { error: saveError } = await supabase.from("investigations").upsert(record, { onConflict: "report_id" });
      if (saveError) throw saveError;
      await updateReportStatus(reportId, "INVESTIGATION", "CAPA", "INVESTIGATION_COMPLETED");
      setReports((current) => current.filter((report) => report.id !== reportId)); setReportId("");
    } catch (err) { setError(err?.message || "Unable to save investigation."); }
    finally { setSaving(false); }
  }

  return (
    <>
      <div className="page-heading"><div><h1>Investigation</h1><p>Root cause analysis</p></div></div>
      <form className="panel form-grid" onSubmit={submit}>
        <label className="full">Report<select value={reportId} onChange={(e) => setReportId(e.target.value)} required><option value="">Select report</option>{reports.map((r) => <option key={r.id} value={r.id}>{r.report_no} — {r.title}</option>)}</select></label>
        {Object.entries(form).map(([key, value]) => <label className="full" key={key}>{key.replaceAll("_", " ")}<textarea rows="4" value={value} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} required /></label>)}
        {selectedReport && isFlightOps && (
          <>
            <div className="full"><TemSummary tem={selectedReport.form_data?.tem} title="TEM as reported" /></div>
            <TemEditor value={tem} onChange={setTem} problems={temProblems} />
          </>
        )}
        {error && <div className="error-message full">{error}</div>}
        <div className="form-actions full"><button disabled={saving}>{saving ? "Saving..." : "Complete Investigation"}</button></div>
      </form>
      {selectedReport && <RootCauseHazardPanel report={selectedReport} form={form} />}
    </>
  );
}
