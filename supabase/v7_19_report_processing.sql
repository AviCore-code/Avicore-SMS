-- AviCore SMS v7.19 - Process Reports
--   report_processing   one row per report: CAAT decision / submission, risk evaluation
--   report_allocations  people assigned to a report (Risk evaluator, CAAT responsible, Reader)
--   report_links        related reports
-- Allocated people may read the report even when it is confidential, and may only
-- change their own part. Processors are admin, safety_manager and gate_keeper.
-- Idempotent.
begin;

create or replace function public.rp_is_processor()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_sms_role(), '') in ('admin', 'safety_manager', 'gate_keeper');
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.report_allocations (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.safety_reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('RISK_EVALUATOR', 'CAA_RESPONSIBLE', 'READER')),
  allocated_by uuid references auth.users(id) default auth.uid(),
  allocated_at timestamptz not null default now(),
  unique (report_id, user_id, role)
);
create index if not exists idx_report_allocations_user on public.report_allocations(user_id);
create index if not exists idx_report_allocations_report on public.report_allocations(report_id);

create or replace function public.rp_is_allocated(p_report uuid, p_roles text[] default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.report_allocations a
    where a.report_id = p_report and a.user_id = auth.uid()
      and (p_roles is null or a.role = any (p_roles))
  );
$$;

