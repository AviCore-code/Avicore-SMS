-- AviCore SMS Executive Dashboard v2.3
-- Optional performance indexes. Safe to run more than once.

create index if not exists idx_safety_reports_created_at
  on public.safety_reports (created_at desc);

create index if not exists idx_safety_reports_status
  on public.safety_reports (status);

create index if not exists idx_safety_reports_risk_level
  on public.safety_reports (risk_level);

create index if not exists idx_safety_reports_category
  on public.safety_reports (category);

create index if not exists idx_capa_actions_due_date
  on public.capa_actions (due_date);

create index if not exists idx_capa_actions_status
  on public.capa_actions (status);

create index if not exists idx_investigations_created_at
  on public.investigations (created_at desc);

-- Optional department column for enterprise reporting.
alter table public.profiles
  add column if not exists department text;

comment on column public.profiles.department is
  'User department or operational unit used for dashboard segmentation.';
