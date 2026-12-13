import { Link } from "react-router-dom";

export default function NotificationCenter({ items = [] }) {
  if (!items.length) {
    return <div className="dashboard-empty">No new operational alerts.</div>;
  }

  return (
    <div className="notification-center">
      {items.slice(0, 7).map((item) => (
        <article key={item.id}>
          <span className={`notification-dot ${item.priority}`}></span>
          <div>
            <small>{item.type}</small>
            <strong>{item.title}</strong>
            <p>{item.subtitle}</p>
          </div>
          {item.reportId && <Link to={`/reports/${item.reportId}`}>View</Link>}
        </article>
      ))}
    </div>
  );
}
