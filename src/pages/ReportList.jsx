import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listReports } from "../services/reportService.js";

export default function ReportList() {
  const [reports, setReports] = useState([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    listReports().then(setReports).catch(console.error);
  }, []);

  const visible = reports.filter((r) =>
    `${r.report_no} ${r.title}`.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <>
      <div className="page-heading"><div><h1>Safety Reports</h1><p>{visible.length} report(s)</p></div></div>
      <section className="panel">
        <input placeholder="Search report number or title" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="table-wrap spacing-top">
          <table>
            <thead><tr><th>Report</th><th>Title</th><th>Risk</th><th>Status</th><th></th></tr></thead>
            <tbody>{visible.map((r) => <tr key={r.id}><td>{r.report_no}</td><td>{r.title}</td><td>{r.risk_level}</td><td>{r.status}</td><td><Link to={`/reports/${r.id}`}>Open</Link></td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </>
  );
}
