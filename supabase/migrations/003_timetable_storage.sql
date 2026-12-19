-- Smart Attendance Manager — Phase 6 Private Storage Bucket for Timetable Uploads
-- Run this in: Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Creates the private `timetables` bucket (max 10 MB, PDF/PNG/JPG/WEBP only)
-- and adds RLS policies so each user can only upload, read, and delete files
-- inside their own folder: `<user_id>/<timestamp>_<filename>`.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'timetables',
  'timetables',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Users can read only files inside their own folder (`<auth.uid()>/...`).
drop policy if exists "timetables_select_own" on storage.objects;
create policy "timetables_select_own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'timetables'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Users can upload only into their own folder (`<auth.uid()>/...`).
drop policy if exists "timetables_insert_own" on storage.objects;
create policy "timetables_insert_own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'timetables'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Users can delete only files inside their own folder (`<auth.uid()>/...`).
drop policy if exists "timetables_delete_own" on storage.objects;
create policy "timetables_delete_own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'timetables'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
