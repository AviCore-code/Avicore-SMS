-- AviCore SMS v7.21 - LOSA observations (TEM part B)
-- Threat and Error Management recorded by an observer on a normal flight (ICAO Doc 9803).
-- De-identified: no crew names are stored. Each observer sees and edits only their own
-- observations, and only while DRAFT; admin and safety_manager read all of them.
-- Submitted observations cannot be changed. Same rules as src/domain/losa.js. Idempotent.
begin;

create sequence if not exists public.losa_observation_seq;

create table if not exists public.losa_observations (
  id uuid primary key default gen_random_uuid(),
  observation_no text not null unique default ('LOSA-' || lpad(nextval('public.losa_observation_seq')::text, 4, '0')),
  observer_id uuid not null default auth.uid() references auth.users(id),
  observed_on date not null,
  operation_type text not null check (operation_type in ('CREW_CHANGE', 'CARGO', 'MEDEVAC_SAR', 'TRAINING', 'FERRY', 'OTHER')),
  aircraft_type text,
  route text,
  phases text[] not null default '{}',
  tem jsonb not null default '{"threats":[],"errors":[],"uas":[],"countermeasures":[]}'::jsonb,
  crm_ratings jsonb not null default '{}'::jsonb,
  notes text,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint losa_phases_known check (phases <@ array['PRE_DEPARTURE', 'START_TAKEOFF', 'CLIMB_CRUISE', 'DESCENT_APPROACH', 'LANDING', 'TURNAROUND']::text[])
);
create index if not exists idx_losa_observer on public.losa_observations(observer_id);
create index if not exists idx_losa_observed_on on public.losa_observations(observed_on);

create or replace function public.losa_is_analyst()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_sms_role(), '') in ('admin', 'safety_manager');
$$;

create or replace function public.losa_observations_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_marker text;
  v_value text;
begin
  if tg_op = 'UPDATE' then
    if old.status = 'SUBMITTED' then
      raise exception 'A submitted LOSA observation cannot be changed.';
    end if;
    if new.observer_id is distinct from old.observer_id or new.observation_no is distinct from old.observation_no then
      raise exception 'The observer and observation number cannot be changed.';
    end if;
  else
    new.observer_id := coalesce(auth.uid(), new.observer_id);
  end if;

  if new.observed_on > current_date then
    raise exception 'The observed flight cannot be in the future.';
  end if;
  for v_marker, v_value in select key, value::text from jsonb_each(new.crm_ratings) loop
    if v_marker not in ('BRIEFING', 'CONTINGENCY', 'MONITOR_CROSSCHECK', 'WORKLOAD', 'AUTOMATION', 'EVALUATION', 'ASSERTIVENESS', 'COMMUNICATION')
       or v_value not in ('1', '2', '3', '4') then
      raise exception 'Crew performance ratings must be 1 to 4 for known markers.';
    end if;
  end loop;

  if new.status = 'SUBMITTED' then
    if coalesce(array_length(new.phases, 1), 0) = 0 then
      raise exception 'Tick the flight phases observed before submitting.';
    end if;
    if (select count(*) from jsonb_object_keys(new.crm_ratings)) < 8 then
      raise exception 'Rate every crew performance marker before submitting.';
    end if;
    new.submitted_at := now();
  else
    new.submitted_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists trg_losa_observations_guard on public.losa_observations;
create trigger trg_losa_observations_guard before insert or update on public.losa_observations
for each row execute function public.losa_observations_guard();

alter table public.losa_observations enable row level security;

drop policy if exists "losa read" on public.losa_observations;
create policy "losa read" on public.losa_observations for select to authenticated
  using (observer_id = auth.uid() or public.losa_is_analyst());
drop policy if exists "losa insert" on public.losa_observations;
create policy "losa insert" on public.losa_observations for insert to authenticated
  with check (observer_id = auth.uid() and coalesce(public.current_sms_role(), 'viewer') <> 'viewer');
drop policy if exists "losa update" on public.losa_observations;
create policy "losa update" on public.losa_observations for update to authenticated
  using (observer_id = auth.uid() and status = 'DRAFT')
  with check (observer_id = auth.uid());
drop policy if exists "losa delete" on public.losa_observations;
create policy "losa delete" on public.losa_observations for delete to authenticated
  using (observer_id = auth.uid() and status = 'DRAFT');

grant select, insert, update, delete on public.losa_observations to authenticated;
grant usage on sequence public.losa_observation_seq to authenticated;
grant execute on function public.losa_is_analyst() to authenticated;

notify pgrst, 'reload schema';
commit;
