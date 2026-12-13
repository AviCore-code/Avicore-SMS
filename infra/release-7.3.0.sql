-- AviCore SMS 7.3.0 — database changes for the VPS, in order.
-- Combines supabase/v7_9_qms_audit_module.sql, v7_10_tem.sql and v7_11_risk_assessment.sql.
-- Run once as the database owner (postgres) before deploying the 7.3.0 web build.
-- Each part is idempotent (create if not exists / create or replace), so re-running is safe.

-- ======================================================================
-- supabase/v7_9_qms_audit_module.sql
-- ======================================================================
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
-- Compliance Monitoring Manual. Must match DEFAULT_DUE_DAYS in src/domain/qms.js.
create or replace function public.qms_default_due_days(p_level int)
returns int
language sql
immutable
as $$
  select case p_level when 1 then 7 when 2 then 30 when 3 then 90 end;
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

-- ======================================================================
-- supabase/v7_10_tem.sql
-- ======================================================================
-- AviCore SMS v7.10 — Threat and Error Management (TEM) on investigations
--
-- The reporter's TEM is stored inside safety_reports.form_data.tem (JSONB, no schema
-- change). The investigator's validated TEM is stored here, so the original report is
-- never overwritten and the dashboard can prefer the validated view.
-- Shape (see src/domain/tem.js):
--   { "threats": [{category,type,management,note}],
--     "errors":  [{category,type,management,outcome,note}],
--     "uas":     [{category,type,management,note}],
--     "countermeasures": ["BRIEFING", ...] }
--
-- Additive only. Also applied in infra/vps-bootstrap.sql for the VPS stack.

begin;

alter table public.investigations add column if not exists tem_assessment jsonb;

alter table public.investigations drop constraint if exists investigations_tem_assessment_shape;
alter table public.investigations add constraint investigations_tem_assessment_shape check (
  tem_assessment is null or (
    jsonb_typeof(tem_assessment) = 'object'
    and jsonb_typeof(coalesce(tem_assessment->'threats', '[]'::jsonb)) = 'array'
    and jsonb_typeof(coalesce(tem_assessment->'errors', '[]'::jsonb)) = 'array'
    and jsonb_typeof(coalesce(tem_assessment->'uas', '[]'::jsonb)) = 'array'
    and jsonb_typeof(coalesce(tem_assessment->'countermeasures', '[]'::jsonb)) = 'array'
  )
);

notify pgrst, 'reload schema';
commit;

-- ======================================================================
-- supabase/v7_11_risk_assessment.sql
-- ======================================================================
-- AviCore SMS v7.11 — Risk Assessment module (formal Safety Risk Management)
--
-- Tables:
--   risk_assessments          one assessment per operation / change / activity
--   risk_assessment_items     hazard -> consequence, scored initial / current / target
--   risk_mitigations          actions that reduce a risk item, implemented then verified
--   risk_assessment_history   append-only trail of assessment status changes
--
-- Links to other modules:
--   risk_assessments.source_report_id -> safety_reports   (reactive: raised from a report)
--   risk_assessment_items.hazard_id   -> hazard_threat_log (item is a known hazard)
--   risk_assessments.source_type also allows FINDING and MOC, wired up when those
--   modules are merged.
--
-- Scores use the CAAT 5x5 matrix (same as src/domain/hazardLog.js); ra_tolerability()
-- below must match it. Workflow rules must match src/domain/riskAssessment.js.
-- Requires public.current_sms_role(). Additive only. Run on non-production first.

begin;

create or replace function public.ra_is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_sms_role() in ('admin','safety_manager');
$$;
revoke all on function public.ra_is_manager() from public;
grant execute on function public.ra_is_manager() to authenticated;

