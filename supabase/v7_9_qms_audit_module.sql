-- AviCore SMS v7.9 — Quality Management / Compliance Monitoring (Audit & Findings)
--
-- Replaces the generic JSON placeholder used by the old Quality page (module_records with
-- module_type = 'quality') with dedicated, workflow-enforced tables:
--   qms_audits          planned / performed audits and inspections
--   qms_findings        findings raised by an audit, or ad hoc (audit_id null)
--   qms_finding_history append-only trail of every finding state change
--
-- Finding workflow (must match src/domain/qms.js):
--   OPEN -> CAP_SUBMITTED -> CAP_ACCEPTED -> IMPLEMENTED -> CLOSED
--   CAP_SUBMITTED -> OPEN        (auditor rejects the CAP, reason required)
--   IMPLEMENTED   -> CAP_ACCEPTED (verification failed, reason required)
-- Auditor steps: admin, safety_manager. Auditee steps: the assigned auditee (or an auditor
-- acting on their behalf).
--
-- Requires public.current_sms_role() from v7_2_security_workflow.sql.
-- Additive only: creates new objects, does not modify existing tables.
-- Review and run in a NON-PRODUCTION Supabase project first.

begin;

create or replace function public.qms_is_auditor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_sms_role() in ('admin','safety_manager');
$$;

revoke all on function public.qms_is_auditor() from public;
grant execute on function public.qms_is_auditor() to authenticated;

-- Default days to close a finding, by level. Organisation policy: confirm against the
-- Compliance Monitoring Manual. Must match DEFAULT_DUE_DAYS in src/domain/qms.js (updated in v7.14).
create or replace function public.qms_default_due_days(p_level int)
returns int
language sql
immutable
as $$
  select case p_level when 1 then 30 when 2 then 45 when 3 then 60 end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Audits
-- ---------------------------------------------------------------------------
create sequence if not exists public.qms_audit_no_seq;

