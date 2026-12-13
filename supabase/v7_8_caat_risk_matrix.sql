-- AviCore SMS v7.8 — Align hazard tolerability matrix with CAAT's 5x5 risk matrix
--
-- CAAT-GM-SMO-SMSCO (Guidance Material on SMS in Civil Aviation for Complex
-- Organisations, Rev.00, 14-March-2024), Table 3 "Example of a safety risk matrix",
-- and CAAT-GM-SMO-SMSNC (Non-Complex equivalent) define the risk tolerability model as
-- 4 tolerability bands: INTOLERABLE / UNACCEPTABLE / TOLERABLE / ACCEPTABLE, derived from
-- a 5x5 Probability (1-5) x Severity (A-E, mapped here to 5-1) matrix. This replaces the
-- Hazard and Threat Log's original 3-band matrix (UNACCEPTABLE/REVIEW/ACCEPTABLE), which
-- was built from the organisation's own reference hazard log template
-- ("hazardlogtemplatev3.docx") before the CAAT guidance documents were supplied. UOA has
-- asked to align with CAAT's matrix directly.
--
--   Likelihood \ Severity   5-Catastrophic(A) 4-Hazardous(B)  3-Major(C)    2-Minor(D)    1-Negligible(E)
--   5 Frequently            Intolerable       Intolerable     Intolerable   Tolerable     Tolerable
--   4 Occasional            Unacceptable      Unacceptable    Tolerable     Tolerable     Tolerable
--   3 Remote                Unacceptable      Tolerable       Tolerable     Tolerable     Acceptable
--   2 Improbable            Tolerable         Tolerable       Tolerable     Acceptable    Acceptable
--   1 Extremely Improbable  Tolerable         Acceptable      Acceptable    Acceptable    Acceptable
--
-- This migration is additive/corrective only: it replaces the lookup table contents and
-- the check constraints that reference tolerability values, and updates the closure guard
-- trigger message. It does not drop or rename any table/column. Existing
-- hazard_risk_assessment rows are NOT retroactively recomputed by this migration for
-- current_tolerability/revised_tolerability because those are Postgres GENERATED columns
-- — Postgres recomputes them automatically once the underlying hazard_tolerability()
-- function and lookup table change and the row is next read; no explicit UPDATE is needed
-- for SELECT, but a no-op UPDATE is included at the end to force generated columns to
-- persist the new values in storage immediately (avoids relying on read-time recompute
-- semantics some Postgres/PostgREST caching layers do not perform).
--
-- Review and run in a NON-PRODUCTION Supabase project first, consistent with prior
-- migrations in this repo.

begin;

-- ---------------------------------------------------------------------------
-- 1. Replace the tolerability check constraint on the lookup table to allow the new
--    4-band vocabulary, then replace its contents with CAAT's matrix.
--
--    The old constraint only allows ('UNACCEPTABLE','REVIEW','ACCEPTABLE'), so it must be
--    DROPPED before the new rows are written (the new rows use 'INTOLERABLE'/'TOLERABLE',
--    which the old constraint rejects), and the new constraint can only be ADDED after the
--    table's contents have been fully replaced with the new vocabulary (adding a check
--    constraint validates every existing row immediately).
-- ---------------------------------------------------------------------------
alter table public.hazard_risk_tolerability_matrix
  drop constraint if exists hazard_risk_tolerability_matrix_tolerability_check;

-- severity column here keeps the existing 1-5 integer domain (5=Catastrophic/A ..
-- 1=Negligible/E) so no column type change is required — only the tolerability values per
-- cell change, matching CAAT Table 3 exactly.
insert into public.hazard_risk_tolerability_matrix (likelihood, severity, tolerability) values
  (5,5,'INTOLERABLE'), (5,4,'INTOLERABLE'), (5,3,'INTOLERABLE'), (5,2,'TOLERABLE'),   (5,1,'TOLERABLE'),
  (4,5,'UNACCEPTABLE'),(4,4,'UNACCEPTABLE'),(4,3,'TOLERABLE'),   (4,2,'TOLERABLE'),   (4,1,'TOLERABLE'),
  (3,5,'UNACCEPTABLE'),(3,4,'TOLERABLE'),   (3,3,'TOLERABLE'),   (3,2,'TOLERABLE'),   (3,1,'ACCEPTABLE'),
  (2,5,'TOLERABLE'),   (2,4,'TOLERABLE'),   (2,3,'TOLERABLE'),   (2,2,'ACCEPTABLE'),  (2,1,'ACCEPTABLE'),
  (1,5,'TOLERABLE'),   (1,4,'ACCEPTABLE'),  (1,3,'ACCEPTABLE'),  (1,2,'ACCEPTABLE'),  (1,1,'ACCEPTABLE')
on conflict (likelihood, severity) do update set tolerability = excluded.tolerability;

-- Now that every row uses the new vocabulary, re-add the constraint to guard future writes.
alter table public.hazard_risk_tolerability_matrix
  add constraint hazard_risk_tolerability_matrix_tolerability_check
  check (tolerability in ('INTOLERABLE','UNACCEPTABLE','TOLERABLE','ACCEPTABLE'));

-- ---------------------------------------------------------------------------
-- 2. Closure guard: a hazard whose live tolerability is TOLERABLE, UNACCEPTABLE or
--    INTOLERABLE now requires documented risk acceptance before it can be closed (only
--    ACCEPTABLE closes freely). This widens the prior gate, which only blocked on
--    REVIEW/UNACCEPTABLE — TOLERABLE under CAAT's model still carries residual risk that
--    requires a decision to accept it, it is not a free pass.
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

  if live_tolerability in ('INTOLERABLE','UNACCEPTABLE','TOLERABLE') and assessment.accepted_by is null then
    raise exception 'This hazard has an attached risk assessment at tolerability "%": documented risk acceptance is required before it can be closed.', live_tolerability;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Force generated columns (current_tolerability / revised_tolerability) on every
--    existing hazard_risk_assessment row to recompute against the new matrix immediately,
--    rather than waiting for the next write to that row.
-- ---------------------------------------------------------------------------
update public.hazard_risk_assessment set updated_at = updated_at;

notify pgrst, 'reload schema';
commit;
