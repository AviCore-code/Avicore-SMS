-- ===== v7_16_storage_attachments.sql
-- AviCore SMS v7.16: private storage for report attachments.
-- Needs the Supabase Storage service (storage schema created by its migrations).
-- Files live under "<report id>/<file>". A user can read or add a file only when
-- they can see that report (safety_reports row-level security decides).

begin;

insert into storage.buckets (id, name, public, file_size_limit)
values ('safety-attachments', 'safety-attachments', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "report attachments read" on storage.objects;
create policy "report attachments read" on storage.objects for select to authenticated using (
  bucket_id = 'safety-attachments'
  and exists (select 1 from public.safety_reports r where r.id::text = (storage.foldername(name))[1])
);

drop policy if exists "report attachments upload" on storage.objects;
create policy "report attachments upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'safety-attachments'
  and exists (select 1 from public.safety_reports r where r.id::text = (storage.foldername(name))[1])
);

drop policy if exists "report attachments delete" on storage.objects;
create policy "report attachments delete" on storage.objects for delete to authenticated using (
  bucket_id = 'safety-attachments' and public.current_sms_role() in ('admin', 'safety_manager')
);

-- Links are now short-lived signed URLs made when the file is opened.
update public.attachments set file_url = null where file_url is not null;

commit;

-- ===== v7_17_documents.sql
-- AviCore SMS v7.17: Document Distribution.
-- Controlled documents in folders, issued as revisions to an audience
-- (everyone, a role, a department or named people) with read acknowledgement.
-- Files are stored in the private "controlled-documents" storage bucket.
-- Needs v7_16 (storage service) and v7_12 (MOC) to be in place.

begin;

create table if not exists public.document_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  parent_id uuid references public.document_folders(id) on delete restrict,
  requires_acknowledgement boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);

create sequence if not exists public.document_no_seq;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  document_no text not null unique default ('DOC-' || lpad(nextval('public.document_no_seq')::text, 4, '0')),
  title text not null check (length(trim(title)) > 0),
  description text,
  folder_id uuid not null references public.document_folders(id) on delete restrict,
  requires_acknowledgement boolean not null default false,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ARCHIVED')),
  current_revision_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.document_audience (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  kind text not null check (kind in ('ALL', 'ROLE', 'DEPARTMENT', 'USER')),
  value text,
  check ((kind = 'ALL') = (value is null))
);
create unique index if not exists document_audience_unique on public.document_audience (document_id, kind, coalesce(value, ''));

create table if not exists public.document_revisions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  revision_no text not null check (length(trim(revision_no)) > 0),
  file_path text not null unique,
  file_name text not null,
  file_size bigint,
  mime_type text,
  valid_from date not null,
  expires_on date,
  change_summary text,
  moc_change_id uuid references public.moc_changes(id) on delete set null,
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now(),
  unique (document_id, revision_no),
  check (expires_on is null or expires_on >= valid_from),
  check (file_path like document_id::text || '/%')
);

do $$ begin
  alter table public.documents add constraint documents_current_revision_fk foreign key (current_revision_id) references public.document_revisions(id) on delete set null;
exception when duplicate_object then null; end $$;

create table if not exists public.document_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references public.document_revisions(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  acknowledged_at timestamptz not null default now(),
  unique (revision_id, user_id)
);

create index if not exists documents_folder_idx on public.documents (folder_id);
create index if not exists document_revisions_document_idx on public.document_revisions (document_id);
create index if not exists document_revisions_moc_idx on public.document_revisions (moc_change_id);

-- Helpers ---------------------------------------------------------------

create or replace function public.doc_is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select public.current_sms_role() in ('admin', 'safety_manager');
$$;

