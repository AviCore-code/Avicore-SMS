-- AviCore SMS v7.20 - Risk Register
-- Groups the Hazard Log the way iQSMS groups its register, and records each hazard's
-- undesirable event, owner and its avoidance (preventive) and recovery controls.
--   hazard_threat_log.register_group  FLIGHT_OPS | GROUND_OPS | ENGINEERING (Aviation)
--                                     GENERAL_HSE | ENVIRONMENT (HSE) | RISK_OPPORTUNITY (both)
--   hazard_threat_log.top_event, owner_id
--   hazard_controls                   controls per hazard, rated by the control owner
-- Editors stay admin, safety_manager and gate_keeper; a control owner may rate their
-- own control. Idempotent.
begin;

alter table public.hazard_threat_log add column if not exists register_group text;
alter table public.hazard_threat_log add column if not exists top_event text;
alter table public.hazard_threat_log add column if not exists owner_id uuid references auth.users(id) on delete set null;

update public.hazard_threat_log
   set register_group = case when register = 'HSE' then 'GENERAL_HSE' else 'FLIGHT_OPS' end
 where register_group is null;

alter table public.hazard_threat_log alter column register_group set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hazard_register_group_fits') then
    alter table public.hazard_threat_log add constraint hazard_register_group_fits check (
      (register = 'AVIATION' and register_group in ('FLIGHT_OPS', 'GROUND_OPS', 'ENGINEERING', 'RISK_OPPORTUNITY'))
      or (register = 'HSE' and register_group in ('GENERAL_HSE', 'ENVIRONMENT', 'RISK_OPPORTUNITY'))
    );
  end if;
end;
$$;

-- A hazard saved without a group gets its register's default group.
create or replace function public.hazard_default_group()
returns trigger language plpgsql as $$
begin
  if new.register_group is null then
    new.register_group := case when new.register = 'HSE' then 'GENERAL_HSE' else 'FLIGHT_OPS' end;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_hazard_default_group on public.hazard_threat_log;
create trigger trg_hazard_default_group before insert or update on public.hazard_threat_log
for each row execute function public.hazard_default_group();

create index if not exists idx_hazard_register_group on public.hazard_threat_log(register_group);
create index if not exists idx_hazard_owner on public.hazard_threat_log(owner_id);

create table if not exists public.hazard_controls (
  id uuid primary key default gen_random_uuid(),
  hazard_id uuid not null references public.hazard_threat_log(id) on delete cascade,
  kind text not null check (kind in ('PREVENTIVE', 'RECOVERY')),
  description text not null check (btrim(description) <> ''),
  owner_id uuid references auth.users(id) on delete set null,
  effectiveness text not null default 'NOT_ASSESSED' check (effectiveness in ('NOT_ASSESSED', 'EFFECTIVE', 'PARTIAL', 'INEFFECTIVE')),
  effectiveness_note text,
  assessed_by uuid references auth.users(id),
  assessed_at timestamptz,
  sort_order int not null default 0,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_hazard_controls_hazard on public.hazard_controls(hazard_id);
create index if not exists idx_hazard_controls_owner on public.hazard_controls(owner_id);

create or replace function public.hazard_is_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_sms_role(), '') in ('admin', 'safety_manager', 'gate_keeper');
$$;

-- A control owner who is not an editor may change only the rating and its evidence.
create or replace function public.hazard_controls_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_editor boolean := public.hazard_is_editor();
begin
  if not v_editor then
    if old.owner_id is distinct from auth.uid() then
      raise exception 'Only the control owner or a gate keeper / safety manager can change this control.';
    end if;
    if new.hazard_id is distinct from old.hazard_id or new.kind is distinct from old.kind
       or new.description is distinct from old.description or new.owner_id is distinct from old.owner_id
       or new.sort_order is distinct from old.sort_order then
      raise exception 'The control owner can only rate the control.';
    end if;
  end if;
  if new.effectiveness is distinct from old.effectiveness or new.effectiveness_note is distinct from old.effectiveness_note then
    if new.effectiveness <> 'NOT_ASSESSED' and coalesce(btrim(new.effectiveness_note), '') = '' then
      raise exception 'Record the evidence for the control rating.';
    end if;
    new.assessed_by := auth.uid();
    new.assessed_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists trg_hazard_controls_guard on public.hazard_controls;
create trigger trg_hazard_controls_guard before update on public.hazard_controls
for each row execute function public.hazard_controls_guard();

alter table public.hazard_controls enable row level security;

drop policy if exists "hazard controls read" on public.hazard_controls;
create policy "hazard controls read" on public.hazard_controls for select to authenticated
  using (exists (select 1 from public.hazard_threat_log h where h.id = hazard_id));
drop policy if exists "hazard controls insert" on public.hazard_controls;
create policy "hazard controls insert" on public.hazard_controls for insert to authenticated
  with check (public.hazard_is_editor());
drop policy if exists "hazard controls update" on public.hazard_controls;
create policy "hazard controls update" on public.hazard_controls for update to authenticated
  using (public.hazard_is_editor() or owner_id = auth.uid())
  with check (public.hazard_is_editor() or owner_id = auth.uid());
drop policy if exists "hazard controls delete" on public.hazard_controls;
create policy "hazard controls delete" on public.hazard_controls for delete to authenticated
  using (public.hazard_is_editor());

grant select, insert, update, delete on public.hazard_controls to authenticated;
grant execute on function public.hazard_is_editor() to authenticated;

notify pgrst, 'reload schema';
commit;
