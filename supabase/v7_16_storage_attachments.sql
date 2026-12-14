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
