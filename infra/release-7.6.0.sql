-- AviCore SMS release 7.6.0 database changes (safe to re-run).

-- AviCore SMS v7.6.0: option data mirrored from the operator's previous system (iQSMS).
-- Finding due periods by level (time to close a finding), from iQSMS "Due Periods":
-- Level 1 = 30 days, Level 2 = 45 days, Level 3 = 60 days.
-- Must match DEFAULT_DUE_DAYS in src/domain/qms.js. Existing findings keep their due dates.
create or replace function public.qms_default_due_days(p_level int)
returns int
language sql
immutable
as $$
  select case p_level when 1 then 30 when 2 then 45 when 3 then 60 end;
$$;
