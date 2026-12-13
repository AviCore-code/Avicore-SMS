-- AviCore SMS v7.7 — Link occurrence reports to the Hazard and Threat Log
--
-- Safety rationale (ICAO Annex 19 / Doc 9859): the reactive process (occurrence
-- reporting) and the proactive process (hazard identification) must feed each other.
-- A Gate Keeper or Investigator reviewing a report needs to be able to say "this
-- occurrence is an instance of a hazard we already track" (or open a new one), and the
-- Safety Manager needs to see, per hazard, how many real occurrences have substantiated
-- it — that occurrence count is itself a safety signal used to justify escalating a
-- hazard's priority or review frequency, independent of any single report's own risk
-- score.
--
-- Modelled as a many-to-many join table (hazard_report_link) rather than a single
-- linked_report_id column on hazard_threat_log, because one hazard is very often
-- substantiated by more than one occurrence report over time (e.g. "Bird strike risk
-- near HeliDeck" reported from several different flights) — a 1:1 column would only ever
-- show the most recent link and hide the trend that matters for SRM prioritisation.
--
-- This migration is additive only. Run AFTER v7_6_hazard_threat_log.sql. Review and run
-- in a NON-PRODUCTION Supabase project first, consistent with prior migrations.

begin;

create table if not exists public.hazard_report_link (
  id uuid primary key default gen_random_uuid(),
  hazard_id uuid not null references public.hazard_threat_log(id) on delete cascade,
  report_id uuid not null references public.safety_reports(id) on delete cascade,
  -- Free-text note on why this report was linked to this hazard (e.g. "Confirms existing
  -- hazard HH-6.03 during deck landing ops" or "New occurrence pattern, escalating
  -- review"). Optional but encouraged — an unexplained link is hard to audit later.
  link_note text,
  linked_by uuid references auth.users(id),
  linked_at timestamptz not null default now(),
  unique (hazard_id, report_id)
);

create index if not exists idx_hazard_report_link_hazard on public.hazard_report_link(hazard_id);
create index if not exists idx_hazard_report_link_report on public.hazard_report_link(report_id);

alter table public.hazard_report_link enable row level security;
grant select, insert, delete on public.hazard_report_link to authenticated;

-- Read follows the same visibility rule as the underlying hazard: if you cannot see a
-- confidential hazard, you cannot see it's linked to a report either.
drop policy if exists "hazard report link read" on public.hazard_report_link;
create policy "hazard report link read" on public.hazard_report_link
for select to authenticated using (
  exists (
    select 1 from public.hazard_threat_log h
    where h.id = hazard_id
      and (
        coalesce(h.is_confidential, false) = false
        or h.created_by = auth.uid()
        or public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
      )
  )
);

-- Only the roles that actually review/investigate reports may create or remove a link —
-- this is a safety-significant judgement call (confirming a report is an instance of a
-- known hazard), not something a reporter or viewer should be able to do unsupervised.
drop policy if exists "hazard report link write" on public.hazard_report_link;
create policy "hazard report link write" on public.hazard_report_link
for insert to authenticated with check (
  linked_by = auth.uid()
  and public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
);

drop policy if exists "hazard report link delete" on public.hazard_report_link;
create policy "hazard report link delete" on public.hazard_report_link
for delete to authenticated using (
  public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
);

notify pgrst, 'reload schema';
commit;
