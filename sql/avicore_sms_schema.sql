create table if not exists users (
 id uuid primary key default gen_random_uuid(),
 email text unique not null,
 full_name text,
 role text default 'VIEWER',
 created_at timestamp default now()
);

create table if not exists safety_reports (
 id uuid primary key default gen_random_uuid(),
 report_no text unique not null,
 title text not null,
 description text,
 category text,
 location text,
 aircraft text,
 risk_level text,
 status text default 'GATEKEEPER_REVIEW',
 reporter_id uuid,
 created_at timestamp default now()
);

create table if not exists workflow_history (
 id uuid primary key default gen_random_uuid(),
 report_id uuid references safety_reports(id) on delete cascade,
 action text,
 from_status text,
 to_status text,
 performed_by uuid,
 created_at timestamp default now()
);

create table if not exists capa_actions (
 id uuid primary key default gen_random_uuid(),
 report_id uuid references safety_reports(id) on delete cascade,
 action text,
 owner text,
 due_date date,
 status text default 'OPEN',
 completed_date date
);
