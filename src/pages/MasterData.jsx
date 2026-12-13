import PageHeader from "../components/PageHeader.jsx";
export default function MasterData(){return <><PageHeader title="Master Data" subtitle="Hazard, event, severity and likelihood configuration"/><div className="module-grid">{["Hazard Categories","Event Types","Severity","Likelihood","Report Status","CAPA Priority"].map(x=><div className="card module" key={x}><h3>{x}</h3></div>)}</div></>}
