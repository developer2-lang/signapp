-- =============================================================================
-- IUOVA SIGN — Complete envelope tables & RPCs inside `signapp` schema
-- -----------------------------------------------------------------------------
-- Isolated inside the `signapp` schema (does NOT touch `public` CRM/FSS tables).
-- Safe/idempotent to run in Supabase Dashboard -> SQL Editor.
-- =============================================================================

create schema if not exists signapp;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists signapp.signapp_envelopes (
  id uuid primary key default gen_random_uuid(),
  template_id text,
  template_name text,
  subject text,
  title text,
  body text,
  fields jsonb not null default '{}'::jsonb,
  letterhead text,
  signer_id uuid,
  signer_name text,
  signer_email text,
  signing_mode text not null default 'sequential'
    check (signing_mode in ('sequential', 'simultaneous')),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'viewed', 'signed', 'completed', 'declined', 'failed')),
  signing_token text unique,
  access_code text,
  doc_hash text,
  email_sent boolean not null default false,
  completion_email_sent boolean not null default false,
  reminders integer not null default 0,
  countersignature jsonb,
  countersigned_at timestamptz,
  sent_at timestamptz,
  viewed_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists signapp.signapp_envelope_signers (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references signapp.signapp_envelopes(id) on delete cascade,
  person_id text,
  signer_name text not null,
  signer_email text not null,
  role text not null default 'signer'
    check (role in ('signer', 'countersigner')),
  order_idx integer not null default 0,
  signing_order integer not null default 1,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'sent', 'viewed', 'signed', 'declined', 'expired')),
  signing_token text not null unique,
  access_code text not null,
  signature jsonb,
  signed_at timestamptz,
  declined_at timestamptz,
  decline_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists signapp.signapp_envelope_attachments (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references signapp.signapp_envelopes(id) on delete cascade,
  file_name text not null,
  storage_path text not null,
  mime_type text not null,
  file_size bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists signapp.signapp_signatures (
  id uuid primary key default gen_random_uuid(),
  envelope_id uuid not null references signapp.signapp_envelopes(id) on delete cascade,
  signer_id text,
  signature_path text not null,
  signature_type text not null default 'uploaded',
  created_at timestamptz not null default now()
);

create index if not exists idx_signapp_env_signers_env
  on signapp.signapp_envelope_signers(envelope_id);

alter table signapp.signapp_envelopes enable row level security;
alter table signapp.signapp_envelope_signers enable row level security;
alter table signapp.signapp_envelope_attachments enable row level security;
alter table signapp.signapp_signatures enable row level security;

-- -----------------------------------------------------------------------------
-- 2. JSON shape helpers
-- -----------------------------------------------------------------------------
create or replace function signapp.envelope_to_json(e signapp.signapp_envelopes)
returns jsonb
language sql
stable
security definer
set search_path = signapp, public
as $$
  select jsonb_build_object(
    'id', e.id,
    'template_id', e.template_id,
    'subject', e.subject,
    'status', e.status,
    'title', e.title,
    'template_name', e.template_name,
    'recipient_id', null,
    'signer_id', e.signer_id,
    'signer_name', e.signer_name,
    'signer_email', e.signer_email,
    'signing_mode', e.signing_mode,
    'body', e.body,
    'fields', e.fields,
    'letterhead', e.letterhead,
    'signing_token', e.signing_token,
    'access_code', e.access_code,
    'created_at', e.created_at,
    'updated_at', e.updated_at,
    'sent_at', e.sent_at,
    'completed_at', e.completed_at,
    'expires_at', e.expires_at,
    'viewed_at', e.viewed_at,
    'email_sent', e.email_sent,
    'reminders', e.reminders,
    'doc_hash', e.doc_hash,
    'countersignature', e.countersignature,
    'countersigned_at', e.countersigned_at,
    'signers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id,
        'envelope_id', s.envelope_id,
        'person_id', s.person_id,
        'signer_name', s.signer_name,
        'signer_email', s.signer_email,
        'status', s.status,
        'signing_token', s.signing_token,
        'access_code', s.access_code,
        'signature', s.signature,
        'signed_at', s.signed_at,
        'role', s.role,
        'order_idx', s.order_idx,
        'signing_order', s.signing_order,
        'declined_at', s.declined_at,
        'decline_reason', s.decline_reason
      ) order by s.order_idx), '[]'::jsonb)
      from signapp.signapp_envelope_signers s
      where s.envelope_id = e.id
    ),
    'attachments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id,
        'file_name', a.file_name,
        'storage_path', a.storage_path,
        'mime_type', a.mime_type,
        'file_size', a.file_size,
        'created_at', a.created_at
      ) order by a.created_at), '[]'::jsonb)
      from signapp.signapp_envelope_attachments a
      where a.envelope_id = e.id
    )
  );
