-- =============================================================================
-- IUOVA SIGN — Template file uploads
-- -----------------------------------------------------------------------------
-- Adds the ability to upload an existing document template file (.docx, .doc,
-- .pdf, .html, .htm) from the Templates page. The original file bytes are stored
-- in a private Supabase Storage bucket and the template record stores a
-- reference to that file plus the original filename. Merge fields are detected
-- automatically from the extracted template body.
--
-- This keeps the existing templates table structure intact and simply adds two
-- nullable columns to reference the uploaded source file.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Storage bucket for uploaded template files (private)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('templates pdf', 'templates pdf', false)
on conflict (id) do nothing;

-- The app uses the publishable key without Supabase Auth yet (same pattern as
-- the attachments and signed-pdf buckets). Paths are template id-scoped UUIDs so
-- one template can never read another's source file without knowing its id.
-- NOTE: bucket id contains a space ("templates pdf"). The Supabase SDK encodes
-- it automatically — do not URL-encode it manually in the client.
drop policy if exists "template_files_insert_anon" on storage.objects;
create policy "template_files_insert_anon" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'templates pdf');

drop policy if exists "template_files_select_anon" on storage.objects;
create policy "template_files_select_anon" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'templates pdf');

drop policy if exists "template_files_delete_anon" on storage.objects;
create policy "template_files_delete_anon" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'templates pdf');

-- -----------------------------------------------------------------------------
-- 2. Add source-file reference columns to the existing templates table
--    (nullable, so existing manually-created templates are unaffected)
-- -----------------------------------------------------------------------------
alter table templates
  add column if not exists original_file_path   text,
  add column if not exists original_filename    text,
  add column if not exists original_mime_type   text;
