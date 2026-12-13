create table if not exists public.module_records (
  id uuid primary key default gen_random_uuid(),
  module_type text not null check (module_type in ('quality','moc','training','knowledge','published')),
  record_no text unique default ('MOD-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  title text not null,
  description text,
  owner_name text,
  due_date date,
  status text not null default 'OPEN' check (status in ('OPEN','IN_REVIEW','APPROVED','COMPLETED')),
  data jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_module_records_type_status on public.module_records(module_type,status);
create index if not exists idx_module_records_created_by on public.module_records(created_by);
alter table public.module_records enable row level security;
grant select,insert,update on public.module_records to authenticated;
drop policy if exists "module records authenticated read" on public.module_records;
create policy "module records authenticated read" on public.module_records for select to authenticated using ((select auth.uid()) is not null);
drop policy if exists "module records create own" on public.module_records;
create policy "module records create own" on public.module_records for insert to authenticated with check ((select auth.uid())=created_by);
drop policy if exists "module records update own or admin" on public.module_records;
create policy "module records update own or admin" on public.module_records for update to authenticated using ((select auth.uid())=created_by or (select auth.jwt()->'app_metadata'->>'role') in ('admin','safety_manager')) with check ((select auth.uid())=created_by or (select auth.jwt()->'app_metadata'->>'role') in ('admin','safety_manager'));

