create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  role text not null default 'VIEWER'
    check (role in ('ADMIN','SAFETY_MANAGER','GATE_KEEPER','INVESTIGATOR','ACTION_OWNER','VIEWER')),
  created_at timestamptz not null default now()
);

create table if not exists public.safety_reports (
  id uuid primary key default gen_random_uuid(),
  report_no text unique not null,
  title text not null,
  occurrence_date date not null,
  location text not null,
  aircraft text,
  category text not null,
  description text not null,
  likelihood text,
  severity text,
  risk_level text not null default 'MEDIUM' check (risk_level in ('LOW','MEDIUM','HIGH')),
  status text not null default 'GATEKEEPER_REVIEW'
    check (status in ('GATEKEEPER_REVIEW','INVESTIGATION','CAPA','EFFECTIVENESS_CHECK','CLOSED')),
  reporter_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workflow_history (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.safety_reports(id) on delete cascade,
  action text not null,
  from_status text,
  to_status text,
  performed_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.investigations (
  id uuid primary key default gen_random_uuid(),
  report_id uuid unique not null references public.safety_reports(id) on delete cascade,
  immediate_cause text,
  contributing_factors text,
  root_cause text,
  recommendation text,
  investigator_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.capa_actions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.safety_reports(id) on delete cascade,
  action text not null,
  owner_email text not null,
  due_date date not null,
  status text not null default 'OPEN' check (status in ('OPEN','IN_PROGRESS','COMPLETED','OVERDUE')),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.safety_reports(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  file_url text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  detail jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.email_notifications (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.safety_reports(id) on delete cascade,
  recipient text not null,
  subject text not null,
  status text not null default 'PENDING',
  provider_message_id text,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table if not exists public.ai_analysis_logs (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.safety_reports(id) on delete set null,
  user_id uuid references public.profiles(id),
  input_text text not null,
  result jsonb,
  created_at timestamptz not null default now()
);

create sequence if not exists public.safety_report_seq start 1;

create or replace function public.next_report_number()
returns text
language plpgsql
security definer
as $$
declare
  next_no bigint;
begin
  next_no := nextval('public.safety_report_seq');
  return 'SR-' || to_char(now(), 'YYYY') || '-' || lpad(next_no::text, 4, '0');
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name',''), 'VIEWER')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.safety_reports enable row level security;
alter table public.workflow_history enable row level security;
alter table public.investigations enable row level security;
alter table public.capa_actions enable row level security;
alter table public.attachments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.email_notifications enable row level security;
alter table public.ai_analysis_logs enable row level security;

create policy "profiles read authenticated" on public.profiles for select to authenticated using (true);
create policy "reports read authenticated" on public.safety_reports for select to authenticated using (true);
create policy "reports insert authenticated" on public.safety_reports for insert to authenticated with check (auth.uid() = reporter_id or reporter_id is null);
create policy "reports update authenticated" on public.safety_reports for update to authenticated using (true);
create policy "workflow read authenticated" on public.workflow_history for select to authenticated using (true);
create policy "workflow insert authenticated" on public.workflow_history for insert to authenticated with check (true);
create policy "investigations authenticated" on public.investigations for all to authenticated using (true) with check (true);
create policy "capa authenticated" on public.capa_actions for all to authenticated using (true) with check (true);
create policy "attachments authenticated" on public.attachments for all to authenticated using (true) with check (true);
create policy "audit insert authenticated" on public.audit_logs for insert to authenticated with check (true);
create policy "ai logs authenticated" on public.ai_analysis_logs for all to authenticated using (true) with check (true);

insert into storage.buckets (id, name, public)
values ('safety-attachments','safety-attachments',true)
on conflict (id) do update set public = excluded.public;

create policy "attachment upload authenticated"
on storage.objects for insert to authenticated
with check (bucket_id = 'safety-attachments');

create policy "attachment read public"
on storage.objects for select
using (bucket_id = 'safety-attachments');
