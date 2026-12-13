-- AviCore SMS v7.6 — Hazard and Threat Log module
--
-- Schema mirrors UOA's actual production hazard registers exactly (as supplied in
-- "UOA Hazard log 2026 1.xlsx"), rather than inventing a new layout:
--   - "Avi-Hazard log" sheet  -> register = 'AVIATION' (ICAO Doc 9859-aligned hazard
--     taxonomy, Hazard No. format HA-#, Type of operation, Activity Area FLT/ENG/etc.)
--   - "HSE-Hazard log" sheet  -> register = 'HSE' (ISO 17776 / ISO 45001-aligned hazard
--     taxonomy, Hazard No. format HH-<category>.<sequence>, grouped under 34 numbered
--     ISO 17776 hazard categories such as "1 Hydrocarbons", "6 Differences in height")
-- Both source sheets share one column shape: Hazard No. / Hazard Description /
-- (aviation only: Type of operation, Activity Area) / Sources of Harm / Applicable in
-- Operation (Yes/No) / Date Register / Target Date Review / Date Review Completed /
-- Status (Open/Closed) / Remark. That register is a hazard IDENTIFICATION and periodic
-- REVIEW checklist — it does not itself carry a risk score.
--
-- Where a specific identified hazard needs formal Safety Risk Management (SRM) treatment,
-- CAAT SMS Manual / ICAO Annex 19 / Doc 9859 practice (and the organisation's own hazard
-- log template, "hazardlogtemplatev3.docx") calls for a risk assessment: current risk with
-- existing mitigation, further mitigation, revised risk, and an accountable action owner
-- and due date. That is modelled here as an optional 1:1 risk assessment attached to a
-- register entry (hazard_risk_assessment) rather than folded into the register table,
-- because most register rows (as the real data shows) never carry one — they are tracked
-- for applicability and periodic review only.
--
-- This migration is additive only: it creates new objects, it does not modify any
-- existing table. Review and run in a NON-PRODUCTION Supabase project first, consistent
-- with the practice already used for v7_2_security_workflow.sql.

begin;

-- ---------------------------------------------------------------------------
-- 1. Severity x Likelihood -> Tolerability lookup (used by hazard_risk_assessment)
-- ---------------------------------------------------------------------------
-- Encodes the organisation's reference hazard log template matrix exactly. It is NOT a
-- simple product threshold — for example (severity 1, likelihood 5) = REVIEW while
-- (severity 3, likelihood 5) = UNACCEPTABLE, which a single score cutoff cannot express.
--
--   Likelihood \ Severity   5-Catastrophic  4-Hazardous   3-Major       2-Minor       1-Negligible
--   5 Frequent              Unacceptable    Unacceptable  Unacceptable  Review        Review
--   4 Occasional            Unacceptable    Unacceptable  Review        Review        Review
--   3 Remote                Unacceptable    Review        Review        Review        Acceptable
--   2 Improbable            Review          Review        Review        Acceptable    Acceptable
--   1 Extremely improbable  Review          Acceptable    Acceptable    Acceptable    Acceptable
create table if not exists public.hazard_risk_tolerability_matrix (
  likelihood int not null check (likelihood between 1 and 5),
  severity int not null check (severity between 1 and 5),
  tolerability text not null check (tolerability in ('UNACCEPTABLE','REVIEW','ACCEPTABLE')),
  primary key (likelihood, severity)
);

insert into public.hazard_risk_tolerability_matrix (likelihood, severity, tolerability) values
  (5,5,'UNACCEPTABLE'),(5,4,'UNACCEPTABLE'),(5,3,'UNACCEPTABLE'),(5,2,'REVIEW'),(5,1,'REVIEW'),
  (4,5,'UNACCEPTABLE'),(4,4,'UNACCEPTABLE'),(4,3,'REVIEW'),(4,2,'REVIEW'),(4,1,'REVIEW'),
  (3,5,'UNACCEPTABLE'),(3,4,'REVIEW'),(3,3,'REVIEW'),(3,2,'REVIEW'),(3,1,'ACCEPTABLE'),
  (2,5,'REVIEW'),(2,4,'REVIEW'),(2,3,'REVIEW'),(2,2,'ACCEPTABLE'),(2,1,'ACCEPTABLE'),
  (1,5,'REVIEW'),(1,4,'ACCEPTABLE'),(1,3,'ACCEPTABLE'),(1,2,'ACCEPTABLE'),(1,1,'ACCEPTABLE')
on conflict (likelihood, severity) do update set tolerability = excluded.tolerability;

alter table public.hazard_risk_tolerability_matrix enable row level security;
grant select on public.hazard_risk_tolerability_matrix to authenticated;
drop policy if exists "tolerability matrix read" on public.hazard_risk_tolerability_matrix;
create policy "tolerability matrix read" on public.hazard_risk_tolerability_matrix
for select to authenticated using (true);

create or replace function public.hazard_tolerability(p_likelihood int, p_severity int)
returns text
language sql
immutable
as $$
  select tolerability from public.hazard_risk_tolerability_matrix
  where likelihood = p_likelihood and severity = p_severity;
$$;

-- ---------------------------------------------------------------------------
-- 2. ISO 17776 HSE hazard category reference (the 34 numbered groups used to build
--    HH-<category>.<sequence> hazard numbers in the HSE register, e.g. HH-6.03)
-- ---------------------------------------------------------------------------
create table if not exists public.hse_hazard_categories (
  category_no int primary key,
  category_name text not null
);

insert into public.hse_hazard_categories (category_no, category_name) values
  (1,'Hydrocarbons'),(2,'Refined Hydrocarbons'),(3,'Other flammable materials'),(4,'Explosives'),
  (5,'Pressure Hazards'),(6,'Differences in height'),(7,'Objects under induced stress'),
  (8,'Dynamic situation hazards'),(9,'Environmental Hazards'),(10,'Hot surfaces'),(11,'Hot fluids'),
  (12,'Cold surfaces'),(13,'Cold fluids'),(14,'Open flame'),(15,'Electricity'),
  (16,'Electromagnetic radiation'),(17,'Ionising radiation - open source'),
  (18,'Ionising radiation - closed source'),(19,'Asphyxiates'),(20,'Toxic gas'),(21,'Toxic liquid'),
  (22,'Toxic solid'),(23,'Corrosive substances'),(24,'Biological hazards'),(25,'Ergonomic hazards'),
  (26,'Psychological hazards'),(27,'Security-related Hazards'),(28,'Use of Natural Resources'),
  (29,'Medical'),(30,'Noise'),(31,'Entrapment'),(32,'Social Factors'),(33,'Leadership'),(34,'Culture')
on conflict (category_no) do update set category_name = excluded.category_name;

alter table public.hse_hazard_categories enable row level security;
grant select on public.hse_hazard_categories to authenticated;
drop policy if exists "hse categories read" on public.hse_hazard_categories;
create policy "hse categories read" on public.hse_hazard_categories
for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- 3. Hazard and Threat Log register
-- ---------------------------------------------------------------------------
-- Column layout matches the two source registers exactly (see header comment). Aviation-
-- only columns (type_of_operation, activity_area) and HSE-only columns
-- (hse_category_no) are nullable and simply left blank for the other register, the same
-- way the two source worksheets diverge only in those columns.
create table if not exists public.hazard_threat_log (
  id uuid primary key default gen_random_uuid(),

  register text not null check (register in ('AVIATION','HSE')),

  -- "Hazard No." — HA-# for aviation, HH-<category>.<sequence> for HSE. Free text because
  -- the source numbering is organisation-assigned, not database-generated, and existing
  -- numbers (HA-1 .. HA-35, HH-1.01 .. HH-34.xx) must be preserved on import.
  hazard_no text not null,

  -- "Hazard Description"
  hazard_description text not null,

  -- Aviation register only
  type_of_operation text,   -- e.g. "Air Operation, Maintenance Organization"
  activity_area text,       -- e.g. "FLT,ENG"

  -- HSE register only
  hse_category_no int references public.hse_hazard_categories(category_no),

  -- "Sources of Harm"
  sources_of_harm text,

  -- "Applicable in Operation (Yes/No)"
  applicable_in_operation boolean not null default true,

  -- "Date Register" / "Target Date Review" / "Date Review Completed (System)"
  date_register date,
  target_review_date date,
  date_review_completed date,

  -- "Status (Close/Open)"
  status text not null default 'OPEN' check (status in ('OPEN','CLOSED')),

  -- "Remark"
  remark text,

  is_confidential boolean not null default false,

  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint hazard_threat_log_no_unique unique (register, hazard_no)
);

create index if not exists idx_hazard_log_register on public.hazard_threat_log(register);
create index if not exists idx_hazard_log_status on public.hazard_threat_log(status);
create index if not exists idx_hazard_log_target_review on public.hazard_threat_log(target_review_date);
create index if not exists idx_hazard_log_hse_category on public.hazard_threat_log(hse_category_no);
create index if not exists idx_hazard_log_created_by on public.hazard_threat_log(created_by);

-- ---------------------------------------------------------------------------
-- 4. Optional risk assessment attached to a register entry
-- ---------------------------------------------------------------------------
-- Matches the organisation's reference hazard log template: Associated Risk
-- (consequence), Existing Mitigation, Current Level of Risk, Further Mitigation, Revised
-- Level of Risk, Action By and When. One risk assessment per hazard (1:1) — re-assessment
-- updates the same row rather than creating a new one, so the register entry always shows
-- its current live risk position.
create table if not exists public.hazard_risk_assessment (
  hazard_id uuid primary key references public.hazard_threat_log(id) on delete cascade,

  -- "Associated Risk" (consequence)
  consequence_description text not null,

  -- "Existing Mitigation Measures in Place"
  existing_mitigation text,

  -- "Current Level of Risk"
  current_likelihood int not null check (current_likelihood between 1 and 5),
  current_severity int not null check (current_severity between 1 and 5),
  current_risk_score int generated always as (current_likelihood * current_severity) stored,
  current_tolerability text generated always as (
    public.hazard_tolerability(current_likelihood, current_severity)
  ) stored,

  -- "Further Mitigation Measures"
  further_mitigation text,

  -- "Revised Level of Risk" — optional until further mitigation has been assessed
  revised_likelihood int check (revised_likelihood between 1 and 5),
  revised_severity int check (revised_severity between 1 and 5),
  revised_risk_score int generated always as (
    case when revised_likelihood is not null and revised_severity is not null
      then revised_likelihood * revised_severity end
  ) stored,
  revised_tolerability text generated always as (
    case when revised_likelihood is not null and revised_severity is not null
      then public.hazard_tolerability(revised_likelihood, revised_severity) end
  ) stored,

  -- "Action By and When"
  action_by text,
  action_due_date date,

  -- Accountable Manager / Safety Manager risk acceptance, required before a hazard whose
  -- live tolerability is REVIEW or UNACCEPTABLE can be marked CLOSED in the register.
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  acceptance_note text,

  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create index if not exists idx_hazard_risk_current_tolerability on public.hazard_risk_assessment(current_tolerability);
create index if not exists idx_hazard_risk_revised_tolerability on public.hazard_risk_assessment(revised_tolerability);

create or replace function public.touch_hazard_risk_assessment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_touch_hazard_risk_assessment on public.hazard_risk_assessment;
create trigger trg_touch_hazard_risk_assessment
before update on public.hazard_risk_assessment
for each row execute function public.touch_hazard_risk_assessment();

-- ---------------------------------------------------------------------------
-- 5. updated_at / updated_by maintenance on the register
-- ---------------------------------------------------------------------------
create or replace function public.touch_hazard_threat_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_touch_hazard_threat_log on public.hazard_threat_log;
create trigger trg_touch_hazard_threat_log
before update on public.hazard_threat_log
for each row execute function public.touch_hazard_threat_log();

-- ---------------------------------------------------------------------------
-- 6. Closure guard — a hazard that has an attached risk assessment whose live
--    tolerability is REVIEW or UNACCEPTABLE cannot be marked CLOSED without documented
--    risk acceptance. A hazard with no risk assessment attached (the common case in the
--    real register — most entries are tracked for applicability only) can be closed
--    freely, same as the source spreadsheets do today.
--
--    Generated columns on hazard_risk_assessment are only recomputed AFTER its own
--    before-row triggers, but that is a different table from hazard_threat_log, so by the
--    time THIS trigger runs (on hazard_threat_log) any prior write to
--    hazard_risk_assessment in the same statement/transaction has already committed its
--    generated columns. This function still recomputes tolerability directly from
--    likelihood/severity rather than trusting the stored generated column, so it is
--    correct regardless of write ordering within a transaction.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_hazard_log_closure_acceptance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assessment record;
  live_tolerability text;
begin
  if new.status <> 'CLOSED' then return new; end if;

  select * into assessment from public.hazard_risk_assessment where hazard_id = new.id;
  if not found then return new; end if;

  live_tolerability := coalesce(
    case when assessment.revised_likelihood is not null and assessment.revised_severity is not null
      then public.hazard_tolerability(assessment.revised_likelihood, assessment.revised_severity) end,
    public.hazard_tolerability(assessment.current_likelihood, assessment.current_severity)
  );

  if live_tolerability in ('REVIEW','UNACCEPTABLE') and assessment.accepted_by is null then
    raise exception 'This hazard has an attached risk assessment at tolerability "%": documented risk acceptance is required before it can be closed.', live_tolerability;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_hazard_log_closure_acceptance on public.hazard_threat_log;
create trigger trg_hazard_log_closure_acceptance
before update of status on public.hazard_threat_log
for each row execute function public.enforce_hazard_log_closure_acceptance();

-- ---------------------------------------------------------------------------
-- 7. Row Level Security
-- ---------------------------------------------------------------------------
alter table public.hazard_threat_log enable row level security;
grant select, insert, update, delete on public.hazard_threat_log to authenticated;

drop policy if exists "hazard log role aware read" on public.hazard_threat_log;
create policy "hazard log role aware read" on public.hazard_threat_log
for select to authenticated using (
  coalesce(is_confidential, false) = false
  or created_by = auth.uid()
  or public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
);

drop policy if exists "hazard log create" on public.hazard_threat_log;
create policy "hazard log create" on public.hazard_threat_log
for insert to authenticated with check (
  created_by = auth.uid()
  and public.current_sms_role() <> 'viewer'
);

drop policy if exists "hazard log update" on public.hazard_threat_log;
create policy "hazard log update" on public.hazard_threat_log
for update to authenticated using (
  created_by = auth.uid()
  or public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
) with check (
  created_by = auth.uid()
  or public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
);

-- Delete is intentionally restricted to admin/safety_manager only: a hazard register is a
-- regulatory record (ICAO Annex 19 / CAAT SMS Manual). Day-to-day users close hazards via
-- status, they do not erase them. This keeps the requested "delete" capability available
-- from the admin console without letting any authenticated user silently remove entries.
drop policy if exists "hazard log delete" on public.hazard_threat_log;
create policy "hazard log delete" on public.hazard_threat_log
for delete to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
);

alter table public.hazard_risk_assessment enable row level security;
grant select, insert, update, delete on public.hazard_risk_assessment to authenticated;

drop policy if exists "hazard risk assessment read" on public.hazard_risk_assessment;
create policy "hazard risk assessment read" on public.hazard_risk_assessment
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

drop policy if exists "hazard risk assessment write" on public.hazard_risk_assessment;
create policy "hazard risk assessment write" on public.hazard_risk_assessment
for all to authenticated using (
  public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
) with check (
  public.current_sms_role() in ('admin','safety_manager','gate_keeper','investigator')
);

notify pgrst, 'reload schema';
commit;
