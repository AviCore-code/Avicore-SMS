alter table public.safety_reports add column if not exists form_data jsonb not null default '{}'::jsonb;
create index if not exists idx_safety_reports_form_data_gin on public.safety_reports using gin (form_data);
comment on column public.safety_reports.form_data is 'Structured fields captured by dynamic occurrence report forms.';
