-- Align the app's template editor and file uploads with sign_app_templates.
alter table public.sign_app_templates
  add column if not exists body text not null default '',
  add column if not exists letterhead text,
  add column if not exists editor_layout jsonb;

alter table public.sign_app_templates
  alter column file_name drop not null,
  alter column file_path drop not null;

alter table public.sign_app_templates enable row level security;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.sign_app_templates to authenticated;

insert into storage.buckets (id, name, public)
values ('templates pdf', 'templates pdf', false)
on conflict (id) do update set public = false;

drop policy if exists "template_files_insert_anon" on storage.objects;
drop policy if exists "template_files_select_anon" on storage.objects;
drop policy if exists "template_files_delete_anon" on storage.objects;
drop policy if exists "templates_pdf_insert_anon" on storage.objects;
drop policy if exists "templates_pdf_select_anon" on storage.objects;
drop policy if exists "templates_pdf_delete_anon" on storage.objects;

drop policy if exists "templates_pdf_insert_authenticated" on storage.objects;
create policy "templates_pdf_insert_authenticated" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'templates pdf');

drop policy if exists "templates_pdf_select_authenticated" on storage.objects;
create policy "templates_pdf_select_authenticated" on storage.objects
  for select to authenticated
  using (bucket_id = 'templates pdf');

drop policy if exists "templates_pdf_delete_authenticated" on storage.objects;
create policy "templates_pdf_delete_authenticated" on storage.objects
  for delete to authenticated
  using (bucket_id = 'templates pdf');

notify pgrst, 'reload schema';
