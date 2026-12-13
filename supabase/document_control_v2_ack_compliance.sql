-- AviCore SMS - document acknowledgement compliance, audience snapshots and reminders
begin;

alter table public.document_revisions
  add column if not exists acknowledgement_due_date date;

create table if not exists public.document_revision_departments (
  revision_id uuid not null references public.document_revisions(id) on delete cascade,
  department text not null,
  primary key (revision_id, department)
);

create table if not exists public.document_revision_assignments (
  revision_id uuid not null references public.document_revisions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  assignee_name text not null,
  department text not null,
  assigned_at timestamptz not null default now(),
  last_reminded_at timestamptz,
  reminder_count integer not null default 0 check (reminder_count >= 0),
  primary key (revision_id, user_id)
);

create index if not exists document_assignment_user_idx
  on public.document_revision_assignments(user_id, revision_id);
create index if not exists document_assignment_revision_reminder_idx
  on public.document_revision_assignments(revision_id, last_reminded_at);

alter table public.document_revision_departments enable row level security;
alter table public.document_revision_assignments enable row level security;

grant select on public.document_revision_departments to authenticated;
grant select on public.document_revision_assignments to authenticated;

drop policy if exists "revision departments assigned or controller read" on public.document_revision_departments;
create policy "revision departments assigned or controller read"
on public.document_revision_departments for select to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
  or exists (
    select 1 from public.document_revision_assignments a
    where a.revision_id = document_revision_departments.revision_id
      and a.user_id = (select auth.uid())
  )
);

drop policy if exists "revision assignments own or controller read" on public.document_revision_assignments;
create policy "revision assignments own or controller read"
on public.document_revision_assignments for select to authenticated using (
  user_id = (select auth.uid()) or public.current_sms_role() in ('admin','safety_manager')
);

drop policy if exists "documents department read" on public.documents;
drop policy if exists "documents assigned revision read" on public.documents;
create policy "documents assigned revision read" on public.documents for select to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
  or exists (
    select 1 from public.document_revision_assignments a
    where a.revision_id = documents.current_revision_id
      and a.user_id = (select auth.uid())
  )
  or (
    not exists (select 1 from public.document_revision_departments rd where rd.revision_id = documents.current_revision_id)
    and (
      department = 'All Departments'
      or department = (select p.department from public.profiles p where p.id = (select auth.uid()))
    )
  )
);

create or replace function public.assign_document_revision_audience(
  target_revision_id uuid,
  applicable_departments text[]
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_count integer;
begin
  if (select auth.uid()) is null or public.current_sms_role() not in ('admin','safety_manager') then
    raise exception 'Not authorized to assign a document audience';
  end if;
  if coalesce(array_length(applicable_departments, 1), 0) = 0 then
    raise exception 'At least one applicable department is required';
  end if;
  if not exists (
    select 1 from public.document_revisions r
    where r.id = target_revision_id and r.uploaded_by = (select auth.uid())
  ) then
    raise exception 'Revision not found or not owned by publisher';
  end if;

  insert into public.document_revision_departments (revision_id, department)
  select target_revision_id, department
  from unnest(applicable_departments) department
  where nullif(btrim(department), '') is not null
  on conflict do nothing;

  insert into public.document_revision_assignments (revision_id, user_id, assignee_name, department)
  select target_revision_id, p.id, coalesce(nullif(p.full_name, ''), p.email, p.id::text), coalesce(p.department, 'Unassigned')
  from public.profiles p
  where coalesce(p.is_active, true)
    and (
      'All Departments' = any(applicable_departments)
      or p.department = any(applicable_departments)
    )
  on conflict do nothing;

  get diagnostics assigned_count = row_count;
  return assigned_count;
end;
$$;

revoke all on function public.assign_document_revision_audience(uuid, text[]) from public;
grant execute on function public.assign_document_revision_audience(uuid, text[]) to authenticated;

create or replace function public.remind_document_revision(target_revision_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  reminded_count integer;
begin
  if (select auth.uid()) is null or public.current_sms_role() not in ('admin','safety_manager') then
    raise exception 'Not authorized to send document reminders';
  end if;

  insert into public.notification_center (
    recipient_id, title, message, notification_type, entity_type, entity_id
  )
  select a.user_id,
    'Document acknowledgement required',
    d.document_code || ' Rev. ' || r.revision_no || ' requires your acknowledgement by ' ||
      coalesce(to_char(r.acknowledgement_due_date, 'DD Mon YYYY'), 'the requested date') || '.',
    case when r.acknowledgement_due_date < current_date then 'warning' else 'info' end,
    'document_revision', r.id
  from public.document_revision_assignments a
  join public.document_revisions r on r.id = a.revision_id
  join public.documents d on d.id = r.document_id
  left join public.document_acknowledgements ack
    on ack.revision_id = a.revision_id and ack.user_id = a.user_id
  where a.revision_id = target_revision_id and ack.acknowledged_at is null;

  get diagnostics reminded_count = row_count;

  update public.document_revision_assignments a
  set last_reminded_at = now(), reminder_count = reminder_count + 1
  where a.revision_id = target_revision_id
    and not exists (
      select 1 from public.document_acknowledgements ack
      where ack.revision_id = a.revision_id
        and ack.user_id = a.user_id
        and ack.acknowledged_at is not null
    );

  return reminded_count;
end;
$$;

revoke all on function public.remind_document_revision(uuid) from public;
grant execute on function public.remind_document_revision(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
