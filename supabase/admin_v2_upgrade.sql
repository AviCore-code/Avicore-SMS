-- AviCore SMS Enterprise Admin v2 upgrade for the existing database
create table if not exists public.notification_center (
 id uuid primary key default gen_random_uuid(), recipient_id uuid references public.profiles(id), title text not null, message text not null,
 notification_type text default 'info', entity_type text, entity_id uuid, is_read boolean default false, created_at timestamptz default now()
);
create table if not exists public.app_settings (
 id integer primary key default 1, settings jsonb not null default '{}'::jsonb, updated_at timestamptz default now()
);
alter table public.notification_center enable row level security;
alter table public.app_settings enable row level security;
create or replace function public.current_app_role() returns text language sql stable security definer set search_path=public as $$ select lower(coalesce((select role::text from public.profiles where id=auth.uid()),'viewer')); $$;
drop policy if exists "notification own read" on public.notification_center;
create policy "notification own read" on public.notification_center for select to authenticated using (recipient_id=auth.uid() or public.current_app_role() in ('admin','safety_manager'));
drop policy if exists "notification manager write" on public.notification_center;
create policy "notification manager write" on public.notification_center for all to authenticated using (public.current_app_role() in ('admin','safety_manager')) with check (public.current_app_role() in ('admin','safety_manager'));
drop policy if exists "settings read authenticated" on public.app_settings;
create policy "settings read authenticated" on public.app_settings for select to authenticated using (true);
drop policy if exists "settings admin write" on public.app_settings;
create policy "settings admin write" on public.app_settings for all to authenticated using (public.current_app_role()='admin') with check (public.current_app_role()='admin');
insert into public.app_settings(id,settings) values(1,'{"company_name":"SUNDANCE THAILAND","email_notifications":true,"attachment_limit_mb":20}'::jsonb) on conflict(id) do nothing;