$$;

create or replace function signapp.signer_view(
  e signapp.signapp_envelopes,
  s signapp.signapp_envelope_signers
)
returns jsonb
language sql
stable
security definer
set search_path = signapp, public
as $$
  select jsonb_build_object(
    'id', e.id,
    'template_id', e.template_id,
    'subject', e.subject,
    'title', e.title,
    'template_name', e.template_name,
    'status', e.status,
    'signer_id', s.id,
    'signer_name', s.signer_name,
    'signer_email', s.signer_email,
    'role', s.role,
    'order_idx', s.order_idx,
    'signing_order', s.signing_order,
    'signing_mode', e.signing_mode,
    'body', e.body,
    'fields', e.fields,
    'letterhead', e.letterhead,
    'created_at', e.created_at,
    'updated_at', e.updated_at,
    'sent_at', e.sent_at,
    'completed_at', e.completed_at,
    'expires_at', e.expires_at,
    'viewed_at', e.viewed_at,
    'email_sent', e.email_sent,
    'reminders', e.reminders,
    'doc_hash', e.doc_hash,
    'signature', s.signature,
    'countersignature', e.countersignature,
    'countersigned_at', e.countersigned_at,
    -- NEVER expose another recipient's signing_token or access_code
    'recipients', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id,
        'person_id', r.person_id,
        'name', r.signer_name,
        'email', r.signer_email,
        'role', r.role,
        'order_idx', r.order_idx,
        'signing_order', r.signing_order,
        'status', r.status,
        'signature', r.signature,
        'signed_at', r.signed_at,
        'declined_at', r.declined_at,
        'decline_reason', r.decline_reason
      ) order by r.order_idx), '[]'::jsonb)
      from signapp.signapp_envelope_signers r
      where r.envelope_id = e.id
    )
  );
$$;

-- -----------------------------------------------------------------------------
-- 3. Admin RPCs
-- -----------------------------------------------------------------------------
create or replace function signapp.create_envelope(
  p_template_id text default null,
  p_subject text default null,
  p_body text default '',
  p_fields jsonb default '{}'::jsonb,
  p_title text default null,
  p_template_name text default null,
  p_expires_at timestamptz default null,
  p_doc_hash text default null,
  p_letterhead text default null,
  p_recipients jsonb default '[]'::jsonb,
  p_signing_mode text default 'sequential'
)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public, extensions
as $$
declare
  v_env signapp.signapp_envelopes;
  v_mode text := case when p_signing_mode = 'simultaneous' then 'simultaneous' else 'sequential' end;
  v_rec jsonb;
  v_idx integer := 0;
  v_signer_id uuid;
  v_token text;
  v_code text;
  v_status text;
  v_first_id uuid;
  v_first_name text;
  v_first_email text;
  v_first_token text;
  v_first_code text;
