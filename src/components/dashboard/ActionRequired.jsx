import { Link } from "react-router-dom";

export default function ActionRequired({ items = [] }) {
  if (!items.length) {
    return <div className="executive-empty">No urgent action. Current queue is clear.</div>;
  }

  return (
    <div className="action-required-list">
      {items.map((item) => (
        <article key={item.id}>
          <span className={`action-priority ${item.priority}`}></span>
          <div>
            <small>{item.type}</small>
            <strong>{item.title}</strong>
            <p>{item.subtitle}</p>
          </div>
          {item.reportId ? <Link to={`/reports/${item.reportId}`}>Open</Link> : null}
        </article>
      ))}
    </div>
  );
}
