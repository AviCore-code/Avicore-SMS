import { APP_INFO } from "../config/appInfo.js";

export default function About() {
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="executive-eyebrow">PRODUCT INFORMATION</p>
          <h1>About AviCore SMS</h1>
          <p>System identity, production build and ownership information.</p>
        </div>
        <span className="about-production-badge">{APP_INFO.environment}</span>
      </div>

      <section className="about-grid">
        <article className="panel about-hero-card">
          <div className="about-logo">A</div>
          <div>
            <h2>{APP_INFO.name}</h2>
            <p>Enterprise Aviation Safety Management System</p>
            <a href={APP_INFO.website} target="_blank" rel="noreferrer">
              {APP_INFO.website}
            </a>
          </div>
        </article>

        <article className="panel about-details-card">
          <dl>
            <div><dt>Version</dt><dd>{APP_INFO.version}</dd></div>
            <div><dt>Build</dt><dd>{APP_INFO.build}</dd></div>
            <div><dt>Environment</dt><dd>{APP_INFO.environment}</dd></div>
            <div><dt>Developed by</dt><dd>{APP_INFO.owner}</dd></div>
            <div>
              <dt>Email</dt>
              <dd><a href={`mailto:${APP_INFO.email}`}>{APP_INFO.email}</a></dd>
            </div>
          </dl>
        </article>

        <article className="panel about-copyright-card">
          <h2>Copyright</h2>
          <p>© {APP_INFO.copyrightYear} {APP_INFO.owner}</p>
          <strong>All Rights Reserved.</strong>
          <small>
            AviCore SMS Enterprise, its interface, workflow design and related
            application materials are identified as proprietary software.
          </small>
        </article>

        <article className="panel about-stack-card">
          <h2>Platform</h2>
          <div className="about-stack">
            <span>React</span>
            <span>Vite</span>
            <span>Firebase Hosting</span>
            <span>Supabase</span>
          </div>
        </article>
      </section>
    </>
  );
}