begin
  if jsonb_typeof(p_recipients) <> 'array' or jsonb_array_length(p_recipients) = 0 then
    raise exception 'recipients_required';
  end if;

  insert into signapp.signapp_envelopes (
    template_id, template_name, subject, title, body, fields, letterhead,
    signing_mode, status, expires_at, doc_hash
  ) values (
    p_template_id, p_template_name, coalesce(p_subject, p_template_name, 'Document'),
    coalesce(p_title, p_template_name, 'Document'), p_body, coalesce(p_fields, '{}'::jsonb),
    p_letterhead, v_mode, 'draft', p_expires_at, p_doc_hash
  ) returning * into v_env;

  for v_rec in select value from jsonb_array_elements(p_recipients)
  loop
    v_token := encode(extensions.gen_random_bytes(24), 'hex');
    v_code := lpad((floor(random() * 900000)::int + 100000)::text, 6, '0');
    v_status := case when v_mode = 'simultaneous' or v_idx = 0 then 'active' else 'pending' end;

    insert into signapp.signapp_envelope_signers (
      envelope_id, person_id, signer_name, signer_email, role,
      order_idx, signing_order, status, signing_token, access_code
    ) values (
      v_env.id,
      nullif(v_rec->>'person_id', ''),
      coalesce(nullif(trim(v_rec->>'name'), ''), 'Signer'),
      trim(v_rec->>'email'),
      case when v_rec->>'role' = 'countersigner' then 'countersigner' else 'signer' end,
      v_idx,
      coalesce((v_rec->>'order')::int, v_idx + 1),
      v_status,
      v_token,
      v_code
    ) returning id into v_signer_id;

    if v_idx = 0 then
      v_first_id := v_signer_id;
      v_first_name := coalesce(nullif(trim(v_rec->>'name'), ''), 'Signer');
      v_first_email := trim(v_rec->>'email');
      v_first_token := v_token;
      v_first_code := v_code;
    end if;
    v_idx := v_idx + 1;
  end loop;

  update signapp.signapp_envelopes
  set signer_id = v_first_id,
      signer_name = v_first_name,
      signer_email = v_first_email,
      signing_token = v_first_token,
      access_code = v_first_code,
      updated_at = now()
  where id = v_env.id
  returning * into v_env;

  return signapp.envelope_to_json(v_env);
end;
$$;

create or replace function signapp.list_envelopes()
returns jsonb
language sql
stable
security definer
set search_path = signapp, public
as $$
  select coalesce(
    jsonb_agg(signapp.envelope_to_json(e) order by e.created_at desc),
    '[]'::jsonb
  )
  from signapp.signapp_envelopes e;
$$;

