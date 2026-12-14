-- AviCore SMS v7.23 - recognise signed-in users under PostgREST v12
-- PostgREST v12 passes the signed-in user only as request.jwt.claims (JSON). The
-- auth.uid() set by infra/vps-bootstrap.sql read only the older request.jwt.claim.sub,
-- so every signed-in user was treated as anonymous: current_sms_role() fell back to
-- 'viewer' and access rules that check auth.uid() refused them. Read both forms, as
-- Supabase's own definition (and auth.role/email/jwt here) already do. Idempotent.
begin;

create or replace function auth.uid()
returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

commit;

-- AviCore SMS v7.22 - Email notifications
-- notification_preferences  each person's choice: daily summary and/or immediate emails
-- notification_outbox       emails waiting to be sent, and a record of those sent
-- notification_digest_runs  one row per day the morning summary went out
-- Assignment triggers queue an immediate email for the person given new work. The
-- notifier on the server (notifier/notify.mjs) sends the outbox and the weekday summary.
-- People never get emails about their own actions. A failure to queue never blocks the
-- change itself. Idempotent.
begin;

create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_digest boolean not null default true,
  immediate boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('IMMEDIATE', 'DIGEST')),
  subject text not null,
  body text not null,
  link text,
  dedupe_key text unique,
  status text not null default 'PENDING' check (status in ('PENDING', 'SENT', 'LOGGED', 'FAILED', 'SKIPPED')),
  attempts int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists idx_outbox_pending on public.notification_outbox(status, created_at) where status = 'PENDING';
create index if not exists idx_outbox_user on public.notification_outbox(user_id, created_at desc);

create table if not exists public.notification_digest_runs (
  run_date date primary key,
  started_at timestamptz not null default now(),
  people int,
  emails int
);

alter table public.notification_preferences enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.notification_digest_runs enable row level security;

drop policy if exists "own preferences read" on public.notification_preferences;
create policy "own preferences read" on public.notification_preferences for select to authenticated using (user_id = auth.uid());
drop policy if exists "own preferences insert" on public.notification_preferences;
create policy "own preferences insert" on public.notification_preferences for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "own preferences update" on public.notification_preferences;
create policy "own preferences update" on public.notification_preferences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- People read their own emails; only the notifier (service role) writes the outbox.
drop policy if exists "own outbox read" on public.notification_outbox;
create policy "own outbox read" on public.notification_outbox for select to authenticated using (user_id = auth.uid());

grant select, insert, update on public.notification_preferences to authenticated;
grant select on public.notification_outbox to authenticated;

