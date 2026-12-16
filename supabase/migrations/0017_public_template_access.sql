-- Public template access: anyone with the app's Supabase publishable key can
-- read, create, update, and delete templates and their uploaded source files.
grant usage on schema public to anon;
grant select, insert, update, delete on public.sign_app_templates to anon;

drop policy if exists "Public can view sign app templates" on public.sign_app_templates;
create policy "Public can view sign app templates"
on public.sign_app_templates
for select to anon
using (true);

drop policy if exists "Public can insert sign app templates" on public.sign_app_templates;
create policy "Public can insert sign app templates"
on public.sign_app_templates
for insert to anon
with check (true);

drop policy if exists "Public can update sign app templates" on public.sign_app_templates;
create policy "Public can update sign app templates"
on public.sign_app_templates
for update to anon
using (true)
with check (true);

drop policy if exists "Public can delete sign app templates" on public.sign_app_templates;
create policy "Public can delete sign app templates"
on public.sign_app_templates
for delete to anon
using (true);

grant usage on schema storage to anon;
grant select, insert, delete on storage.objects to anon;

drop policy if exists "templates_pdf_insert_anon" on storage.objects;
create policy "templates_pdf_insert_anon" on storage.objects
  for insert to anon
  with check (bucket_id = 'templates pdf');

drop policy if exists "templates_pdf_select_anon" on storage.objects;
create policy "templates_pdf_select_anon" on storage.objects
  for select to anon
  using (bucket_id = 'templates pdf');

drop policy if exists "templates_pdf_delete_anon" on storage.objects;
create policy "templates_pdf_delete_anon" on storage.objects
  for delete to anon
  using (bucket_id = 'templates pdf');