create or replace function signapp.get_envelope_admin(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = signapp, public
as $$
  select signapp.envelope_to_json(e)
  from signapp.signapp_envelopes e
  where e.id = p_id;
$$;

create or replace function signapp.mark_envelope_sent(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_env signapp.signapp_envelopes;
begin
  update signapp.signapp_envelopes
  set status = case when status = 'draft' then 'sent' else status end,
      email_sent = true,
      sent_at = coalesce(sent_at, now()),
      updated_at = now()
  where id = p_id
  returning * into v_env;

  if not found then raise exception 'not_found'; end if;
  return signapp.envelope_to_json(v_env);
end;
$$;

create or replace function signapp.active_recipient(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = signapp, public
as $$
  select jsonb_build_object(
    'id', s.id,
    'name', s.signer_name,
    'email', s.signer_email,
    'role', s.role,
    'signingOrder', s.signing_order
  )
  from signapp.signapp_envelope_signers s
  where s.envelope_id = p_id
    and s.status in ('active', 'sent', 'viewed')
  order by s.order_idx asc
  limit 1;
$$;

create or replace function signapp.admin_void(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_env signapp.signapp_envelopes;
begin
  update signapp.signapp_envelopes
  set status = 'declined', updated_at = now()
  where id = p_id
  returning * into v_env;
  if not found then raise exception 'not_found'; end if;
  return signapp.envelope_to_json(v_env);
end;
$$;

create or replace function signapp.admin_extend(p_id uuid, p_days integer default 7)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_env signapp.signapp_envelopes;
begin
  update signapp.signapp_envelopes
  set expires_at = greatest(coalesce(expires_at, now()), now()) + make_interval(days => p_days),
      updated_at = now()
  where id = p_id
  returning * into v_env;
  if not found then raise exception 'not_found'; end if;
  return signapp.envelope_to_json(v_env);
end;
$$;

create or replace function signapp.admin_countersign(p_id uuid, p_signature jsonb)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_env signapp.signapp_envelopes;
begin
  update signapp.signapp_envelopes
  set countersignature = p_signature,
      countersigned_at = now(),
      status = 'completed',
      completed_at = now(),
      updated_at = now()
  where id = p_id
  returning * into v_env;
  if not found then raise exception 'not_found'; end if;
  return signapp.envelope_to_json(v_env);
end;
$$;

create or replace function signapp.admin_delete_envelope(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_title text;
begin
  delete from signapp.signapp_envelopes where id = p_id returning title into v_title;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true, 'id', p_id, 'title', v_title, 'deleted_at', now());
end;
$$;

create or replace function signapp.claim_completion_email(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_claimed boolean := false;
begin
  update signapp.signapp_envelopes
  set completion_email_sent = true, updated_at = now()
  where id = p_id and completion_email_sent = false;
  v_claimed := found;
  return v_claimed;
end;
$$;

create or replace function signapp.save_attachment_metadata(
  p_envelope_id uuid,
  p_file_name text,
  p_storage_path text,
  p_mime_type text,
  p_file_size bigint
)
returns uuid
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_id uuid;
begin
  insert into signapp.signapp_envelope_attachments (
    envelope_id, file_name, storage_path, mime_type, file_size
  ) values (
    p_envelope_id, p_file_name, p_storage_path, p_mime_type, p_file_size
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function signapp.save_signature_metadata(
  p_envelope_id uuid,
  p_signature_path text,
  p_signature_type text,
  p_signer_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_id uuid;
begin
  insert into signapp.signapp_signatures (
    envelope_id, signer_id, signature_path, signature_type
  ) values (
    p_envelope_id, p_signer_id, p_signature_path, p_signature_type
  ) returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Signer portal RPCs (token + access code gated)
-- -----------------------------------------------------------------------------
create or replace function signapp.get_envelope_meta(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_s signapp.signapp_envelope_signers;
  v_e signapp.signapp_envelopes;
begin
  select * into v_s from signapp.signapp_envelope_signers where signing_token = p_token;
  if not found then return null; end if;

  select * into v_e from signapp.signapp_envelopes where id = v_s.envelope_id;
  if not found then return null; end if;

  return jsonb_build_object(
    'id', v_e.id,
    'title', v_e.title,
    'signer_name', v_s.signer_name,
    'signer_email', v_s.signer_email,
    'role', v_s.role,
    'status', v_e.status,
    'signing_mode', v_e.signing_mode,
    'expires_at', v_e.expires_at,
    'created_at', v_e.created_at,
    'already_signed', v_s.status = 'signed',
    'is_active', v_s.status in ('active', 'sent', 'viewed')
  );
end;
$$;

create or replace function signapp.unlock_envelope(p_token text, p_access_code text)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_s signapp.signapp_envelope_signers;
  v_e signapp.signapp_envelopes;
begin
  select * into v_s from signapp.signapp_envelope_signers where signing_token = p_token;
  if not found then raise exception 'invalid_token'; end if;

  if v_s.access_code <> trim(p_access_code) then
    raise exception 'invalid_access_code';
  end if;

  select * into v_e from signapp.signapp_envelopes where id = v_s.envelope_id;
  if not found then raise exception 'not_found'; end if;

  if v_e.status = 'declined' then raise exception 'envelope_declined'; end if;

  update signapp.signapp_envelopes
  set viewed_at = coalesce(viewed_at, now()),
      status = case when status = 'sent' then 'viewed' else status end,
      updated_at = now()
  where id = v_e.id
  returning * into v_e;

  return signapp.signer_view(v_e, v_s);
end;
$$;

create or replace function signapp.sign_envelope(
  p_token text,
  p_access_code text,
  p_signature jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_s signapp.signapp_envelope_signers;
  v_e signapp.signapp_envelopes;
  v_next_id uuid;
  v_remaining integer;
begin
  select * into v_s from signapp.signapp_envelope_signers where signing_token = p_token;
  if not found then raise exception 'invalid_token'; end if;

  if v_s.access_code <> trim(p_access_code) then
    raise exception 'invalid_access_code';
  end if;

  select * into v_e from signapp.signapp_envelopes where id = v_s.envelope_id;
  if not found then raise exception 'not_found'; end if;
  if v_e.status = 'declined' then raise exception 'envelope_declined'; end if;
  if v_e.status = 'completed' then raise exception 'already_completed'; end if;
  if v_s.status = 'signed' then raise exception 'already_signed'; end if;
  if v_e.signing_mode = 'sequential' and v_s.status = 'pending' then
    raise exception 'not_your_turn';
  end if;

  update signapp.signapp_envelope_signers
  set status = 'signed',
      signature = p_signature,
      signed_at = now(),
      updated_at = now()
  where id = v_s.id
  returning * into v_s;

  if v_e.signing_mode = 'sequential' then
    select id into v_next_id
    from signapp.signapp_envelope_signers
    where envelope_id = v_e.id and status = 'pending'
    order by order_idx asc
    limit 1;

    if v_next_id is not null then
      update signapp.signapp_envelope_signers
      set status = 'active', updated_at = now()
      where id = v_next_id;
    end if;
  end if;

  select count(*) into v_remaining
  from signapp.signapp_envelope_signers
  where envelope_id = v_e.id and status <> 'signed';

  update signapp.signapp_envelopes
  set status = case when v_remaining = 0 then 'completed' else 'signed' end,
      completed_at = case when v_remaining = 0 then now() else completed_at end,
      countersignature = case when v_s.role = 'countersigner' then p_signature else countersignature end,
      countersigned_at = case when v_s.role = 'countersigner' then now() else countersigned_at end,
      updated_at = now()
  where id = v_e.id
  returning * into v_e;

  return signapp.signer_view(v_e, v_s);
end;
$$;

create or replace function signapp.decline_envelope(
  p_token text,
  p_access_code text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_s signapp.signapp_envelope_signers;
  v_e signapp.signapp_envelopes;
begin
  select * into v_s from signapp.signapp_envelope_signers where signing_token = p_token;
  if not found then raise exception 'invalid_token'; end if;

  if v_s.access_code <> trim(p_access_code) then
    raise exception 'invalid_access_code';
  end if;

  select * into v_e from signapp.signapp_envelopes where id = v_s.envelope_id;
  if not found then raise exception 'not_found'; end if;

  update signapp.signapp_envelope_signers
  set status = 'declined',
      declined_at = now(),
      decline_reason = p_reason,
      updated_at = now()
  where id = v_s.id
  returning * into v_s;

  update signapp.signapp_envelopes
  set status = 'declined', updated_at = now()
  where id = v_e.id
  returning * into v_e;

  return signapp.signer_view(v_e, v_s);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Grants & reload schema cache
-- -----------------------------------------------------------------------------
grant usage on schema signapp to anon, authenticated, service_role;
grant execute on all functions in schema signapp to anon, authenticated, service_role;
grant select, insert, update, delete on
  signapp.signapp_envelopes,
  signapp.signapp_envelope_signers,
  signapp.signapp_envelope_attachments,
  signapp.signapp_signatures
to service_role;

notify pgrst, 'reload schema';
