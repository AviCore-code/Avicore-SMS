-- AviCore SMS v4.2 Schema Fix
-- Run this entire file in Supabase SQL Editor.

begin;

-- 1) Ensure expected columns exist
alter table public.safety_reports
  add column if not exists aircraft text,
  add column if not exists location text,
  add column if not exists description text,
  add column if not exists immediate_action text,
  add column if not exists reporter_name text,
  add column if not exists reporter_email text,
  add column if not exists attachment_url text,
  add column if not exists report_type text,
  add column if not exists department text,
  add column if not exists title text,
  add column if not exists event_date date,
  add column if not exists event_time time,
  add column if not exists likelihood text,
  add column if not exists severity text,
  add column if not exists risk_score integer,
  add column if not exists status text default 'Submitted',
  add column if not exists submitted_at timestamptz default now();

-- 2) Unique report number
create unique index if not exists safety_reports_report_no_uidx
on public.safety_reports(report_no)
where report_no is not null;

-- 3) Robust next report number function
create or replace function public.next_report_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  next_no bigint;
begin
  perform pg_advisory_xact_lock(hashtext('public.next_report_number'));

  select coalesce(
    max(
      case
        when report_no ~ '^HS-[0-9]+$'
        then substring(report_no from '[0-9]+$')::bigint
        else null
      end
    ),
    0
  ) + 1
  into next_no
  from public.safety_reports;

  return 'HS-' || lpad(next_no::text, 5, '0');
end;
$$;

grant execute on function public.next_report_number() to authenticated;
grant execute on function public.next_report_number() to anon;

-- 4) Refresh PostgREST schema cache
notify pgrst, 'reload schema';

commit;
