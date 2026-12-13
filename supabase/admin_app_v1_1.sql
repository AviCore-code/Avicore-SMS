-- AviCore SMS Admin App v1.1
-- Uses existing profiles.role enum values.

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique,
  is_active boolean default true,
  created_at timestamptz default now()
);

create table if not exists public.bases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id),
  name text not null,
  code text,
  is_active boolean default true,
  created_at timestamptz default now()
);

create table if not exists public.aircraft_master (
  id uuid primary key default gen_random_uuid(),
  registration text unique not null,
  aircraft_type text,
  base_id uuid references public.bases(id),
  is_active boolean default true,
  created_at timestamptz default now()
);

create table if not exists public.notification_center (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid references public.profiles(id),
  title text not null,
  message text not null,
  notification_type text default 'info',
  entity_type text,
  entity_id uuid,
  is_read boolean default false,
  created_at timestamptz default now()
);

create table if not exists public.master_data (
  id uuid primary key default gen_random_uuid(),
  data_type text not null,
  code text not null,
  label text not null,
  sort_order integer default 0,
  is_active boolean default true,
  unique(data_type, code)
);

alter table public.organizations enable row level security;
alter table public.bases enable row level security;
alter table public.aircraft_master enable row level security;
alter table public.notification_center enable row level security;
alter table public.master_data enable row level security;

create or replace function public.current_app_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select coalesce((select role::text from public.profiles where id = auth.uid()), 'viewer');
$$;

drop policy if exists "org_admin_all" on public.organizations;
create policy "org_admin_all" on public.organizations
for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "org_authenticated_read" on public.organizations;
create policy "org_authenticated_read" on public.organizations
for select to authenticated using (true);

drop policy if exists "bases_admin_all" on public.bases;
create policy "bases_admin_all" on public.bases
for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "bases_authenticated_read" on public.bases;
create policy "bases_authenticated_read" on public.bases
for select to authenticated using (true);

drop policy if exists "aircraft_admin_all" on public.aircraft_master;
create policy "aircraft_admin_all" on public.aircraft_master
for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "aircraft_authenticated_read" on public.aircraft_master;
create policy "aircraft_authenticated_read" on public.aircraft_master
for select to authenticated using (true);

drop policy if exists "notification_own_read" on public.notification_center;
create policy "notification_own_read" on public.notification_center
for select to authenticated
using (recipient_id = auth.uid() or public.current_app_role() in ('admin','safety_manager'));

drop policy if exists "notification_manager_write" on public.notification_center;
create policy "notification_manager_write" on public.notification_center
for all to authenticated
using (public.current_app_role() in ('admin','safety_manager'))
with check (public.current_app_role() in ('admin','safety_manager'));

drop policy if exists "master_admin_all" on public.master_data;
create policy "master_admin_all" on public.master_data
for all to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

drop policy if exists "master_authenticated_read" on public.master_data;
create policy "master_authenticated_read" on public.master_data
for select to authenticated using (true);

insert into public.master_data (data_type,code,label,sort_order) values
('severity','minor','Minor',1),
('severity','moderate','Moderate',2),
('severity','major','Major',3),
('severity','critical','Critical',4),
('severity','catastrophic','Catastrophic',5),
('likelihood','rare','Rare',1),
('likelihood','unlikely','Unlikely',2),
('likelihood','possible','Possible',3),
('likelihood','likely','Likely',4),
('likelihood','almost_certain','Almost Certain',5)
on conflict (data_type,code) do nothing;
