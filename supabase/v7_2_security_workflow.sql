-- AviCore SMS v7.2 — role-aware RLS and database workflow guard
-- Review and run in a NON-PRODUCTION Supabase project first.

begin;

create or replace function public.current_sms_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select lower(coalesce((select role::text from public.profiles where id = auth.uid()), 'viewer'));
$$;

revoke all on function public.current_sms_role() from public;
grant execute on function public.current_sms_role() to authenticated;

create or replace function public.enforce_sms_report_transition()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is not distinct from old.status then return new; end if;

  if not (
    (old.status = 'GATEKEEPER_REVIEW' and new.status in ('INVESTIGATION','CLOSED')) or
    (old.status = 'INVESTIGATION' and new.status = 'CAPA') or
    (old.status = 'CAPA' and new.status = 'EFFECTIVENESS_CHECK') or
    (old.status = 'EFFECTIVENESS_CHECK' and new.status in ('CAPA','CLOSED'))
  ) then
    raise exception 'Invalid SMS workflow transition: % -> %', old.status, new.status;
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_sms_report_transition on public.safety_reports;
create trigger enforce_sms_report_transition
before update of status on public.safety_reports
for each row execute function public.enforce_sms_report_transition();

drop policy if exists "reports read authenticated" on public.safety_reports;
drop policy if exists "reports insert authenticated" on public.safety_reports;
drop policy if exists "reports update authenticated" on public.safety_reports;

create policy "reports role aware read" on public.safety_reports
for select to authenticated using (
  coalesce(is_confidential, false) = false
  or reporter_id = auth.uid()
  or public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
);

create policy "reports submit own" on public.safety_reports
for insert to authenticated with check (reporter_id = auth.uid() or reporter_id is null);

create policy "reports workflow update" on public.safety_reports
for update to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
  or (public.current_sms_role() = 'gate_keeper' and status = 'GATEKEEPER_REVIEW')
  or (public.current_sms_role() = 'investigator' and status = 'INVESTIGATION')
  or (public.current_sms_role() = 'action_owner' and status in ('CAPA','EFFECTIVENESS_CHECK'))
) with check (
  public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator','action_owner')
);

drop policy if exists "investigations authenticated" on public.investigations;
create policy "investigation role read" on public.investigations
for select to authenticated using (public.current_sms_role() in ('admin','safety_manager','investigator'));
create policy "investigation role write" on public.investigations
for all to authenticated using (public.current_sms_role() in ('admin','safety_manager','investigator'))
with check (public.current_sms_role() in ('admin','safety_manager','investigator'));

drop policy if exists "capa authenticated" on public.capa_actions;
create policy "capa role read" on public.capa_actions
for select to authenticated using (public.current_sms_role() in ('admin','safety_manager','action_owner'));
create policy "capa role write" on public.capa_actions
for all to authenticated using (public.current_sms_role() in ('admin','safety_manager','action_owner'))
with check (public.current_sms_role() in ('admin','safety_manager','action_owner'));

drop policy if exists "audit insert authenticated" on public.audit_logs;
create policy "audit append authenticated" on public.audit_logs
for insert to authenticated with check (user_id = auth.uid() or user_id is null);
create policy "audit management read" on public.audit_logs
for select to authenticated using (public.current_sms_role() in ('admin','safety_manager'));

notify pgrst, 'reload schema';
commit;
