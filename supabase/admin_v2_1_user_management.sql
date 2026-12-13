-- AviCore SMS Admin v2.1 - User Management permissions

-- Ensure the existing profiles table contains the fields used by User Management.
alter table public.profiles
  add column if not exists department text,
  add column if not exists is_active boolean not null default true;

-- Admin can read and maintain all profiles.
alter table public.profiles enable row level security;

drop policy if exists "profiles admin read all" on public.profiles;
create policy "profiles admin read all"
on public.profiles for select
to authenticated
using (
  id = auth.uid()
  or public.current_app_role() = 'admin'
);

drop policy if exists "profiles admin update all" on public.profiles;
create policy "profiles admin update all"
on public.profiles for update
to authenticated
using (public.current_app_role() = 'admin')
with check (public.current_app_role() = 'admin');

-- Passwords are never stored in public tables.
-- Password creation/change is performed securely by the admin-user-management Edge Function.
