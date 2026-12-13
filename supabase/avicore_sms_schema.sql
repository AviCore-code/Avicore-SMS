create table if not exists safety_reports(
 id uuid primary key default gen_random_uuid(),
 report_no text unique,
 title text,
 description text,
 category text,
 risk_level text,
 status text default 'GATEKEEPER_REVIEW',
 created_at timestamp default now()
);

create table if not exists workflow_history(
 id uuid primary key default gen_random_uuid(),
 report_id uuid references safety_reports(id),
 action text,
 created_at timestamp default now()
);

create table if not exists capa_actions(
 id uuid primary key default gen_random_uuid(),
 report_id uuid references safety_reports(id),
 action text,
 owner text,
 status text default 'OPEN'
);
