-- AviCore SMS release 7.7.0: Investigation case module (v7_15)
-- AviCore SMS v7.7.0: Investigation cases.
--
-- Turns public.investigations (one row per report) into a tracked case:
--   OPEN -> IN_PROGRESS -> PENDING_REVIEW -> COMPLETED   (review can return it to IN_PROGRESS)
-- with a lead investigator, due date, method, contributing factor categories and
-- recommendations. A safety manager accepts or rejects each recommendation; accepting one
-- raises a corrective action in public.capa_actions. Completing the case moves the report
-- from INVESTIGATION to CAPA and writes workflow_history.
--
-- Must stay in sync with src/domain/investigation.js. Safe to re-run.
-- Requires public.current_sms_role() and auth.uid().

-- ---------------------------------------------------------------- investigations
alter table public.investigations add column if not exists investigation_no text;
alter table public.investigations add column if not exists status text not null default 'OPEN';
alter table public.investigations add column if not exists lead_investigator_id uuid references auth.users(id);
alter table public.investigations add column if not exists due_date date;
alter table public.investigations add column if not exists method text;
alter table public.investigations add column if not exists summary text;
alter table public.investigations add column if not exists factor_categories text[] not null default '{}';
alter table public.investigations add column if not exists no_recommendation_reason text;
alter table public.investigations add column if not exists review_comment text;
alter table public.investigations add column if not exists started_at timestamptz;
alter table public.investigations add column if not exists submitted_at timestamptz;
alter table public.investigations add column if not exists completed_at timestamptz;
alter table public.investigations add column if not exists completed_by uuid references auth.users(id);
alter table public.investigations add column if not exists created_by uuid references auth.users(id) default auth.uid();

alter table public.investigations drop constraint if exists investigations_status_check;
alter table public.investigations add constraint investigations_status_check
  check (status in ('OPEN','IN_PROGRESS','PENDING_REVIEW','COMPLETED'));
alter table public.investigations drop constraint if exists investigations_method_check;
alter table public.investigations add constraint investigations_method_check
  check (method is null or method in ('MEDA','FIVE_WHYS','FISHBONE','HFACS','TEM','OTHER'));
alter table public.investigations drop constraint if exists investigations_factor_categories_check;
alter table public.investigations add constraint investigations_factor_categories_check
  check (factor_categories <@ array['INFORMATION','EQUIPMENT','AIRCRAFT_DESIGN','TASK','KNOWLEDGE','INDIVIDUAL',
                                    'ENVIRONMENT','WEATHER','ORGANISATION','SUPERVISION','COMMUNICATION']::text[]);

create sequence if not exists public.investigation_no_seq;
update public.investigations
   set investigation_no = 'INV-' || lpad(nextval('public.investigation_no_seq')::text, 4, '0')
 where investigation_no is null;
create unique index if not exists investigations_investigation_no_key on public.investigations(investigation_no);
create index if not exists idx_investigations_status on public.investigations(status);
create index if not exists idx_investigations_lead on public.investigations(lead_investigator_id);

create or replace function public.inv_is_manager()
returns boolean language sql stable security definer set search_path = public
as $$ select public.current_sms_role() in ('admin','safety_manager'); $$;

