-- Compatibility prerequisite for older AviCore databases.
-- Run before v7_2_security_workflow.sql.
create extension if not exists pgcrypto;

create table if not exists public.workflow_history (
  id uuid primary key default gen_random_uuid(), report_id uuid not null references public.safety_reports(id) on delete cascade,
  action text not null, from_status text, to_status text, performed_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.investigations (
  id uuid primary key default gen_random_uuid(), report_id uuid unique not null references public.safety_reports(id) on delete cascade,
  immediate_cause text, contributing_factors text, root_cause text, recommendation text,
  investigator_id uuid references public.profiles(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.capa_actions (
  id uuid primary key default gen_random_uuid(), report_id uuid not null references public.safety_reports(id) on delete cascade,
  action text not null, owner_email text not null, due_date date not null,
  status text not null default 'OPEN' check (status in ('OPEN','IN_PROGRESS','COMPLETED','OVERDUE')),
  completed_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(), report_id uuid not null references public.safety_reports(id) on delete cascade,
  file_name text not null, storage_path text not null, file_url text not null, created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id), action text not null,
  entity_type text, entity_id uuid, detail jsonb, created_at timestamptz not null default now()
);

alter table public.workflow_history enable row level security;
alter table public.investigations enable row level security;
alter table public.capa_actions enable row level security;
alter table public.attachments enable row level security;
alter table public.audit_logs enable row level security;
grant select,insert,update on public.workflow_history,public.investigations,public.capa_actions,public.attachments,public.audit_logs to authenticated;
create index if not exists workflow_history_report_idx on public.workflow_history(report_id,created_at);
create index if not exists investigations_report_idx on public.investigations(report_id);
create index if not exists capa_actions_report_idx on public.capa_actions(report_id,due_date);
create index if not exists attachments_report_idx on public.attachments(report_id);
