-- AviCore SMS Executive Dashboard v3.0
-- This script matches the confirmed production schema.

create index if not exists idx_safety_reports_submitted_at
  on public.safety_reports (submitted_at desc);

create index if not exists idx_safety_reports_created_at
  on public.safety_reports (created_at desc);

create index if not exists idx_safety_reports_status
  on public.safety_reports (status);

create index if not exists idx_safety_reports_department
  on public.safety_reports (department);

create index if not exists idx_safety_reports_risk_score
  on public.safety_reports (risk_score);

create index if not exists idx_safety_reports_likelihood_severity
  on public.safety_reports (likelihood, severity);

create index if not exists idx_capa_actions_due_date
  on public.capa_actions (due_date);

create index if not exists idx_capa_actions_status
  on public.capa_actions (status);

create index if not exists idx_capa_actions_report_id
  on public.capa_actions (report_id);