-- CAAT 5x5: likelihood (1..5) x severity (1..5) -> tolerability.
create or replace function public.ra_tolerability(p_likelihood int, p_severity int)
returns text language sql immutable as $$
  select case
    when p_likelihood is null or p_severity is null then null
    when p_likelihood = 5 then case when p_severity >= 3 then 'INTOLERABLE' else 'TOLERABLE' end
    when p_likelihood = 4 then case when p_severity >= 4 then 'UNACCEPTABLE' else 'TOLERABLE' end
    when p_likelihood = 3 then case when p_severity = 5 then 'UNACCEPTABLE' when p_severity = 1 then 'ACCEPTABLE' else 'TOLERABLE' end
    when p_likelihood = 2 then case when p_severity >= 3 then 'TOLERABLE' else 'ACCEPTABLE' end
    when p_likelihood = 1 then case when p_severity = 5 then 'TOLERABLE' else 'ACCEPTABLE' end
  end;
$$;

create or replace function public.ra_tolerability_rank(p text)
returns int language sql immutable as $$
  select case p when 'ACCEPTABLE' then 1 when 'TOLERABLE' then 2 when 'UNACCEPTABLE' then 3 when 'INTOLERABLE' then 4 else 0 end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create sequence if not exists public.risk_assessment_no_seq;

create table if not exists public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  assessment_no text not null unique default ('RA-' || lpad(nextval('public.risk_assessment_no_seq')::text, 4, '0')),
  revision int not null default 1,
  title text not null,
  summary text,
  department text,
  source_type text not null default 'PROACTIVE' check (source_type in ('PROACTIVE','REPORT','HAZARD','FINDING','MOC')),
  source_report_id uuid references public.safety_reports(id) on delete set null,
  source_ref text,
  risk_owner_id uuid references auth.users(id),
  status text not null default 'DRAFT' check (status in ('DRAFT','MITIGATION','VERIFICATION','PENDING_APPROVAL','APPROVED')),
  status_comment text,
  review_date date,
  approval_note text,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ra_status on public.risk_assessments(status);
create index if not exists idx_ra_owner on public.risk_assessments(risk_owner_id);
create index if not exists idx_ra_source_report on public.risk_assessments(source_report_id);

