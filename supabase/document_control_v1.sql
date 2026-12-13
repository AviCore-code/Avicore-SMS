-- AviCore SMS — controlled documents, revisions and acknowledgement tracking
-- Apply in a non-production Supabase project first, then verify with an account
-- from each department. Files are kept in a private Storage bucket.

begin;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  document_code text not null,
  title text not null,
  department text not null,
  category text not null check (category in ('Manual','Policy','Procedure','Form','Notice')),
  description text,
  status text not null default 'PUBLISHED' check (status in ('DRAFT','PUBLISHED','ARCHIVED')),
  current_revision_id uuid,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_code, department)
);

create table if not exists public.document_revisions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  revision_no text not null,
  effective_date date not null,
  file_name text not null,
  file_path text,
  mime_type text,
  change_summary text,
  requires_acknowledgement boolean not null default true,
  uploaded_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (document_id, revision_no)
);

do $$ begin
  alter table public.documents add constraint documents_current_revision_fk
    foreign key (current_revision_id) references public.document_revisions(id);
exception when duplicate_object then null;
end $$;

create table if not exists public.document_acknowledgements (
  revision_id uuid not null references public.document_revisions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz,
  acknowledged_at timestamptz,
  primary key (revision_id, user_id)
);

create index if not exists documents_department_status_idx on public.documents(department, status);
create index if not exists document_revisions_document_idx on public.document_revisions(document_id, published_at desc);
create index if not exists document_ack_user_idx on public.document_acknowledgements(user_id, acknowledged_at);

alter table public.documents enable row level security;
alter table public.document_revisions enable row level security;
alter table public.document_acknowledgements enable row level security;

grant select, insert, update on public.documents to authenticated;
grant select, insert, update on public.document_revisions to authenticated;
grant select, insert, update on public.document_acknowledgements to authenticated;

drop policy if exists "documents department read" on public.documents;
create policy "documents department read" on public.documents for select to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
  or department = 'All Departments'
  or department = (select p.department from public.profiles p where p.id = (select auth.uid()))
);
drop policy if exists "documents controller insert" on public.documents;
create policy "documents controller insert" on public.documents for insert to authenticated with check (
  public.current_sms_role() in ('admin','safety_manager') and created_by = (select auth.uid())
);
drop policy if exists "documents controller update" on public.documents;
create policy "documents controller update" on public.documents for update to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
) with check (public.current_sms_role() in ('admin','safety_manager'));

drop policy if exists "revisions department read" on public.document_revisions;
create policy "revisions department read" on public.document_revisions for select to authenticated using (
  exists (select 1 from public.documents d where d.id = document_id)
);
drop policy if exists "revisions controller insert" on public.document_revisions;
create policy "revisions controller insert" on public.document_revisions for insert to authenticated with check (
  public.current_sms_role() in ('admin','safety_manager') and uploaded_by = (select auth.uid())
);
drop policy if exists "revisions controller update" on public.document_revisions;
create policy "revisions controller update" on public.document_revisions for update to authenticated using (
  public.current_sms_role() in ('admin','safety_manager')
) with check (public.current_sms_role() in ('admin','safety_manager'));

drop policy if exists "acknowledgements own or controller read" on public.document_acknowledgements;
create policy "acknowledgements own or controller read" on public.document_acknowledgements for select to authenticated using (
  user_id = (select auth.uid()) or public.current_sms_role() in ('admin','safety_manager')
);
drop policy if exists "acknowledgements own insert" on public.document_acknowledgements;
create policy "acknowledgements own insert" on public.document_acknowledgements for insert to authenticated with check (
  user_id = (select auth.uid())
);
drop policy if exists "acknowledgements own update" on public.document_acknowledgements;
create policy "acknowledgements own update" on public.document_acknowledgements for update to authenticated using (
  user_id = (select auth.uid())
) with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('controlled-documents', 'controlled-documents', false, 52428800,
  array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false;

drop policy if exists "controlled documents read" on storage.objects;
create policy "controlled documents read" on storage.objects for select to authenticated using (
  bucket_id = 'controlled-documents'
  and exists (
    select 1 from public.document_revisions r
    join public.documents d on d.id = r.document_id
    where r.file_path = name
  )
);
drop policy if exists "controlled documents upload" on storage.objects;
create policy "controlled documents upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'controlled-documents' and public.current_sms_role() in ('admin','safety_manager')
);

notify pgrst, 'reload schema';
commit;
