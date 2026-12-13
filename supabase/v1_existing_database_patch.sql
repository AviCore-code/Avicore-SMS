-- AviCore SMS v1.0 patch for existing database

create table if not exists public.investigations (
  id uuid primary key default gen_random_uuid(),
  report_id uuid unique references public.safety_reports(id) on delete cascade,
  immediate_cause text,
  contributing_factors text,
  root_cause text,
  recommendation text,
  investigator_id uuid references public.profiles(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.safety_reports(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  file_url text,
  created_at timestamptz default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  detail jsonb,
  created_at timestamptz default now()
);

create table if not exists public.ai_analysis_logs (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.safety_reports(id) on delete set null,
  user_id uuid references public.profiles(id),
  input_text text not null,
  result jsonb,
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.investigations enable row level security;
alter table public.attachments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.ai_analysis_logs enable row level security;

drop policy if exists "profiles_read_own_or_active" on public.profiles;
create policy "profiles_read_own_or_active"
on public.profiles for select
to authenticated
using (id = auth.uid() or is_active = true);

drop policy if exists "investigations_authenticated_all" on public.investigations;
create policy "investigations_authenticated_all"
on public.investigations for all
to authenticated
using (true)
with check (true);

drop policy if exists "attachments_authenticated_all" on public.attachments;
create policy "attachments_authenticated_all"
on public.attachments for all
to authenticated
using (true)
with check (true);

drop policy if exists "audit_logs_insert_authenticated" on public.audit_logs;
create policy "audit_logs_insert_authenticated"
on public.audit_logs for insert
to authenticated
with check (true);

drop policy if exists "ai_logs_authenticated_all" on public.ai_analysis_logs;
create policy "ai_logs_authenticated_all"
on public.ai_analysis_logs for all
to authenticated
using (true)
with check (true);

insert into storage.buckets (id, name, public)
values ('safety-attachments','safety-attachments',true)
on conflict (id) do nothing;

drop policy if exists "safety_attachment_upload" on storage.objects;
create policy "safety_attachment_upload"
on storage.objects for insert
to authenticated
with check (bucket_id = 'safety-attachments');

drop policy if exists "safety_attachment_read" on storage.objects;
create policy "safety_attachment_read"
on storage.objects for select
to authenticated
using (bucket_id = 'safety-attachments');

-- Set the first administrator
update public.profiles
set role = 'admin'
where lower(full_name) = 'weera';