create table if not exists public.qms_audits (
  id uuid primary key default gen_random_uuid(),
  audit_no text not null unique default ('AUD-' || lpad(nextval('public.qms_audit_no_seq')::text, 4, '0')),
  title text not null,
  audit_type text not null default 'AUDIT' check (audit_type in ('AUDIT','INSPECTION','AD_HOC')),
  audit_area text,
  regulation text,
  auditee_department text,
  lead_auditor_id uuid references auth.users(id),
  planned_date date,
  performed_date date,
  scope text,
  summary text,
  status text not null default 'PLANNED'
    check (status in ('PLANNED','IN_PROGRESS','REPORTED','CLOSED','CANCELLED')),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_qms_audits_status on public.qms_audits(status);
create index if not exists idx_qms_audits_planned on public.qms_audits(planned_date);

-- ---------------------------------------------------------------------------
-- 2. Findings
-- ---------------------------------------------------------------------------
create sequence if not exists public.qms_finding_no_seq;

create table if not exists public.qms_findings (
  id uuid primary key default gen_random_uuid(),
  finding_no text not null unique default ('FND-' || lpad(nextval('public.qms_finding_no_seq')::text, 4, '0')),
  audit_id uuid references public.qms_audits(id) on delete restrict,
  paragraph text,
  description text not null,
  classification text not null default 'NOT_CONFORM'
    check (classification in ('NOT_DOCUMENTED','NOT_IMPLEMENTED','NOT_DOCUMENTED_NOT_IMPLEMENTED','NOT_CONFORM')),
  level int not null default 2 check (level in (1,2,3)),
  auditee_id uuid references auth.users(id),
  auditee_department text,
  due_date date,
  state text not null default 'OPEN'
    check (state in ('OPEN','CAP_SUBMITTED','CAP_ACCEPTED','IMPLEMENTED','CLOSED')),

  -- Auditee response
  root_cause text,
  corrective_action_plan text,
  cap_due_date date,
  implementation_note text,

  -- Auditor decisions
  auditor_comment text,
  verification_note text,
  closed_by uuid references auth.users(id),
  closed_at timestamptz,

  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_qms_findings_audit on public.qms_findings(audit_id);
create index if not exists idx_qms_findings_state on public.qms_findings(state);
create index if not exists idx_qms_findings_auditee on public.qms_findings(auditee_id);
create index if not exists idx_qms_findings_due on public.qms_findings(due_date);

create table if not exists public.qms_finding_history (
  id bigint generated always as identity primary key,
  finding_id uuid not null references public.qms_findings(id) on delete cascade,
  from_state text,
  to_state text not null,
  comment text,
  changed_by uuid references auth.users(id) default auth.uid(),
  changed_at timestamptz not null default now()
);

create index if not exists idx_qms_finding_history_finding on public.qms_finding_history(finding_id);

-- ---------------------------------------------------------------------------
-- 3. Workflow enforcement
-- ---------------------------------------------------------------------------
create or replace function public.qms_findings_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  auditor boolean := public.qms_is_auditor();
  is_auditee boolean;
begin
  new.updated_at := now();

  if tg_op = 'INSERT' then
    if not auditor then raise exception 'Only an auditor can raise a finding.'; end if;
    new.state := 'OPEN';
    new.due_date := coalesce(new.due_date, current_date + public.qms_default_due_days(new.level));
    return new;
  end if;

  is_auditee := old.auditee_id is not null and old.auditee_id = auth.uid();

  if old.state = 'CLOSED' then raise exception 'A closed finding cannot be changed.'; end if;

  -- The auditee may only fill in their own response fields.
  if not auditor then
    if not is_auditee then raise exception 'Only the assigned auditee or an auditor can update this finding.'; end if;
    if new.description is distinct from old.description or new.paragraph is distinct from old.paragraph
       or new.classification is distinct from old.classification or new.level is distinct from old.level
       or new.auditee_id is distinct from old.auditee_id or new.due_date is distinct from old.due_date
       or new.audit_id is distinct from old.audit_id or new.auditor_comment is distinct from old.auditor_comment
       or new.verification_note is distinct from old.verification_note then
      raise exception 'An auditee can only update the corrective action response.';
    end if;
  end if;

  if new.state is distinct from old.state then
    if not (
      (old.state = 'OPEN'          and new.state = 'CAP_SUBMITTED') or
      (old.state = 'CAP_SUBMITTED' and new.state in ('CAP_ACCEPTED','OPEN')) or
      (old.state = 'CAP_ACCEPTED'  and new.state = 'IMPLEMENTED') or
      (old.state = 'IMPLEMENTED'   and new.state in ('CLOSED','CAP_ACCEPTED'))
    ) then
      raise exception 'Invalid finding transition: % -> %', old.state, new.state;
    end if;

    if new.state in ('CAP_SUBMITTED','IMPLEMENTED') and not (auditor or is_auditee) then
      raise exception 'Only the assigned auditee can submit this step.';
    end if;
    if new.state in ('CAP_ACCEPTED','CLOSED') or (old.state = 'CAP_SUBMITTED' and new.state = 'OPEN') then
      if not auditor then raise exception 'Only an auditor can make this decision.'; end if;
    end if;

    if new.state = 'CAP_SUBMITTED' and (coalesce(btrim(new.root_cause),'') = '' or coalesce(btrim(new.corrective_action_plan),'') = '') then
      raise exception 'Root cause and corrective action plan are required.';
    end if;
    if new.state = 'IMPLEMENTED' and coalesce(btrim(new.implementation_note),'') = '' then
      raise exception 'An implementation note is required.';
    end if;
    if ((old.state = 'CAP_SUBMITTED' and new.state = 'OPEN') or (old.state = 'IMPLEMENTED' and new.state = 'CAP_ACCEPTED'))
       and coalesce(btrim(new.auditor_comment),'') = '' then
      raise exception 'A reason is required when sending a finding back.';
    end if;
    if new.state = 'CLOSED' then
      if coalesce(btrim(new.verification_note),'') = '' then
        raise exception 'Verification evidence is required before closing.';
      end if;
      new.closed_by := auth.uid();
      new.closed_at := now();
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_qms_findings_before_write on public.qms_findings;
create trigger trg_qms_findings_before_write
before insert or update on public.qms_findings
for each row execute function public.qms_findings_before_write();

create or replace function public.qms_findings_log_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.qms_finding_history (finding_id, from_state, to_state, comment)
    values (new.id, null, new.state, 'Finding raised');
  elsif new.state is distinct from old.state then
    insert into public.qms_finding_history (finding_id, from_state, to_state, comment)
    values (new.id, old.state, new.state,
            case when new.state = 'CLOSED' then new.verification_note
                 when new.state in ('OPEN','CAP_ACCEPTED') and old.state in ('CAP_SUBMITTED','IMPLEMENTED') then new.auditor_comment
                 else null end);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_qms_findings_log_history on public.qms_findings;
create trigger trg_qms_findings_log_history
after insert or update on public.qms_findings
for each row execute function public.qms_findings_log_history();

create or replace function public.qms_audits_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.status := 'PLANNED';
    return new;
  end if;

  if old.status in ('CLOSED','CANCELLED') then raise exception 'A % audit cannot be changed.', lower(old.status); end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'PLANNED'     and new.status in ('IN_PROGRESS','CANCELLED')) or
      (old.status = 'IN_PROGRESS' and new.status = 'REPORTED') or
      (old.status = 'REPORTED'    and new.status = 'CLOSED')
    ) then
      raise exception 'Invalid audit transition: % -> %', old.status, new.status;
    end if;
    if new.status = 'CLOSED' and exists (
      select 1 from public.qms_findings f where f.audit_id = new.id and f.state <> 'CLOSED'
    ) then
      raise exception 'All findings of this audit must be closed before the audit can be closed.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_qms_audits_before_write on public.qms_audits;
