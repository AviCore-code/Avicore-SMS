-- AviCore SMS v7.13 — Bow Tie analysis
--
-- Tables:
--   bowties                 one diagram per top event (hazard -> top event)
--   bowtie_threats          left side: what can cause the top event
--   bowtie_consequences     right side: what the top event can lead to (CAAT severity 1..5)
--   bowtie_barriers         preventive (per threat) and recovery (per consequence) barriers,
--                           each with an owner and an effectiveness rating
--   bowtie_barrier_events   barrier performance from safety reports (worked / failed)
--   bowtie_history          append-only trail of status changes
--
-- Links: bowties.hazard_id -> hazard_threat_log, bowties.risk_assessment_id ->
-- risk_assessments, bowtie_barrier_events.report_id -> safety_reports.
-- Workflow rules must match src/domain/bowtie.js.
-- Requires public.current_sms_role(). Additive only.

begin;

create or replace function public.bowtie_is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_sms_role() in ('admin','safety_manager');
$$;
revoke all on function public.bowtie_is_manager() from public;
grant execute on function public.bowtie_is_manager() to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create sequence if not exists public.bowtie_no_seq;
create sequence if not exists public.bowtie_barrier_no_seq;

create table if not exists public.bowties (
  id uuid primary key default gen_random_uuid(),
  bowtie_no text not null unique default ('BT-' || lpad(nextval('public.bowtie_no_seq')::text, 4, '0')),
  title text not null,
  process text not null check (process in ('FLIGHT_OPS','ENGINEERING','GROUND_OPS','HSE','SECURITY')),
  hazard text not null,
  hazard_id uuid references public.hazard_threat_log(id) on delete set null,
  top_event text not null,
  risk_assessment_id uuid references public.risk_assessments(id) on delete set null,
  owner_id uuid references auth.users(id),
  review_date date,
  status text not null default 'DRAFT' check (status in ('DRAFT','ACTIVE','ARCHIVED')),
  status_comment text,
  activated_by uuid references auth.users(id),
  activated_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_bowties_status on public.bowties(status);
create index if not exists idx_bowties_hazard on public.bowties(hazard_id);
create index if not exists idx_bowties_ra on public.bowties(risk_assessment_id);

create table if not exists public.bowtie_threats (
  id uuid primary key default gen_random_uuid(),
  bowtie_id uuid not null references public.bowties(id) on delete cascade,
  description text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_bowtie_threats_bowtie on public.bowtie_threats(bowtie_id);

create table if not exists public.bowtie_consequences (
  id uuid primary key default gen_random_uuid(),
  bowtie_id uuid not null references public.bowties(id) on delete cascade,
  description text not null,
  severity int check (severity between 1 and 5),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_bowtie_consequences_bowtie on public.bowtie_consequences(bowtie_id);

create table if not exists public.bowtie_barriers (
  id uuid primary key default gen_random_uuid(),
  barrier_no text not null unique default ('BAR-' || lpad(nextval('public.bowtie_barrier_no_seq')::text, 4, '0')),
  bowtie_id uuid not null references public.bowties(id) on delete cascade,
  side text not null check (side in ('PREVENTIVE','RECOVERY')),
  threat_id uuid references public.bowtie_threats(id) on delete cascade,
  consequence_id uuid references public.bowtie_consequences(id) on delete cascade,
  description text not null,
  barrier_type text not null default 'PROCEDURE' check (barrier_type in ('HARDWARE','AUTOMATION','PROCEDURE','HUMAN','ORGANISATIONAL')),
  owner_id uuid references auth.users(id),
  effectiveness text not null default 'NOT_ASSESSED' check (effectiveness in ('NOT_ASSESSED','EFFECTIVE','PARTIAL','INEFFECTIVE')),
  assessment_note text,
  assessed_by uuid references auth.users(id),
  assessed_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bowtie_barrier_side check (
    (side = 'PREVENTIVE' and threat_id is not null and consequence_id is null) or
    (side = 'RECOVERY' and consequence_id is not null and threat_id is null))
);
create index if not exists idx_bowtie_barriers_bowtie on public.bowtie_barriers(bowtie_id);
create index if not exists idx_bowtie_barriers_owner on public.bowtie_barriers(owner_id);

create table if not exists public.bowtie_barrier_events (
  id uuid primary key default gen_random_uuid(),
  barrier_id uuid not null references public.bowtie_barriers(id) on delete cascade,
  report_id uuid references public.safety_reports(id) on delete set null,
  outcome text not null check (outcome in ('WORKED','FAILED')),
  note text,
  recorded_by uuid references auth.users(id) default auth.uid(),
  recorded_at timestamptz not null default now()
);
create index if not exists idx_bowtie_events_barrier on public.bowtie_barrier_events(barrier_id);
create index if not exists idx_bowtie_events_report on public.bowtie_barrier_events(report_id);

create table if not exists public.bowtie_history (
  id bigint generated always as identity primary key,
  bowtie_id uuid not null references public.bowties(id) on delete cascade,
  from_status text,
  to_status text not null,
  comment text,
  changed_by uuid references auth.users(id) default auth.uid(),
  changed_at timestamptz not null default now()
);
create index if not exists idx_bowtie_history_bowtie on public.bowtie_history(bowtie_id);

-- ---------------------------------------------------------------------------
-- 2. Bow tie workflow
-- ---------------------------------------------------------------------------
create or replace function public.bowtie_status(p_bowtie_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select status from public.bowties where id = p_bowtie_id;
$$;

create or replace function public.bowties_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  content_changed boolean;
begin
  new.updated_at := now();
  if not public.bowtie_is_manager() then raise exception 'Only a safety manager or admin can change a bow tie.'; end if;
  if tg_op = 'INSERT' then
    new.status := 'DRAFT';
    new.created_by := auth.uid();
    new.activated_by := null; new.activated_at := null;
    return new;
  end if;

  content_changed :=
       new.title is distinct from old.title or new.process is distinct from old.process
    or new.hazard is distinct from old.hazard or new.hazard_id is distinct from old.hazard_id
    or new.top_event is distinct from old.top_event or new.risk_assessment_id is distinct from old.risk_assessment_id;
  if content_changed and old.status <> 'DRAFT' then
    raise exception 'Revise the bow tie (back to draft) before changing it.';
  end if;
  if new.created_by is distinct from old.created_by then raise exception 'The originator cannot be changed.'; end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'DRAFT'    and new.status in ('ACTIVE','ARCHIVED')) or
      (old.status = 'ACTIVE'   and new.status in ('DRAFT','ARCHIVED')) or
      (old.status = 'ARCHIVED' and new.status = 'DRAFT')
    ) then
      raise exception 'Invalid bow tie transition: % -> %', old.status, new.status;
    end if;

    if new.status = 'ACTIVE' then
      if coalesce(btrim(new.hazard),'') = '' or coalesce(btrim(new.top_event),'') = '' then
        raise exception 'Name the hazard and describe the top event.';
      end if;
      if not exists (select 1 from public.bowtie_threats where bowtie_id = new.id) then raise exception 'Add at least one threat.'; end if;
      if not exists (select 1 from public.bowtie_consequences where bowtie_id = new.id) then raise exception 'Add at least one consequence.'; end if;
      if exists (select 1 from public.bowtie_threats t where t.bowtie_id = new.id
                 and not exists (select 1 from public.bowtie_barriers b where b.threat_id = t.id and b.side = 'PREVENTIVE')) then
        raise exception 'Every threat needs at least one preventive barrier.';
      end if;
      if exists (select 1 from public.bowtie_consequences c where c.bowtie_id = new.id
                 and not exists (select 1 from public.bowtie_barriers b where b.consequence_id = c.id and b.side = 'RECOVERY')) then
        raise exception 'Every consequence needs at least one recovery barrier.';
      end if;
      if new.owner_id is null then raise exception 'Assign an owner.'; end if;
      if new.review_date is null then raise exception 'Set the next review date.'; end if;
      new.activated_by := auth.uid();
      new.activated_at := now();
    elsif coalesce(btrim(new.status_comment),'') = '' then
      raise exception 'Give a reason.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bowties_before_write on public.bowties;
create trigger trg_bowties_before_write before insert or update on public.bowties
for each row execute function public.bowties_before_write();

create or replace function public.bowties_log_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.bowtie_history (bowtie_id, from_status, to_status, comment) values (new.id, null, new.status, 'Bow tie created');
  elsif new.status is distinct from old.status then
    insert into public.bowtie_history (bowtie_id, from_status, to_status, comment)
    values (new.id, old.status, new.status, case when new.status = 'ACTIVE' then 'Activated' else new.status_comment end);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bowties_log_history on public.bowties;
create trigger trg_bowties_log_history after insert or update on public.bowties
for each row execute function public.bowties_log_history();

-- ---------------------------------------------------------------------------
-- 3. Diagram parts: changed by managers while the bow tie is a draft
-- ---------------------------------------------------------------------------
create or replace function public.bowtie_parts_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.bowtie_is_manager() then raise exception 'Only a safety manager or admin can change a bow tie.'; end if;
  if public.bowtie_status(coalesce(new.bowtie_id, old.bowtie_id)) <> 'DRAFT' then
    raise exception 'Revise the bow tie (back to draft) before changing it.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' and new.bowtie_id is distinct from old.bowtie_id then raise exception 'A part cannot be moved to another bow tie.'; end if;
  return new;
end;
$$;

drop trigger if exists trg_bowtie_threats_before_write on public.bowtie_threats;
create trigger trg_bowtie_threats_before_write before insert or update or delete on public.bowtie_threats
for each row execute function public.bowtie_parts_before_write();
drop trigger if exists trg_bowtie_consequences_before_write on public.bowtie_consequences;
create trigger trg_bowtie_consequences_before_write before insert or update or delete on public.bowtie_consequences
for each row execute function public.bowtie_parts_before_write();

-- Barriers: structure is changed in draft by managers; effectiveness is rated on an
-- active bow tie by the barrier owner or a manager.
create or replace function public.bowtie_barriers_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  manager boolean := public.bowtie_is_manager();
  st text := public.bowtie_status(coalesce(new.bowtie_id, old.bowtie_id));
  structure_changed boolean;
begin
  if tg_op in ('INSERT','DELETE') then
    if not manager then raise exception 'Only a safety manager or admin can change a bow tie.'; end if;
    if st <> 'DRAFT' then raise exception 'Revise the bow tie (back to draft) before changing it.'; end if;
    if tg_op = 'DELETE' then return old; end if;
    -- The threat / consequence must belong to the same bow tie.
    if new.threat_id is not null and not exists (select 1 from public.bowtie_threats where id = new.threat_id and bowtie_id = new.bowtie_id) then
      raise exception 'The threat belongs to another bow tie.';
    end if;
    if new.consequence_id is not null and not exists (select 1 from public.bowtie_consequences where id = new.consequence_id and bowtie_id = new.bowtie_id) then
      raise exception 'The consequence belongs to another bow tie.';
    end if;
    new.effectiveness := 'NOT_ASSESSED';
    new.assessment_note := null; new.assessed_by := null; new.assessed_at := null;
    return new;
  end if;

  new.updated_at := now();
  structure_changed :=
       new.bowtie_id is distinct from old.bowtie_id or new.side is distinct from old.side
    or new.threat_id is distinct from old.threat_id or new.consequence_id is distinct from old.consequence_id
    or new.description is distinct from old.description or new.barrier_type is distinct from old.barrier_type
    or new.owner_id is distinct from old.owner_id;
  if structure_changed then
    if not manager then raise exception 'Only a safety manager or admin can change a bow tie.'; end if;
    if st <> 'DRAFT' then raise exception 'Revise the bow tie (back to draft) before changing it.'; end if;
    if new.bowtie_id is distinct from old.bowtie_id then raise exception 'A barrier cannot be moved to another bow tie.'; end if;
  end if;

  if new.effectiveness is distinct from old.effectiveness or new.assessment_note is distinct from old.assessment_note then
    if st <> 'ACTIVE' then raise exception 'Barriers are assessed on an active bow tie.'; end if;
    if not (manager or (old.owner_id is not null and old.owner_id = auth.uid())) then
      raise exception 'Only the barrier owner or a safety manager can assess this barrier.';
    end if;
    if new.effectiveness = 'NOT_ASSESSED' then raise exception 'Choose an effectiveness rating.'; end if;
    if coalesce(btrim(new.assessment_note),'') = '' then raise exception 'Record the evidence for this rating.'; end if;
    new.assessed_by := auth.uid();
    new.assessed_at := now();
  elsif new.assessed_by is distinct from old.assessed_by or new.assessed_at is distinct from old.assessed_at then
    raise exception 'Assessment details are recorded with a rating.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bowtie_barriers_before_write on public.bowtie_barriers;
create trigger trg_bowtie_barriers_before_write before insert or update or delete on public.bowtie_barriers
for each row execute function public.bowtie_barriers_before_write();

-- Barrier performance events: recorded on an active bow tie by managers and investigators.
create or replace function public.bowtie_events_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if tg_op = 'DELETE' then
    if not public.bowtie_is_manager() then raise exception 'Only a safety manager or admin can remove a barrier event.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then raise exception 'Barrier events cannot be edited; remove and record again.'; end if;
  if public.current_sms_role() not in ('admin','safety_manager','investigator') then
    raise exception 'Only a safety manager, investigator or admin can record barrier performance.';
  end if;
  select public.bowtie_status(bowtie_id) into st from public.bowtie_barriers where id = new.barrier_id;
  if st is distinct from 'ACTIVE' then raise exception 'Barrier performance is recorded on an active bow tie.'; end if;
  new.recorded_by := auth.uid();
  new.recorded_at := now();
  return new;
end;
$$;

drop trigger if exists trg_bowtie_events_before_write on public.bowtie_barrier_events;
create trigger trg_bowtie_events_before_write before insert or update or delete on public.bowtie_barrier_events
for each row execute function public.bowtie_events_before_write();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (the triggers above enforce who may do what)
-- ---------------------------------------------------------------------------
alter table public.bowties enable row level security;
alter table public.bowtie_threats enable row level security;
alter table public.bowtie_consequences enable row level security;
alter table public.bowtie_barriers enable row level security;
alter table public.bowtie_barrier_events enable row level security;
alter table public.bowtie_history enable row level security;

grant select, insert, update on public.bowties to authenticated;
grant select, insert, update, delete on public.bowtie_threats, public.bowtie_consequences, public.bowtie_barriers to authenticated;
grant select, insert, delete on public.bowtie_barrier_events to authenticated;
grant select on public.bowtie_history to authenticated;
grant usage on sequence public.bowtie_no_seq, public.bowtie_barrier_no_seq to authenticated;

drop policy if exists "bowtie read" on public.bowties;
create policy "bowtie read" on public.bowties for select to authenticated using (true);
drop policy if exists "bowtie write" on public.bowties;
create policy "bowtie write" on public.bowties for all to authenticated
  using (public.bowtie_is_manager()) with check (public.bowtie_is_manager());

drop policy if exists "bowtie threats read" on public.bowtie_threats;
create policy "bowtie threats read" on public.bowtie_threats for select to authenticated using (true);
drop policy if exists "bowtie threats write" on public.bowtie_threats;
create policy "bowtie threats write" on public.bowtie_threats for all to authenticated
  using (public.bowtie_is_manager()) with check (public.bowtie_is_manager());

drop policy if exists "bowtie consequences read" on public.bowtie_consequences;
create policy "bowtie consequences read" on public.bowtie_consequences for select to authenticated using (true);
drop policy if exists "bowtie consequences write" on public.bowtie_consequences;
create policy "bowtie consequences write" on public.bowtie_consequences for all to authenticated
  using (public.bowtie_is_manager()) with check (public.bowtie_is_manager());

drop policy if exists "bowtie barriers read" on public.bowtie_barriers;
create policy "bowtie barriers read" on public.bowtie_barriers for select to authenticated using (true);
drop policy if exists "bowtie barriers insert" on public.bowtie_barriers;
create policy "bowtie barriers insert" on public.bowtie_barriers for insert to authenticated with check (public.bowtie_is_manager());
drop policy if exists "bowtie barriers delete" on public.bowtie_barriers;
create policy "bowtie barriers delete" on public.bowtie_barriers for delete to authenticated using (public.bowtie_is_manager());
drop policy if exists "bowtie barriers update" on public.bowtie_barriers;
create policy "bowtie barriers update" on public.bowtie_barriers for update to authenticated
  using (public.bowtie_is_manager() or owner_id = auth.uid())
  with check (public.bowtie_is_manager() or owner_id = auth.uid());

drop policy if exists "bowtie events read" on public.bowtie_barrier_events;
create policy "bowtie events read" on public.bowtie_barrier_events for select to authenticated using (true);
drop policy if exists "bowtie events insert" on public.bowtie_barrier_events;
create policy "bowtie events insert" on public.bowtie_barrier_events for insert to authenticated
  with check (public.current_sms_role() in ('admin','safety_manager','investigator'));
drop policy if exists "bowtie events delete" on public.bowtie_barrier_events;
create policy "bowtie events delete" on public.bowtie_barrier_events for delete to authenticated using (public.bowtie_is_manager());

drop policy if exists "bowtie history read" on public.bowtie_history;
create policy "bowtie history read" on public.bowtie_history for select to authenticated using (true);

notify pgrst, 'reload schema';
commit;