-- ---------------------------------------------------------------- recommendations
create table if not exists public.investigation_recommendations (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  recommendation text not null check (btrim(recommendation) <> ''),
  owner_id uuid references auth.users(id),
  due_date date,
  status text not null default 'PROPOSED' check (status in ('PROPOSED','ACCEPTED','REJECTED')),
  decision_note text,
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  capa_action_id uuid references public.capa_actions(id) on delete set null,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_inv_recs_investigation on public.investigation_recommendations(investigation_id);

-- ---------------------------------------------------------------- history
create table if not exists public.investigation_history (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid not null references public.investigations(id) on delete cascade,
  from_status text,
  to_status text not null,
  comment text,
  performed_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_inv_history_investigation on public.investigation_history(investigation_id, created_at);

-- ---------------------------------------------------------------- investigation guard
create or replace function public.inv_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_manager boolean := public.inv_is_manager();
  v_lead boolean;
  v_recs int;
  v_open_recs int;
  v_report_status text;
  v_issues text := '';
begin
  if tg_op = 'INSERT' then
    if not v_manager then raise exception 'Only a safety manager can open an investigation.'; end if;
    select status into v_report_status from public.safety_reports where id = new.report_id;
    if v_report_status is distinct from 'INVESTIGATION' then
      raise exception 'The report must be in INVESTIGATION to open an investigation.';
    end if;
    new.status := 'OPEN';
    new.investigation_no := coalesce(new.investigation_no, 'INV-' || lpad(nextval('public.investigation_no_seq')::text, 4, '0'));
    new.due_date := coalesce(new.due_date, current_date + 30);
    new.created_by := coalesce(new.created_by, auth.uid());
    new.started_at := null; new.submitted_at := null; new.completed_at := null; new.completed_by := null;
    return new;
  end if;

  -- UPDATE
  if old.status = 'COMPLETED' then raise exception 'A completed investigation cannot be changed.'; end if;
  if new.report_id is distinct from old.report_id or new.investigation_no is distinct from old.investigation_no
     or new.created_by is distinct from old.created_by then
    raise exception 'Report, number and creator of an investigation cannot be changed.';
  end if;

  v_lead := auth.uid() is not null and auth.uid() = old.lead_investigator_id;

  if (new.lead_investigator_id is distinct from old.lead_investigator_id or new.due_date is distinct from old.due_date)
     and not v_manager then
    raise exception 'Only a safety manager can change the lead investigator or due date.';
  end if;

  if (new.immediate_cause, new.contributing_factors, new.root_cause, new.recommendation, new.summary, new.method,
      new.factor_categories, new.no_recommendation_reason, new.tem_assessment)
     is distinct from
     (old.immediate_cause, old.contributing_factors, old.root_cause, old.recommendation, old.summary, old.method,
      old.factor_categories, old.no_recommendation_reason, old.tem_assessment) then
    if old.status not in ('OPEN','IN_PROGRESS') then
      raise exception 'The investigation can only be edited while it is open or in progress.';
    end if;
    if not (v_manager or v_lead) then
      raise exception 'Only the lead investigator or a safety manager can edit the investigation.';
    end if;
  end if;

  if new.review_comment is distinct from old.review_comment and not v_manager then
    raise exception 'Only a safety manager can write the review comment.';
  end if;

  if new.status is distinct from old.status then
    if not ((old.status = 'OPEN' and new.status = 'IN_PROGRESS')
         or (old.status = 'IN_PROGRESS' and new.status = 'PENDING_REVIEW')
         or (old.status = 'PENDING_REVIEW' and new.status in ('COMPLETED','IN_PROGRESS'))) then
      raise exception 'Cannot move an investigation from % to %.', old.status, new.status;
    end if;

    if old.status in ('OPEN','IN_PROGRESS') then
      if not (v_manager or v_lead) then
        raise exception 'Only the lead investigator or a safety manager can do this.';
      end if;
      if new.status = 'IN_PROGRESS' then new.started_at := coalesce(old.started_at, now()); end if;
      if new.status = 'PENDING_REVIEW' then
        select count(*) into v_recs from public.investigation_recommendations where investigation_id = old.id;
        if new.lead_investigator_id is null then v_issues := v_issues || ' Assign a lead investigator.'; end if;
        if coalesce(btrim(new.immediate_cause),'') = '' then v_issues := v_issues || ' Describe the immediate cause.'; end if;
        if coalesce(btrim(new.root_cause),'') = '' then v_issues := v_issues || ' Record the root cause.'; end if;
        if coalesce(cardinality(new.factor_categories),0) = 0 then v_issues := v_issues || ' Tag at least one contributing factor category.'; end if;
        if v_recs = 0 and coalesce(btrim(new.no_recommendation_reason),'') = '' then
          v_issues := v_issues || ' Add a recommendation, or explain why none is needed.';
        end if;
        if v_issues <> '' then raise exception 'Not ready for review:%', v_issues; end if;
        new.submitted_at := now();
      end if;
    else
      if not v_manager then raise exception 'Only a safety manager can review an investigation.'; end if;
      if new.status = 'IN_PROGRESS' and coalesce(btrim(new.review_comment),'') = '' then
        raise exception 'Say what needs more work before returning the investigation.';
      end if;
      if new.status = 'COMPLETED' then
        select count(*) into v_open_recs from public.investigation_recommendations
         where investigation_id = old.id and status = 'PROPOSED';
        if v_open_recs > 0 then raise exception 'Accept or reject every recommendation first.'; end if;
        new.completed_at := now();
        new.completed_by := auth.uid();
      end if;
    end if;
  elsif new.started_at is distinct from old.started_at or new.submitted_at is distinct from old.submitted_at
     or new.completed_at is distinct from old.completed_at or new.completed_by is distinct from old.completed_by then
    raise exception 'Workflow timestamps are set by the system.';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_inv_guard on public.investigations;
create trigger trg_inv_guard before insert or update on public.investigations
  for each row execute function public.inv_guard();

create or replace function public.inv_after_change()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_report_status text;
begin
  if tg_op = 'INSERT' then
    insert into public.investigation_history(investigation_id, from_status, to_status, comment, performed_by)
    values (new.id, null, new.status, 'Investigation opened', auth.uid());
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.investigation_history(investigation_id, from_status, to_status, comment, performed_by)
    values (new.id, old.status, new.status,
            case when old.status = 'PENDING_REVIEW' and new.status = 'IN_PROGRESS' then new.review_comment end,
            auth.uid());
    if new.status = 'COMPLETED' then
      update public.safety_reports set status = 'CAPA', updated_at = now()
       where id = new.report_id and status = 'INVESTIGATION'
       returning status into v_report_status;
      if v_report_status is not null then
        insert into public.workflow_history(report_id, action, from_status, to_status, performed_by)
        values (new.report_id, 'INVESTIGATION_COMPLETED', 'INVESTIGATION', 'CAPA', auth.uid());
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_inv_after_change on public.investigations;
create trigger trg_inv_after_change after insert or update on public.investigations
  for each row execute function public.inv_after_change();

-- ---------------------------------------------------------------- recommendation guard
create or replace function public.inv_rec_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_inv public.investigations%rowtype;
  v_manager boolean := public.inv_is_manager();
  v_lead boolean;
  v_owner_email text;
  v_capa uuid;
begin
  select * into v_inv from public.investigations
   where id = coalesce(new.investigation_id, old.investigation_id);
  if not found then raise exception 'Investigation not found.'; end if;
  v_lead := auth.uid() is not null and auth.uid() = v_inv.lead_investigator_id;

  if tg_op = 'DELETE' then
    if old.status <> 'PROPOSED' then raise exception 'A decided recommendation cannot be deleted.'; end if;
    if v_inv.status not in ('OPEN','IN_PROGRESS') or not (v_manager or v_lead) then
      raise exception 'Only the lead or a safety manager can remove a recommendation while the case is being worked on.';
    end if;
    return old;
  end if;

  if v_inv.status = 'COMPLETED' then raise exception 'The investigation is already completed.'; end if;

  if tg_op = 'INSERT' then
    if v_inv.status not in ('OPEN','IN_PROGRESS') or not (v_manager or v_lead) then
      raise exception 'Only the lead or a safety manager can add recommendations while the case is being worked on.';
    end if;
    new.status := 'PROPOSED';
    new.decided_by := null; new.decided_at := null; new.decision_note := null; new.capa_action_id := null;
    new.created_by := coalesce(new.created_by, auth.uid());
    return new;
  end if;

  -- UPDATE
  if new.investigation_id is distinct from old.investigation_id then
    raise exception 'A recommendation cannot be moved to another investigation.';
  end if;
  if old.status <> 'PROPOSED' then raise exception 'A decided recommendation cannot be changed.'; end if;

  if new.recommendation is distinct from old.recommendation
     and not (v_inv.status in ('OPEN','IN_PROGRESS') and (v_manager or v_lead)) then
    raise exception 'The recommendation text can only be edited by the lead or a safety manager while the case is being worked on.';
  end if;
  if (new.owner_id is distinct from old.owner_id or new.due_date is distinct from old.due_date)
     and not (v_manager or (v_lead and v_inv.status in ('OPEN','IN_PROGRESS'))) then
    raise exception 'Only the lead (while working) or a safety manager can set the owner and due date.';
  end if;

  if new.status is distinct from old.status then
    if not v_manager then raise exception 'Only a safety manager can decide on recommendations.'; end if;
    if new.status not in ('ACCEPTED','REJECTED') then raise exception 'Choose accept or reject.'; end if;
    if new.status = 'ACCEPTED' then
      if new.owner_id is null then raise exception 'Assign an owner before accepting.'; end if;
      if new.due_date is null then raise exception 'Set a due date before accepting.'; end if;
      select coalesce(p.email, u.email) into v_owner_email
        from auth.users u left join public.profiles p on p.id = u.id where u.id = new.owner_id;
      insert into public.capa_actions(report_id, action, owner_email, due_date, status)
      values (v_inv.report_id, new.recommendation, v_owner_email, new.due_date, 'OPEN')
      returning id into v_capa;
      new.capa_action_id := v_capa;
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
  elsif new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at
     or new.capa_action_id is distinct from old.capa_action_id or new.decision_note is distinct from old.decision_note then
    raise exception 'Decision fields are set when the recommendation is decided.';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_inv_rec_guard on public.investigation_recommendations;
create trigger trg_inv_rec_guard before insert or update or delete on public.investigation_recommendations
  for each row execute function public.inv_rec_guard();

-- ---------------------------------------------------------------- row level security
alter table public.investigations enable row level security;
drop policy if exists investigations_role_access on public.investigations;
drop policy if exists "investigation role read" on public.investigations;
drop policy if exists "investigation role write" on public.investigations;
drop policy if exists "investigations read" on public.investigations;
drop policy if exists "investigations insert" on public.investigations;
drop policy if exists "investigations update" on public.investigations;
create policy "investigations read" on public.investigations for select to authenticated
  using (public.current_sms_role() in ('admin','safety_manager','investigator') or lead_investigator_id = auth.uid());
create policy "investigations insert" on public.investigations for insert to authenticated
  with check (public.inv_is_manager());
create policy "investigations update" on public.investigations for update to authenticated
  using (public.inv_is_manager() or lead_investigator_id = auth.uid())
  with check (public.inv_is_manager() or lead_investigator_id = auth.uid());

alter table public.investigation_recommendations enable row level security;
drop policy if exists "inv recs read" on public.investigation_recommendations;
drop policy if exists "inv recs write" on public.investigation_recommendations;
create policy "inv recs read" on public.investigation_recommendations for select to authenticated
  using (owner_id = auth.uid() or exists (
    select 1 from public.investigations i where i.id = investigation_id
       and (public.current_sms_role() in ('admin','safety_manager','investigator') or i.lead_investigator_id = auth.uid())));
create policy "inv recs write" on public.investigation_recommendations for all to authenticated
  using (exists (select 1 from public.investigations i where i.id = investigation_id
                  and (public.inv_is_manager() or i.lead_investigator_id = auth.uid())))
  with check (exists (select 1 from public.investigations i where i.id = investigation_id
                  and (public.inv_is_manager() or i.lead_investigator_id = auth.uid())));

alter table public.investigation_history enable row level security;
drop policy if exists "inv history read" on public.investigation_history;
create policy "inv history read" on public.investigation_history for select to authenticated
  using (exists (select 1 from public.investigations i where i.id = investigation_id
                  and (public.current_sms_role() in ('admin','safety_manager','investigator') or i.lead_investigator_id = auth.uid())));

grant select, insert, update on public.investigations to authenticated;
grant select, insert, update, delete on public.investigation_recommendations to authenticated;
grant select on public.investigation_history to authenticated;
grant usage on sequence public.investigation_no_seq to authenticated;