create or replace function public.doc_can_read(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.doc_is_manager() or exists (
    select 1
    from public.documents d
    join public.document_audience a on a.document_id = d.id
    left join public.profiles p on p.id = auth.uid()
    where d.id = target and d.status = 'ACTIVE' and auth.uid() is not null and (
      a.kind = 'ALL'
      or (a.kind = 'ROLE' and lower(a.value) = lower(coalesce(p.role, 'viewer')))
      or (a.kind = 'DEPARTMENT' and p.department is not null and lower(a.value) = lower(p.department))
      or (a.kind = 'USER' and a.value = auth.uid()::text)
    )
  );
$$;

-- A new revision becomes the current one; the document is touched.
create or replace function public.doc_after_revision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.documents set current_revision_id = new.id, updated_at = now() where id = new.document_id;
  return new;
end $$;

drop trigger if exists trg_doc_after_revision on public.document_revisions;
create trigger trg_doc_after_revision after insert on public.document_revisions
for each row execute function public.doc_after_revision();

-- Only the current revision of a readable document can be acknowledged, by the reader themself.
create or replace function public.doc_ack_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from auth.uid() then
    raise exception 'You can only acknowledge documents for yourself';
  end if;
  if not exists (
    select 1 from public.documents d
    where d.current_revision_id = new.revision_id and public.doc_can_read(d.id)
  ) then
    raise exception 'Only the current revision of a document issued to you can be acknowledged';
  end if;
  new.acknowledged_at := now();
  return new;
end $$;

drop trigger if exists trg_doc_ack_guard on public.document_acknowledgements;
create trigger trg_doc_ack_guard before insert on public.document_acknowledgements
for each row execute function public.doc_ack_guard();

-- Row-level security ----------------------------------------------------

alter table public.document_folders enable row level security;
alter table public.documents enable row level security;
alter table public.document_audience enable row level security;
alter table public.document_revisions enable row level security;
alter table public.document_acknowledgements enable row level security;

drop policy if exists "document folders read" on public.document_folders;
create policy "document folders read" on public.document_folders for select to authenticated using (true);
drop policy if exists "document folders manage" on public.document_folders;
create policy "document folders manage" on public.document_folders for all to authenticated using (public.doc_is_manager()) with check (public.doc_is_manager());

drop policy if exists "documents read" on public.documents;
create policy "documents read" on public.documents for select to authenticated using (public.doc_can_read(id));
drop policy if exists "documents insert" on public.documents;
create policy "documents insert" on public.documents for insert to authenticated with check (public.doc_is_manager());
drop policy if exists "documents update" on public.documents;
create policy "documents update" on public.documents for update to authenticated using (public.doc_is_manager()) with check (public.doc_is_manager());

drop policy if exists "document audience read" on public.document_audience;
create policy "document audience read" on public.document_audience for select to authenticated using (public.doc_can_read(document_id));
drop policy if exists "document audience manage" on public.document_audience;
create policy "document audience manage" on public.document_audience for all to authenticated using (public.doc_is_manager()) with check (public.doc_is_manager());

drop policy if exists "document revisions read" on public.document_revisions;
create policy "document revisions read" on public.document_revisions for select to authenticated using (public.doc_can_read(document_id));
drop policy if exists "document revisions insert" on public.document_revisions;
create policy "document revisions insert" on public.document_revisions for insert to authenticated with check (public.doc_is_manager());

drop policy if exists "document acknowledgements read" on public.document_acknowledgements;
create policy "document acknowledgements read" on public.document_acknowledgements for select to authenticated using (user_id = auth.uid() or public.doc_is_manager());
drop policy if exists "document acknowledgements insert" on public.document_acknowledgements;
create policy "document acknowledgements insert" on public.document_acknowledgements for insert to authenticated with check (user_id = auth.uid());

grant select, insert, update, delete on public.document_folders to authenticated;
grant select, insert, update on public.documents, public.document_audience, public.document_revisions to authenticated;
grant delete on public.document_audience to authenticated;
grant select, insert on public.document_acknowledgements to authenticated;
grant usage on sequence public.document_no_seq to authenticated;
grant execute on function public.doc_is_manager(), public.doc_can_read(uuid) to authenticated;

-- File storage ------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('controlled-documents', 'controlled-documents', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "controlled documents read" on storage.objects;
create policy "controlled documents read" on storage.objects for select to authenticated using (
  bucket_id = 'controlled-documents' and (
    public.doc_is_manager()
    or exists (select 1 from public.document_revisions r where r.file_path = name and public.doc_can_read(r.document_id))
  )
);
drop policy if exists "controlled documents upload" on storage.objects;
create policy "controlled documents upload" on storage.objects for insert to authenticated with check (
  bucket_id = 'controlled-documents' and public.doc_is_manager()
);
drop policy if exists "controlled documents delete" on storage.objects;
create policy "controlled documents delete" on storage.objects for delete to authenticated using (
  bucket_id = 'controlled-documents' and public.doc_is_manager()
);

-- Starting folders (only when there are none yet), following iQSMS.
insert into public.document_folders (name, requires_acknowledgement, sort_order)
select v.name, v.ack, v.ord
from (values
  ('00. Company Licences and Certificates', false, 0),
  ('01. Company Policies', true, 1),
  ('02. Organisation Chart', true, 2),
  ('03. KPI and SPI', false, 3),
  ('04. Internal Controlled Documents', false, 4),
  ('05. Controlled Supplier List and Status', false, 5),
  ('06. Minutes of Meeting', false, 6),
  ('07. Safety and Quality Promotion', false, 7),
  ('08. Laws, Regulations and Other Requirements', true, 8),
  ('09. Training Records', false, 9),
  ('10. QA Training', false, 10)
) as v(name, ack, ord)
where not exists (select 1 from public.document_folders);

notify pgrst, 'reload schema';

commit;

-- ===== v7_18_finding_risk_link.sql
-- AviCore SMS v7.18 - link risk assessments to the audit finding that raised them
--   risk_assessments.source_finding_id -> qms_findings
-- Previously a FINDING-sourced assessment only carried a free-text reference,
-- so the finding could not show its assessments. Idempotent.
begin;

alter table public.risk_assessments add column if not exists source_finding_id uuid references public.qms_findings(id) on delete set null;
create index if not exists idx_ra_source_finding on public.risk_assessments(source_finding_id);

-- Only safety managers may (re)link an assessment to a finding; the risk owner can only approve.
create or replace function public.risk_assessments_finding_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source_finding_id is distinct from old.source_finding_id
     and coalesce(public.current_sms_role(), '') not in ('admin', 'safety_manager') then
    raise exception 'Only a safety manager or admin can link an assessment to an audit finding.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_risk_assessments_finding_guard on public.risk_assessments;
create trigger trg_risk_assessments_finding_guard before update on public.risk_assessments
for each row execute function public.risk_assessments_finding_guard();

notify pgrst, 'reload schema';
commit;