-- Queue one immediate email. Skips nobody, the person acting, and people who turned
-- immediate emails off. A repeated key (same item, same person) is queued once.
create or replace function public.notify_enqueue(p_user uuid, p_subject text, p_body text, p_link text, p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = auth.uid() then
    return;
  end if;
  if exists (select 1 from public.notification_preferences where user_id = p_user and not immediate) then
    return;
  end if;
  if not exists (select 1 from public.profiles where id = p_user and coalesce(is_active, true) and coalesce(email, '') <> '') then
    return;
  end if;
  insert into public.notification_outbox(user_id, kind, subject, body, link, dedupe_key)
  values (p_user, 'IMMEDIATE', p_subject, p_body, p_link, p_key)
  on conflict (dedupe_key) do nothing;
exception when others then
  raise warning 'notify_enqueue skipped: %', sqlerrm;
end;
$$;
revoke all on function public.notify_enqueue(uuid, text, text, text, text) from public;

create or replace function public.notify_on_assignment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_no text;
  v_title text;
  v_id uuid;
  v_label text;
begin
  case tg_table_name
  when 'report_allocations' then
    select report_no, title into v_no, v_title from public.safety_reports where id = new.report_id;
    v_label := case new.role when 'RISK_EVALUATOR' then 'risk evaluator' when 'CAA_RESPONSIBLE' then 'CAAT responsible person' else 'reader' end;
    perform public.notify_enqueue(new.user_id, format('Report %s allocated to you', v_no),
      format('You have been allocated to safety report %s (%s) as %s.', v_no, coalesce(v_title, 'untitled'), v_label),
      format('/reports/%s', new.report_id), format('alloc:%s', new.id));

  when 'investigations' then
    if new.lead_investigator_id is distinct from (case when tg_op = 'UPDATE' then old.lead_investigator_id end) then
      perform public.notify_enqueue(new.lead_investigator_id, format('You lead investigation %s', new.investigation_no),
        format('You have been made lead investigator of %s.%s', new.investigation_no, case when new.due_date is not null then format(' It is due on %s.', new.due_date) else '' end),
        format('/investigation?open=%s', new.id), format('inv:%s:%s', new.id, new.lead_investigator_id));
    end if;

  when 'qms_findings' then
    if new.auditee_id is distinct from (case when tg_op = 'UPDATE' then old.auditee_id end) then
      perform public.notify_enqueue(new.auditee_id, format('Audit finding %s assigned to you', new.finding_no),
        format('Audit finding %s (level %s) needs your root cause and corrective action plan%s.', new.finding_no, new.level, case when new.cap_due_date is not null then format(' by %s', new.cap_due_date) else '' end),
        format('/quality?open=%s', new.id), format('finding:%s:%s', new.id, new.auditee_id));
    end if;

  when 'risk_assessments' then
    if new.status = 'PENDING_APPROVAL' and (tg_op = 'INSERT' or old.status is distinct from 'PENDING_APPROVAL') then
      perform public.notify_enqueue(new.risk_owner_id, format('Risk assessment %s waits for your approval', new.assessment_no),
        format('Risk assessment %s rev %s (%s) has been sent to you, as risk owner, for approval.', new.assessment_no, new.revision, new.title),
        format('/risk-assessment?open=%s', new.id), format('ra-approve:%s:%s:%s', new.id, new.revision, coalesce(new.updated_at, now())));
    end if;

  when 'risk_mitigations' then
    if new.responsible_id is distinct from (case when tg_op = 'UPDATE' then old.responsible_id end) then
      select a.id, a.assessment_no into v_id, v_no from public.risk_assessment_items i join public.risk_assessments a on a.id = i.assessment_id where i.id = new.item_id;
      perform public.notify_enqueue(new.responsible_id, format('Mitigation action on %s assigned to you', v_no),
        format('You are responsible for a mitigation action on risk assessment %s: %s%s', v_no, new.action, case when new.due_date is not null then format(' (due %s)', new.due_date) else '' end),
        format('/risk-assessment?open=%s', v_id), format('mit:%s:%s', new.id, new.responsible_id));
    end if;

  when 'moc_changes' then
    if new.status = 'PENDING_APPROVAL' and (tg_op = 'INSERT' or old.status is distinct from 'PENDING_APPROVAL') then
      perform public.notify_enqueue(new.approver_id, format('Change %s waits for your approval', new.moc_no),
        format('Management of change %s (%s) has been sent to you for approval.', new.moc_no, new.title),
        format('/moc?open=%s', new.id), format('moc-approve:%s:%s', new.id, coalesce(new.updated_at, now())));
    end if;

  when 'moc_tasks' then
    if new.assignee_id is distinct from (case when tg_op = 'UPDATE' then old.assignee_id end) then
      select moc_no into v_no from public.moc_changes where id = new.moc_id;
      perform public.notify_enqueue(new.assignee_id, format('Task on change %s assigned to you', v_no),
        format('You have a task on management of change %s: %s%s', v_no, new.title, case when new.due_date is not null then format(' (due %s)', new.due_date) else '' end),
        format('/moc?open=%s', new.moc_id), format('moc-task:%s:%s', new.id, new.assignee_id));
    end if;

  when 'hazard_controls' then
    if new.owner_id is distinct from (case when tg_op = 'UPDATE' then old.owner_id end) then
      select hazard_no into v_no from public.hazard_threat_log where id = new.hazard_id;
      perform public.notify_enqueue(new.owner_id, format('You own a control on hazard %s', v_no),
        format('You are the owner of the control "%s" on hazard %s in the risk register. Please rate how effective it is.', new.description, v_no),
        '/hazard-log', format('ctrl:%s:%s', new.id, new.owner_id));
    end if;

  when 'bowtie_barriers' then
    if new.owner_id is distinct from (case when tg_op = 'UPDATE' then old.owner_id end) then
      select bowtie_no into v_no from public.bowties where id = new.bowtie_id;
      perform public.notify_enqueue(new.owner_id, format('You own a barrier on bow tie %s', v_no),
        format('You are the owner of the barrier "%s" on bow tie %s. Please rate how effective it is.', new.description, v_no),
        format('/bowtie?open=%s', new.bowtie_id), format('barrier:%s:%s', new.id, new.owner_id));
    end if;

  when 'capa_actions' then
    if coalesce(new.owner_email, '') <> '' and lower(new.owner_email) is distinct from lower(case when tg_op = 'UPDATE' then old.owner_email end) then
      select id into v_id from public.profiles where lower(email) = lower(new.owner_email) limit 1;
      perform public.notify_enqueue(v_id, 'Corrective action assigned to you',
        format('A corrective action has been assigned to you: %s%s', new.action, case when new.due_date is not null then format(' (due %s)', new.due_date) else '' end),
        '/capa', format('capa:%s:%s', new.id, lower(new.owner_email)));
    end if;
  else
    null;
  end case;
  return new;
exception when others then
  raise warning 'notify_on_assignment skipped: %', sqlerrm;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['report_allocations', 'investigations', 'qms_findings', 'risk_assessments', 'risk_mitigations',
                           'moc_changes', 'moc_tasks', 'hazard_controls', 'bowtie_barriers', 'capa_actions'] loop
    execute format('drop trigger if exists trg_notify_assignment on public.%I', t);
    execute format('create trigger trg_notify_assignment after insert or update on public.%I for each row execute function public.notify_on_assignment()', t);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
commit;
