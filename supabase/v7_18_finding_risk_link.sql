-- AviCore SMS v7.18 - link risk assessments to the audit finding that raised them
--   risk_assessments.source_finding_id -> qms_findings
-- Previously a FINDING-sourced assessment only carried a free-text reference,
-- so the finding could not show its assessments. Idempotent.
begin;

alter table public.risk_assessments add column if not exists source_finding_id uuid references public.qms_findings(id) on delete set null;
create index if not exists idx_ra_source_finding on public.risk_assessments(source_finding_id);

-- Only safety managers may (re)link an assessment to a finding; the risk owner can only approve.
create or replace function public.risk_assessments_finding_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source_finding_id is distinct from old.source_finding_id
     and coalesce(public.current_sms_role(), '') not in ('admin', 'safety_manager') then
    raise exception 'Only a safety manager or admin can link an assessment to an audit finding.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_risk_assessments_finding_guard on public.risk_assessments;
create trigger trg_risk_assessments_finding_guard before update on public.risk_assessments
for each row execute function public.risk_assessments_finding_guard();

notify pgrst, 'reload schema';
commit;
