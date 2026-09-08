-- =============================================================================
-- IUOVA SIGN — Point template uploads at the "templates pdf" bucket
-- -----------------------------------------------------------------------------
-- The template upload feature originally targeted a bucket named "template-files"
-- (see migration 0013). The bucket that actually exists in this project is the
-- manually-created "templates pdf" bucket, and the client uses
--   supabase.storage.from('templates pdf')
-- which the Supabase SDK correctly encodes as /storage/v1/object/templates%20pdf/...
--
-- This migration makes the existing Supabase project match the client:
--   1. Ensures the "templates pdf" bucket exists (idempotent).
--   2. Drops any leftover storage policies from the old "template-files" bucket.
--   3. Creates insert/select/delete policies for the "templates pdf" bucket
--      (bucket stays PRIVATE; same pattern as attachments / signed-pdf).
--   4. Adds the template source-file columns if migration 0013 never ran.
--
-- Safe to run on a fresh database AND on the existing project. Does not touch
-- the signed-pdf, attachments or signature buckets.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ensure the "templates pdf" bucket exists (created via dashboard already;
--    this is a no-op if present).
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('templates pdf', 'templates pdf', false)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Remove stale policies from the old "template-files" bucket (if any).
-- -----------------------------------------------------------------------------
drop policy if exists "template_files_insert_anon" on storage.objects;
drop policy if exists "template_files_select_anon" on storage.objects;
drop policy if exists "template_files_delete_anon" on storage.objects;

-- -----------------------------------------------------------------------------
-- 3. Policies for the "templates pdf" bucket (private).
--    The app uploads with the publishable key (no Auth yet), same as the
--    attachments and signed-pdf buckets. Paths are {unique-id}/{filename}, so
--    one template cannot read or delete another's file without knowing its id.
-- -----------------------------------------------------------------------------
drop policy if exists "templates_pdf_insert_anon" on storage.objects;
create policy "templates_pdf_insert_anon" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'templates pdf');

drop policy if exists "templates_pdf_select_anon" on storage.objects;
create policy "templates_pdf_select_anon" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'templates pdf');

drop policy if exists "templates_pdf_delete_anon" on storage.objects;
create policy "templates_pdf_delete_anon" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'templates pdf');

-- -----------------------------------------------------------------------------
-- 4. Template source-file reference columns (no-op if 0013 already ran).
-- -----------------------------------------------------------------------------
alter table templates
  add column if not exists original_file_path   text,
  add column if not exists original_filename    text,
  add column if not exists original_mime_type   text;