create table if not exists public.report_processing (
  report_id uuid primary key references public.safety_reports(id) on delete cascade,
  caa_decision text not null default 'PENDING' check (caa_decision in ('PENDING', 'REPORTABLE', 'NOT_REPORTABLE')),
  caa_decision_note text,
  caa_decided_by uuid references auth.users(id),
  caa_decided_at timestamptz,
  caa_due_at timestamptz,
  caa_submitted_at date,
  caa_reference text,
  evaluated_likelihood int check (evaluated_likelihood between 1 and 5),
  evaluated_severity int check (evaluated_severity between 1 and 5),
  evaluation_note text,
  evaluated_by uuid references auth.users(id),
  evaluated_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.report_links (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.safety_reports(id) on delete cascade,
  related_report_id uuid not null references public.safety_reports(id) on delete cascade,
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (report_id <> related_report_id),
  unique (report_id, related_report_id)
);
create index if not exists idx_report_links_related on public.report_links(related_report_id);

-- ---------------------------------------------------------------------------
-- Field rules on the processing record
-- ---------------------------------------------------------------------------
create or replace function public.report_processing_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_processor boolean := public.rp_is_processor();
  v_caa boolean := v_processor or public.rp_is_allocated(new.report_id, array['CAA_RESPONSIBLE']);
  v_eval boolean := v_processor or public.rp_is_allocated(new.report_id, array['RISK_EVALUATOR']);
  v_old public.report_processing;
  v_submitted timestamptz;
begin
  if tg_op = 'UPDATE' then
    v_old := old;
    if new.report_id is distinct from old.report_id then
      raise exception 'A processing record cannot move to another report.';
    end if;
  else
    v_old.caa_decision := 'PENDING';
  end if;

  if (new.caa_decision is distinct from v_old.caa_decision
      or new.caa_decision_note is distinct from v_old.caa_decision_note
      or new.caa_submitted_at is distinct from v_old.caa_submitted_at
      or new.caa_reference is distinct from v_old.caa_reference
      or new.caa_due_at is distinct from v_old.caa_due_at) and not v_caa then
    raise exception 'Only the CAAT responsible person or a gate keeper / safety manager can change the CAAT reporting.';
  end if;

  if (new.evaluated_likelihood is distinct from v_old.evaluated_likelihood
      or new.evaluated_severity is distinct from v_old.evaluated_severity
      or new.evaluation_note is distinct from v_old.evaluation_note) and not v_eval then
    raise exception 'Only the risk evaluator or a gate keeper / safety manager can evaluate the risk.';
  end if;

  if new.caa_decision = 'NOT_REPORTABLE' and coalesce(btrim(new.caa_decision_note), '') = '' then
    raise exception 'Give the reason the report is not reportable to CAAT.';
  end if;
  if new.caa_submitted_at is not null and (new.caa_decision <> 'REPORTABLE' or coalesce(btrim(new.caa_reference), '') = '') then
    raise exception 'A CAAT submission needs the report marked reportable and a CAAT reference.';
  end if;
  if (new.evaluated_likelihood is null) <> (new.evaluated_severity is null) then
    raise exception 'Give both likelihood and severity for the evaluated risk.';
  end if;

  if new.caa_due_at is null then
    select coalesce(submitted_at, created_at) into v_submitted from public.safety_reports where id = new.report_id;
    new.caa_due_at := v_submitted + interval '72 hours';
  end if;
  if new.caa_decision is distinct from v_old.caa_decision then
    new.caa_decided_by := auth.uid();
    new.caa_decided_at := now();
  end if;
  if new.evaluated_likelihood is distinct from v_old.evaluated_likelihood
     or new.evaluated_severity is distinct from v_old.evaluated_severity then
    new.evaluated_by := auth.uid();
    new.evaluated_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists trg_report_processing_guard on public.report_processing;
create trigger trg_report_processing_guard before insert or update on public.report_processing
for each row execute function public.report_processing_guard();

-- ---------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------
alter table public.report_allocations enable row level security;
alter table public.report_processing enable row level security;
alter table public.report_links enable row level security;

drop policy if exists "report allocations read" on public.report_allocations;
create policy "report allocations read" on public.report_allocations for select to authenticated
  using (public.rp_is_processor() or user_id = auth.uid() or public.rp_is_allocated(report_id));
drop policy if exists "report allocations insert" on public.report_allocations;
create policy "report allocations insert" on public.report_allocations for insert to authenticated
  with check (public.rp_is_processor());
drop policy if exists "report allocations delete" on public.report_allocations;
create policy "report allocations delete" on public.report_allocations for delete to authenticated
  using (public.rp_is_processor());

drop policy if exists "report processing read" on public.report_processing;
create policy "report processing read" on public.report_processing for select to authenticated
  using (exists (select 1 from public.safety_reports r where r.id = report_id));
drop policy if exists "report processing insert" on public.report_processing;
create policy "report processing insert" on public.report_processing for insert to authenticated
  with check (public.rp_is_processor() or public.rp_is_allocated(report_id, array['CAA_RESPONSIBLE', 'RISK_EVALUATOR']));
drop policy if exists "report processing update" on public.report_processing;
create policy "report processing update" on public.report_processing for update to authenticated
  using (public.rp_is_processor() or public.rp_is_allocated(report_id, array['CAA_RESPONSIBLE', 'RISK_EVALUATOR']))
  with check (public.rp_is_processor() or public.rp_is_allocated(report_id, array['CAA_RESPONSIBLE', 'RISK_EVALUATOR']));

drop policy if exists "report links read" on public.report_links;
create policy "report links read" on public.report_links for select to authenticated
  using (exists (select 1 from public.safety_reports r where r.id = report_id)
         and exists (select 1 from public.safety_reports r where r.id = related_report_id));
drop policy if exists "report links insert" on public.report_links;
create policy "report links insert" on public.report_links for insert to authenticated
  with check (public.rp_is_processor());
drop policy if exists "report links delete" on public.report_links;
create policy "report links delete" on public.report_links for delete to authenticated
  using (public.rp_is_processor());

-- Allocated people can read the report itself, confidential or not.
drop policy if exists reports_read_authenticated on public.safety_reports;
create policy reports_read_authenticated on public.safety_reports for select to authenticated
  using (coalesce(is_confidential, false) = false
         or reporter_id = auth.uid()
         or public.current_sms_role() = any (array['admin', 'safety_manager', 'gate_keeper', 'investigator'])
         or public.rp_is_allocated(id));

-- Names for the allocation picker. Gate keepers cannot read profiles directly,
-- so processors get active people's name, department and role (nothing else).
create or replace function public.rp_directory()
returns table (id uuid, full_name text, department text, role text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.department, p.role
  from public.profiles p
  where public.rp_is_processor() and coalesce(p.is_active, true)
  order by p.full_name;
$$;
grant execute on function public.rp_directory() to authenticated;

grant select, insert, delete on public.report_allocations to authenticated;
grant select, insert, update on public.report_processing to authenticated;
grant select, insert, delete on public.report_links to authenticated;
grant execute on function public.rp_is_processor() to authenticated;
grant execute on function public.rp_is_allocated(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';
commit;
