-- =============================================================================
-- IUOVA SIGN — Sync & CRUD access for signapp.signapp_envelope_list
-- -----------------------------------------------------------------------------
-- Keeps signapp.signapp_envelope_list automatically in sync with every create,
-- send, view, sign, countersign, void, extend, and delete on
-- signapp.signapp_envelopes & signapp.signapp_envelope_signers, and backfills
-- all existing envelopes.
-- Safe/idempotent to run in Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Enable RLS + grants & policies (CRUD)
-- -----------------------------------------------------------------------------
alter table signapp.signapp_envelope_list enable row level security;

grant usage on schema signapp to anon, authenticated, service_role;
grant select, insert, update, delete
  on signapp.signapp_envelope_list
  to anon, authenticated, service_role;

drop policy if exists "Public can access signapp_envelope_list"
  on signapp.signapp_envelope_list;
create policy "Public can access signapp_envelope_list"
  on signapp.signapp_envelope_list
  for all to anon, authenticated
  using (true)
  with check (true);

-- -----------------------------------------------------------------------------
-- 2. Sync helper: upsert or delete a single envelope row in signapp_envelope_list
-- -----------------------------------------------------------------------------
create or replace function signapp.sync_envelope_list_row(p_envelope_id uuid)
returns void
language plpgsql
security definer
set search_path = signapp, public
as $$
declare
  v_e signapp.signapp_envelopes;
  v_signers jsonb;
begin
  select * into v_e
  from signapp.signapp_envelopes
  where id = p_envelope_id;

  if not found then
    delete from signapp.signapp_envelope_list where id = p_envelope_id;
    return;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'name', s.signer_name,
        'email', s.signer_email,
        'role', s.role,
        'status', s.status,
        'order', s.order_idx,
        'signing_order', s.signing_order,
        'signed_at', s.signed_at,
        'declined_at', s.declined_at
      )
      order by s.order_idx
    ),
    '[]'::jsonb
  )
  into v_signers
  from signapp.signapp_envelope_signers s
  where s.envelope_id = v_e.id;

  insert into signapp.signapp_envelope_list (
    id,
    document_title,
    signers,
    status,
    access_code,
    created_at,
    updated_at
  )
  values (
    v_e.id,
    coalesce(nullif(trim(v_e.title), ''), v_e.template_name, 'Untitled document'),
    v_signers,
    v_e.status,
    v_e.access_code,
    v_e.created_at,
    v_e.updated_at
  )
  on conflict (id) do update set
    document_title = excluded.document_title,
    signers        = excluded.signers,
    status         = excluded.status,
    access_code    = excluded.access_code,
    updated_at     = excluded.updated_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Trigger functions
-- -----------------------------------------------------------------------------
create or replace function signapp.trg_sync_envelope_list_from_envelopes()
returns trigger
language plpgsql
security definer
set search_path = signapp, public
as $$
begin
  if tg_op = 'DELETE' then
    delete from signapp.signapp_envelope_list where id = old.id;
    return old;
  end if;
  perform signapp.sync_envelope_list_row(new.id);
  return new;
end;
$$;

create or replace function signapp.trg_sync_envelope_list_from_signers()
returns trigger
language plpgsql
security definer
set search_path = signapp, public
as $$
begin
  if tg_op = 'DELETE' then
    perform signapp.sync_envelope_list_row(old.envelope_id);
    return old;
  end if;
  perform signapp.sync_envelope_list_row(new.envelope_id);
  return new;
end;
$$;

drop trigger if exists trg_signapp_envelopes_sync_list on signapp.signapp_envelopes;
create trigger trg_signapp_envelopes_sync_list
  after insert or update or delete on signapp.signapp_envelopes
  for each row execute function signapp.trg_sync_envelope_list_from_envelopes();

drop trigger if exists trg_signapp_signers_sync_list on signapp.signapp_envelope_signers;
create trigger trg_signapp_signers_sync_list
  after insert or update or delete on signapp.signapp_envelope_signers
  for each row execute function signapp.trg_sync_envelope_list_from_signers();

-- -----------------------------------------------------------------------------
-- 4. Backfill existing envelopes (including completed ones)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in select id from signapp.signapp_envelopes loop
    perform signapp.sync_envelope_list_row(r.id);
  end loop;
end;
$$;

grant execute on function signapp.sync_envelope_list_row(uuid)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';
