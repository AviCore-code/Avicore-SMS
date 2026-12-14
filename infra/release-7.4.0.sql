-- AviCore SMS v7.12 — Management of Change (MOC)
--
-- Tables:
--   moc_changes   one change request: classification, owner, approver, dates, decision trail
--   moc_tasks     implementation checklist (started from a template per change type)
--   moc_history   append-only trail of status changes
--
-- Links to other modules:
--   risk_assessments.source_moc_id -> moc_changes   (the safety risk assessment of the change)
--   A change that affects safety cannot go for approval until every linked risk
--   assessment is APPROVED. The hazards themselves are linked through the assessment's
--   risk items (risk_assessment_items.hazard_id -> hazard_threat_log).
--
-- Workflow rules must match src/domain/moc.js.
-- Requires public.current_sms_role() and v7_11_risk_assessment.sql. Additive only.

begin;

create or replace function public.moc_is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_sms_role() in ('admin','safety_manager');
$$;
revoke all on function public.moc_is_manager() from public;
grant execute on function public.moc_is_manager() to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create sequence if not exists public.moc_no_seq;

create table if not exists public.moc_changes (
  id uuid primary key default gen_random_uuid(),
  moc_no text not null unique default ('MOC-' || lpad(nextval('public.moc_no_seq')::text, 4, '0')),
  title text not null,
  change_type text not null check (change_type in ('OPERATIONAL','TECHNICAL','ORGANISATIONAL','REGULATORY','FACILITY')),
  description text,
  reason text,
  scope text,
  affected_departments text,
  owner_id uuid references auth.users(id),
  approver_id uuid references auth.users(id),
  planned_date date,
  safety_impact boolean,
  no_impact_justification text,
  status text not null default 'DRAFT'
    check (status in ('DRAFT','RISK_ASSESSMENT','PENDING_APPROVAL','IMPLEMENTATION','POST_REVIEW','CLOSED','REJECTED','CANCELLED')),
  status_comment text,
  approval_note text,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  implemented_at timestamptz,
  effectiveness_note text,
  closed_by uuid references auth.users(id),
  closed_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_moc_status on public.moc_changes(status);
create index if not exists idx_moc_owner on public.moc_changes(owner_id);
create index if not exists idx_moc_approver on public.moc_changes(approver_id);

create table if not exists public.moc_tasks (
  id uuid primary key default gen_random_uuid(),
  moc_id uuid not null references public.moc_changes(id) on delete cascade,
  title text not null,
  department text,
  assignee_id uuid references auth.users(id),
  due_date date,
  status text not null default 'OPEN' check (status in ('OPEN','DONE','NOT_APPLICABLE')),
  completion_note text,
  completed_by uuid references auth.users(id),
  completed_at timestamptz,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_moc_tasks_moc on public.moc_tasks(moc_id);
create index if not exists idx_moc_tasks_assignee on public.moc_tasks(assignee_id);

create table if not exists public.moc_history (
  id bigint generated always as identity primary key,
  moc_id uuid not null references public.moc_changes(id) on delete cascade,
  from_status text,
  to_status text not null,
  comment text,
  changed_by uuid references auth.users(id) default auth.uid(),
  changed_at timestamptz not null default now()
);
create index if not exists idx_moc_history_moc on public.moc_history(moc_id);

-- Link from Risk Assessment to the change it assesses.
alter table public.risk_assessments add column if not exists source_moc_id uuid references public.moc_changes(id) on delete set null;
create index if not exists idx_ra_source_moc on public.risk_assessments(source_moc_id);

-- Only safety managers may (re)link an assessment to a change; the risk owner can only approve.
create or replace function public.risk_assessments_moc_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source_moc_id is distinct from old.source_moc_id and not public.moc_is_manager() then
    raise exception 'Only a safety manager or admin can link an assessment to a change.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_risk_assessments_moc_guard on public.risk_assessments;
create trigger trg_risk_assessments_moc_guard before update on public.risk_assessments
for each row execute function public.risk_assessments_moc_guard();

-- ---------------------------------------------------------------------------
-- 2. Change workflow
-- ---------------------------------------------------------------------------
create or replace function public.moc_status(p_moc_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select status from public.moc_changes where id = p_moc_id;
$$;

-- Who may edit the content of a change (and its checklist) right now.
create or replace function public.moc_can_edit_content(p_status text, p_created_by uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (public.moc_is_manager() and p_status in ('DRAFT','RISK_ASSESSMENT'))
      or (p_status = 'DRAFT' and p_created_by = auth.uid());
$$;

create or replace function public.moc_changes_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  manager boolean := public.moc_is_manager();
  admin boolean := public.current_sms_role() = 'admin';
  me uuid := auth.uid();
  content_changed boolean;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if me is null then raise exception 'Sign in to raise a change request.'; end if;
    new.status := 'DRAFT';
    new.created_by := me;
    new.approved_by := null; new.approved_at := null; new.implemented_at := null;
    new.closed_by := null; new.closed_at := null; new.effectiveness_note := null; new.approval_note := null;
    return new;
  end if;

  content_changed :=
       new.title is distinct from old.title or new.change_type is distinct from old.change_type
    or new.description is distinct from old.description or new.reason is distinct from old.reason
    or new.scope is distinct from old.scope or new.affected_departments is distinct from old.affected_departments
    or new.owner_id is distinct from old.owner_id or new.approver_id is distinct from old.approver_id
    or new.planned_date is distinct from old.planned_date or new.safety_impact is distinct from old.safety_impact
    or new.no_impact_justification is distinct from old.no_impact_justification
    or new.created_by is distinct from old.created_by;

  if content_changed and not public.moc_can_edit_content(old.status, old.created_by) then
    raise exception 'This change request cannot be edited now.';
  end if;
  if new.created_by is distinct from old.created_by then raise exception 'The originator cannot be changed.'; end if;

  if new.status is not distinct from old.status then
    if not content_changed then
      -- Decision fields only change together with a status change.
      if new.status_comment is distinct from old.status_comment or new.approval_note is distinct from old.approval_note
         or new.effectiveness_note is distinct from old.effectiveness_note then
        raise exception 'Decision notes are recorded with a status change.';
      end if;
    end if;
    return new;
  end if;

  -- Status change: valid transition, right person, gates.
  if not (
    (old.status = 'DRAFT'            and new.status in ('RISK_ASSESSMENT','CANCELLED')) or
    (old.status = 'RISK_ASSESSMENT'  and new.status in ('PENDING_APPROVAL','CANCELLED')) or
    (old.status = 'PENDING_APPROVAL' and new.status in ('IMPLEMENTATION','RISK_ASSESSMENT','REJECTED')) or
    (old.status = 'IMPLEMENTATION'   and new.status = 'POST_REVIEW') or
    (old.status = 'POST_REVIEW'      and new.status in ('CLOSED','IMPLEMENTATION'))
  ) then
    raise exception 'Invalid change transition: % -> %', old.status, new.status;
  end if;

  if old.status = 'PENDING_APPROVAL' then
    if not (admin or (old.approver_id is not null and old.approver_id = me)) then
      raise exception 'Only the designated approver can decide on this change.';
    end if;
  elsif old.status = 'IMPLEMENTATION' then
    if not (manager or (old.owner_id is not null and old.owner_id = me)) then
      raise exception 'Only the change owner or a safety manager can complete implementation.';
    end if;
  elsif not manager then
    raise exception 'Only a safety manager or admin can move this change.';
  end if;

  if old.status = 'DRAFT' and new.status = 'RISK_ASSESSMENT' then
    if coalesce(btrim(new.title),'') = '' or coalesce(btrim(new.description),'') = '' or coalesce(btrim(new.reason),'') = '' then
      raise exception 'Give the title, description and reason for the change.';
    end if;
    if new.owner_id is null then raise exception 'Assign a change owner.'; end if;
    if new.planned_date is null then raise exception 'Set the planned implementation date.'; end if;
  end if;

  if new.status = 'PENDING_APPROVAL' then
    if new.safety_impact is null then
      raise exception 'Decide whether the change affects safety.';
    elsif new.safety_impact then
      if not exists (select 1 from public.risk_assessments where source_moc_id = new.id) then
        raise exception 'Link an approved risk assessment to this change.';
      end if;
      if exists (select 1 from public.risk_assessments where source_moc_id = new.id and status <> 'APPROVED') then
        raise exception 'Every linked risk assessment must be approved first.';
      end if;
    elsif coalesce(btrim(new.no_impact_justification),'') = '' then
      raise exception 'Justify why the change has no safety impact.';
    end if;
    if not exists (select 1 from public.moc_tasks where moc_id = new.id) then
      raise exception 'Add the implementation tasks.';
    end if;
    if new.approver_id is null then raise exception 'Assign the approver.'; end if;
  end if;

  if old.status = 'PENDING_APPROVAL' and new.status = 'IMPLEMENTATION' then
    new.approved_by := me;
    new.approved_at := now();
  end if;

  if new.status = 'POST_REVIEW' then
    if exists (select 1 from public.moc_tasks where moc_id = new.id and status = 'OPEN') then
      raise exception 'Every task must be done or marked not applicable.';
    end if;
    new.implemented_at := now();
  end if;

  if new.status = 'CLOSED' then
    if coalesce(btrim(new.effectiveness_note),'') = '' then
      raise exception 'Record the post-implementation review.';
    end if;
    new.closed_by := me;
    new.closed_at := now();
  end if;

  if (new.status in ('REJECTED','CANCELLED')
      or (old.status = 'PENDING_APPROVAL' and new.status = 'RISK_ASSESSMENT')
      or (old.status = 'POST_REVIEW' and new.status = 'IMPLEMENTATION'))
     and coalesce(btrim(new.status_comment),'') = '' then
    raise exception 'Give a reason.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_moc_changes_before_write on public.moc_changes;
create trigger trg_moc_changes_before_write before insert or update on public.moc_changes
for each row execute function public.moc_changes_before_write();

create or replace function public.moc_changes_log_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.moc_history (moc_id, from_status, to_status, comment) values (new.id, null, new.status, 'Change request raised');
  elsif new.status is distinct from old.status then
    insert into public.moc_history (moc_id, from_status, to_status, comment)
    values (new.id, old.status, new.status,
            case when new.status = 'CLOSED' then new.effectiveness_note
                 when old.status = 'PENDING_APPROVAL' and new.status = 'IMPLEMENTATION' then coalesce(new.approval_note, 'Approved')
                 else new.status_comment end);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_moc_changes_log_history on public.moc_changes;
create trigger trg_moc_changes_log_history after insert or update on public.moc_changes
for each row execute function public.moc_changes_log_history();

-- ---------------------------------------------------------------------------
-- 3. Tasks
-- ---------------------------------------------------------------------------
create or replace function public.moc_tasks_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ch public.moc_changes%rowtype;
  manager boolean := public.moc_is_manager();
  me uuid := auth.uid();
  editor boolean;
  owner boolean;
begin
  select * into ch from public.moc_changes where id = coalesce(new.moc_id, old.moc_id);
  owner := ch.owner_id is not null and ch.owner_id = me;
  editor := ch.status in ('DRAFT','RISK_ASSESSMENT','IMPLEMENTATION')
            and (manager or owner or (ch.status = 'DRAFT' and ch.created_by = me));

  if tg_op in ('INSERT','DELETE') then
    if not editor then raise exception 'The checklist cannot be changed now.'; end if;
    if tg_op = 'DELETE' then return old; end if;
    new.status := 'OPEN';
    new.completed_by := null; new.completed_at := null; new.completion_note := null;
    return new;
  end if;

  new.updated_at := now();
  if new.moc_id is distinct from old.moc_id then raise exception 'A task cannot be moved to another change.'; end if;

  if (new.title is distinct from old.title or new.department is distinct from old.department
      or new.assignee_id is distinct from old.assignee_id or new.due_date is distinct from old.due_date) and not editor then
    raise exception 'The checklist cannot be changed now.';
  end if;

  if new.status is distinct from old.status then
    if ch.status <> 'IMPLEMENTATION' then raise exception 'Tasks are completed during implementation.'; end if;
    if new.status = 'DONE' then
      if not (manager or owner or (old.assignee_id is not null and old.assignee_id = me)) then
        raise exception 'Only the assignee, change owner or a safety manager can complete this task.';
      end if;
    elsif not (manager or owner) then
      raise exception 'Only the change owner or a safety manager can do that.';
    end if;
    if new.status = 'OPEN' then
      new.completed_by := null; new.completed_at := null;
    else
      if coalesce(btrim(new.completion_note),'') = '' then raise exception 'Add a note on what was done.'; end if;
      new.completed_by := me; new.completed_at := now();
    end if;
  elsif new.completion_note is distinct from old.completion_note and not (manager or owner) then
    raise exception 'The completion note is recorded when the task is completed.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_moc_tasks_before_write on public.moc_tasks;
create trigger trg_moc_tasks_before_write before insert or update or delete on public.moc_tasks
for each row execute function public.moc_tasks_before_write();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (the triggers above enforce who may do what)
-- ---------------------------------------------------------------------------
alter table public.moc_changes enable row level security;
alter table public.moc_tasks enable row level security;
alter table public.moc_history enable row level security;

grant select, insert, update on public.moc_changes to authenticated;
grant select, insert, update, delete on public.moc_tasks to authenticated;
grant select on public.moc_history to authenticated;
grant usage on sequence public.moc_no_seq to authenticated;

drop policy if exists "moc read" on public.moc_changes;
create policy "moc read" on public.moc_changes for select to authenticated using (true);
drop policy if exists "moc insert" on public.moc_changes;
create policy "moc insert" on public.moc_changes for insert to authenticated with check (created_by = auth.uid());
drop policy if exists "moc update" on public.moc_changes;
create policy "moc update" on public.moc_changes for update to authenticated
  using (public.moc_is_manager() or owner_id = auth.uid() or approver_id = auth.uid() or created_by = auth.uid()
         or public.current_sms_role() = 'admin')
  with check (true);

drop policy if exists "moc tasks read" on public.moc_tasks;
create policy "moc tasks read" on public.moc_tasks for select to authenticated using (true);
drop policy if exists "moc tasks insert" on public.moc_tasks;
create policy "moc tasks insert" on public.moc_tasks for insert to authenticated with check (true);
drop policy if exists "moc tasks update" on public.moc_tasks;
create policy "moc tasks update" on public.moc_tasks for update to authenticated using (true) with check (true);
drop policy if exists "moc tasks delete" on public.moc_tasks;
create policy "moc tasks delete" on public.moc_tasks for delete to authenticated using (true);

drop policy if exists "moc history read" on public.moc_history;
create policy "moc history read" on public.moc_history for select to authenticated using (true);

notify pgrst, 'reload schema';
commit;