create table if not exists public.risk_assessment_items (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.risk_assessments(id) on delete cascade,
  hazard_id uuid references public.hazard_threat_log(id) on delete set null,
  hazard text not null,
  consequence text not null,
  existing_controls text,
  initial_likelihood int check (initial_likelihood between 1 and 5),
  initial_severity int check (initial_severity between 1 and 5),
  current_likelihood int check (current_likelihood between 1 and 5),
  current_severity int check (current_severity between 1 and 5),
  target_likelihood int check (target_likelihood between 1 and 5),
  target_severity int check (target_severity between 1 and 5),
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ra_items_assessment on public.risk_assessment_items(assessment_id);
create index if not exists idx_ra_items_hazard on public.risk_assessment_items(hazard_id);

create sequence if not exists public.risk_mitigation_no_seq;

create table if not exists public.risk_mitigations (
  id uuid primary key default gen_random_uuid(),
  mitigation_no text not null unique default ('MIT-' || lpad(nextval('public.risk_mitigation_no_seq')::text, 4, '0')),
  item_id uuid not null references public.risk_assessment_items(id) on delete cascade,
  action text not null,
  responsible_id uuid references auth.users(id),
  due_date date,
  status text not null default 'OPEN' check (status in ('OPEN','IMPLEMENTED','EFFECTIVE','NOT_EFFECTIVE')),
  response text,
  implemented_at timestamptz,
  verification_note text,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ra_mitigations_item on public.risk_mitigations(item_id);
create index if not exists idx_ra_mitigations_responsible on public.risk_mitigations(responsible_id);

create table if not exists public.risk_assessment_history (
  id bigint generated always as identity primary key,
  assessment_id uuid not null references public.risk_assessments(id) on delete cascade,
  revision int not null,
  from_status text,
  to_status text not null,
  comment text,
  changed_by uuid references auth.users(id) default auth.uid(),
  changed_at timestamptz not null default now()
);
create index if not exists idx_ra_history_assessment on public.risk_assessment_history(assessment_id);

-- ---------------------------------------------------------------------------
-- 2. Assessment workflow
-- ---------------------------------------------------------------------------
create or replace function public.ra_assessment_status(p_assessment_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select status from public.risk_assessments where id = p_assessment_id;
$$;

create or replace function public.risk_assessments_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  manager boolean := public.ra_is_manager();
  owner boolean;
  worst_target text;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if not manager then raise exception 'Only a safety manager or admin can create a risk assessment.'; end if;
    new.status := 'DRAFT';
    new.revision := 1;
    new.approved_by := null; new.approved_at := null;
    return new;
  end if;

  owner := old.risk_owner_id is not null and old.risk_owner_id = auth.uid();

  if not manager then
    -- The risk owner may only approve.
    if not (owner and old.status = 'PENDING_APPROVAL' and new.status = 'APPROVED') then
      raise exception 'Only a safety manager or admin can change this assessment.';
    end if;
    if new.title is distinct from old.title or new.summary is distinct from old.summary
       or new.risk_owner_id is distinct from old.risk_owner_id or new.source_report_id is distinct from old.source_report_id then
      raise exception 'The risk owner can only approve the assessment.';
    end if;
  end if;

  if old.status = 'APPROVED' and new.status = 'APPROVED' then
    raise exception 'An approved assessment cannot be edited. Start a review to open a new revision.';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'DRAFT'            and new.status = 'MITIGATION') or
      (old.status = 'MITIGATION'       and new.status = 'VERIFICATION') or
      (old.status = 'VERIFICATION'     and new.status in ('PENDING_APPROVAL','MITIGATION')) or
      (old.status = 'PENDING_APPROVAL' and new.status in ('APPROVED','MITIGATION')) or
      (old.status = 'APPROVED'         and new.status = 'MITIGATION')
    ) then
      raise exception 'Invalid assessment transition: % -> %', old.status, new.status;
    end if;

    if old.status = 'DRAFT' then
      if not exists (select 1 from public.risk_assessment_items where assessment_id = new.id) then
        raise exception 'Add at least one risk item.';
      end if;
      if exists (select 1 from public.risk_assessment_items where assessment_id = new.id
                 and (initial_likelihood is null or initial_severity is null or current_likelihood is null or current_severity is null)) then
        raise exception 'Every risk item needs an initial and current risk score.';
      end if;
      if exists (select 1 from public.risk_assessment_items i where i.assessment_id = new.id
                 and public.ra_tolerability(i.current_likelihood, i.current_severity) <> 'ACCEPTABLE'
                 and not exists (select 1 from public.risk_mitigations m where m.item_id = i.id)) then
        raise exception 'Every risk item that is not Acceptable needs at least one mitigation.';
      end if;
      if new.risk_owner_id is null then raise exception 'Assign a risk owner.'; end if;
    end if;

    if new.status = 'VERIFICATION' and exists (
      select 1 from public.risk_mitigations m join public.risk_assessment_items i on i.id = m.item_id
      where i.assessment_id = new.id and m.status = 'OPEN') then
      raise exception 'All mitigations must be implemented first.';
    end if;

    if new.status = 'PENDING_APPROVAL' then
      if exists (select 1 from public.risk_mitigations m join public.risk_assessment_items i on i.id = m.item_id
                 where i.assessment_id = new.id and m.status <> 'EFFECTIVE') then
        raise exception 'All mitigations must be verified effective.';
      end if;
      if exists (select 1 from public.risk_assessment_items where assessment_id = new.id
                 and (target_likelihood is null or target_severity is null)) then
        raise exception 'Every risk item needs a target risk score.';
      end if;
    end if;

    if new.status = 'APPROVED' then
      select tol into worst_target from (
        select public.ra_tolerability(target_likelihood, target_severity) as tol
        from public.risk_assessment_items where assessment_id = new.id
      ) t order by public.ra_tolerability_rank(tol) desc limit 1;
      if worst_target in ('UNACCEPTABLE','INTOLERABLE') then
        raise exception 'Target risk is still %: it cannot be approved.', lower(worst_target);
      end if;
      if worst_target = 'TOLERABLE' and coalesce(btrim(new.approval_note),'') = '' then
        raise exception 'Tolerable residual risk needs a documented acceptance note.';
      end if;
      if new.review_date is null then raise exception 'Set the next review date.'; end if;
      new.approved_by := auth.uid();
      new.approved_at := now();
    end if;

    if new.status = 'MITIGATION' and old.status in ('VERIFICATION','PENDING_APPROVAL')
       and coalesce(btrim(new.status_comment),'') = '' then
      raise exception 'Give a reason for sending the assessment back.';
    end if;

    if old.status = 'APPROVED' and new.status = 'MITIGATION' then
      new.revision := old.revision + 1;
      new.approved_by := null; new.approved_at := null; new.approval_note := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_risk_assessments_before_write on public.risk_assessments;
create trigger trg_risk_assessments_before_write before insert or update on public.risk_assessments
for each row execute function public.risk_assessments_before_write();

create or replace function public.risk_assessments_log_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.risk_assessment_history (assessment_id, revision, from_status, to_status, comment)
    values (new.id, new.revision, null, new.status, 'Assessment created');
  elsif new.status is distinct from old.status then
    insert into public.risk_assessment_history (assessment_id, revision, from_status, to_status, comment)
    values (new.id, new.revision, old.status, new.status,
            case when new.status = 'APPROVED' then new.approval_note else new.status_comment end);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_risk_assessments_log_history on public.risk_assessments;
create trigger trg_risk_assessments_log_history after insert or update on public.risk_assessments
for each row execute function public.risk_assessments_log_history();

-- ---------------------------------------------------------------------------
-- 3. Items: editable by managers while the assessment is not awaiting approval or approved
-- ---------------------------------------------------------------------------
create or replace function public.risk_items_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare st text;
begin
  st := public.ra_assessment_status(coalesce(new.assessment_id, old.assessment_id));
  if not public.ra_is_manager() then raise exception 'Only a safety manager or admin can edit risk items.'; end if;
  if st in ('PENDING_APPROVAL','APPROVED') then
    raise exception 'Risk items cannot be changed while the assessment is %.', lower(replace(st,'_',' '));
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_risk_items_before_write on public.risk_assessment_items;
create trigger trg_risk_items_before_write before insert or update or delete on public.risk_assessment_items
for each row execute function public.risk_items_before_write();

-- ---------------------------------------------------------------------------
-- 4. Mitigations
-- ---------------------------------------------------------------------------
create or replace function public.risk_mitigations_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  st text;
  manager boolean := public.ra_is_manager();
  responsible boolean;
begin
  st := public.ra_assessment_status((select assessment_id from public.risk_assessment_items where id = coalesce(new.item_id, old.item_id)));

  if tg_op in ('INSERT','DELETE') then
    if not manager then raise exception 'Only a safety manager or admin can add or remove mitigations.'; end if;
    if st not in ('DRAFT','MITIGATION') then raise exception 'Mitigations can only be added or removed in draft or mitigation.'; end if;
    if tg_op = 'DELETE' then return old; end if;
    new.status := 'OPEN';
    return new;
  end if;

  new.updated_at := now();
  responsible := old.responsible_id is not null and old.responsible_id = auth.uid();

  if not manager then
    if not responsible then raise exception 'Only the responsible person or a safety manager can update this mitigation.'; end if;
    if new.action is distinct from old.action or new.responsible_id is distinct from old.responsible_id
       or new.due_date is distinct from old.due_date or new.verification_note is distinct from old.verification_note then
      raise exception 'The responsible person can only report implementation.';
    end if;
  end if;

  if new.status is distinct from old.status then
    if st not in ('MITIGATION','VERIFICATION') then
      raise exception 'Mitigations can only progress while the assessment is in mitigation or verification.';
    end if;
    if not (
      (old.status = 'OPEN'          and new.status = 'IMPLEMENTED') or
      (old.status = 'NOT_EFFECTIVE' and new.status = 'IMPLEMENTED') or
      (old.status = 'IMPLEMENTED'   and new.status in ('EFFECTIVE','NOT_EFFECTIVE'))
    ) then
      raise exception 'Invalid mitigation transition: % -> %', old.status, new.status;
    end if;
    if new.status = 'IMPLEMENTED' then
      if coalesce(btrim(new.response),'') = '' then raise exception 'Describe what was implemented.'; end if;
      new.implemented_at := now();
    else
      if not manager then raise exception 'Only a safety manager or admin can verify a mitigation.'; end if;
      if coalesce(btrim(new.verification_note),'') = '' then raise exception 'Record the verification evidence.'; end if;
      new.verified_by := auth.uid();
      new.verified_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_risk_mitigations_before_write on public.risk_mitigations;
create trigger trg_risk_mitigations_before_write before insert or update or delete on public.risk_mitigations
for each row execute function public.risk_mitigations_before_write();

-- ---------------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------------
alter table public.risk_assessments enable row level security;
alter table public.risk_assessment_items enable row level security;
alter table public.risk_mitigations enable row level security;
alter table public.risk_assessment_history enable row level security;

grant select, insert, update on public.risk_assessments to authenticated;
grant select, insert, update, delete on public.risk_assessment_items to authenticated;
grant select, insert, update, delete on public.risk_mitigations to authenticated;
grant select on public.risk_assessment_history to authenticated;
grant usage on sequence public.risk_assessment_no_seq, public.risk_mitigation_no_seq to authenticated;

-- The risk register is organisational knowledge: every signed-in user can read it.
drop policy if exists "ra read" on public.risk_assessments;
create policy "ra read" on public.risk_assessments for select to authenticated using (true);
drop policy if exists "ra insert" on public.risk_assessments;
create policy "ra insert" on public.risk_assessments for insert to authenticated with check (public.ra_is_manager());
drop policy if exists "ra update" on public.risk_assessments;
create policy "ra update" on public.risk_assessments for update to authenticated
  using (public.ra_is_manager() or risk_owner_id = auth.uid())
  with check (public.ra_is_manager() or risk_owner_id = auth.uid());

drop policy if exists "ra items read" on public.risk_assessment_items;
create policy "ra items read" on public.risk_assessment_items for select to authenticated using (true);
drop policy if exists "ra items write" on public.risk_assessment_items;
create policy "ra items write" on public.risk_assessment_items for all to authenticated
  using (public.ra_is_manager()) with check (public.ra_is_manager());

drop policy if exists "ra mitigations read" on public.risk_mitigations;
create policy "ra mitigations read" on public.risk_mitigations for select to authenticated using (true);
drop policy if exists "ra mitigations insert" on public.risk_mitigations;
create policy "ra mitigations insert" on public.risk_mitigations for insert to authenticated with check (public.ra_is_manager());
drop policy if exists "ra mitigations delete" on public.risk_mitigations;
create policy "ra mitigations delete" on public.risk_mitigations for delete to authenticated using (public.ra_is_manager());
drop policy if exists "ra mitigations update" on public.risk_mitigations;
create policy "ra mitigations update" on public.risk_mitigations for update to authenticated
  using (public.ra_is_manager() or responsible_id = auth.uid())
  with check (public.ra_is_manager() or responsible_id = auth.uid());

drop policy if exists "ra history read" on public.risk_assessment_history;
create policy "ra history read" on public.risk_assessment_history for select to authenticated using (true);

notify pgrst, 'reload schema';
commit;