create trigger trg_qms_audits_before_write
before insert or update on public.qms_audits
for each row execute function public.qms_audits_before_write();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------------
alter table public.qms_audits enable row level security;
alter table public.qms_findings enable row level security;
alter table public.qms_finding_history enable row level security;

grant select, insert, update on public.qms_audits to authenticated;
grant select, insert, update on public.qms_findings to authenticated;
grant select on public.qms_finding_history to authenticated;
grant usage on sequence public.qms_audit_no_seq, public.qms_finding_no_seq to authenticated;

-- The audit plan is visible to every signed-in user; only auditors maintain it.
drop policy if exists "qms audits read" on public.qms_audits;
create policy "qms audits read" on public.qms_audits for select to authenticated using (true);
drop policy if exists "qms audits insert" on public.qms_audits;
create policy "qms audits insert" on public.qms_audits for insert to authenticated with check (public.qms_is_auditor());
drop policy if exists "qms audits update" on public.qms_audits;
create policy "qms audits update" on public.qms_audits for update to authenticated
  using (public.qms_is_auditor()) with check (public.qms_is_auditor());

-- Findings are visible to auditors and to the assigned auditee only.
drop policy if exists "qms findings read" on public.qms_findings;
create policy "qms findings read" on public.qms_findings for select to authenticated
  using (public.qms_is_auditor() or auditee_id = auth.uid());
drop policy if exists "qms findings insert" on public.qms_findings;
create policy "qms findings insert" on public.qms_findings for insert to authenticated
  with check (public.qms_is_auditor());
drop policy if exists "qms findings update" on public.qms_findings;
create policy "qms findings update" on public.qms_findings for update to authenticated
  using (public.qms_is_auditor() or auditee_id = auth.uid())
  with check (public.qms_is_auditor() or auditee_id = auth.uid());

drop policy if exists "qms finding history read" on public.qms_finding_history;
create policy "qms finding history read" on public.qms_finding_history for select to authenticated
  using (exists (
    select 1 from public.qms_findings f
    where f.id = finding_id and (public.qms_is_auditor() or f.auditee_id = auth.uid())
  ));

notify pgrst, 'reload schema';
commit;
