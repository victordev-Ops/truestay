-- Account settings, username support, role switching hardening, and
-- server-verified account deletion data processing.
--
-- This migration is prepared for review only. Apply it to a local/staging
-- project first and review the notes in the final implementation report before
-- applying it to production.
--
-- Account deletion design:
--   * Historical property, ownership, authorization and audit records keep
--     referencing the account's profile id so legal/financial history is not
--     orphaned or destroyed.
--   * To allow the Supabase Auth user to be deleted server-side while keeping
--     that profile row as an anonymised tombstone, profiles.id no longer
--     cascades from auth.users. New profiles are still created by the
--     on_auth_user_created trigger and ensure_own_profile().
--   * Direct personal data (profile fields, private contact info, roles,
--     verification records, owned ownership-party contacts, avatar storage)
--     is removed/cleared by delete_account_data() and the delete-account Edge
--     Function. Legal/financial records are retained with the tombstone id.
--
-- Unresolved business policy: the exact retention/anonymisation schedule for
-- legal/financial records still requires owner approval. This migration only
-- implements the conservative mechanics above.

begin;

-- 1. Username support --------------------------------------------------------

alter table public.profiles
  add column if not exists username text;

alter table public.profiles
  add column if not exists deleted_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_username_format;

alter table public.profiles
  add constraint profiles_username_format
  check (
    username is null
    or username ~ '^[a-z][a-z0-9_]{2,19}$'
  );

create unique index if not exists profiles_username_unique_idx
  on public.profiles (username)
  where username is not null and deleted_at is null;

-- 2. Preserve existing account roles ---------------------------------------

-- Repair accounts whose role rows exist but whose primary/active role columns
-- were not populated by the earlier onboarding migration. Existing non-null
-- choices are preserved.
with chosen_roles as (
  select distinct on (ur.user_id)
    ur.user_id,
    ur.role
  from public.user_roles ur
  order by
    ur.user_id,
    case when ur.role = 'admin'::public.app_role then 1 else 0 end,
    ur.granted_at asc,
    ur.role::text asc
)
update public.profiles p
set primary_role = coalesce(p.primary_role, cr.role),
    active_role = coalesce(p.active_role, p.primary_role, cr.role)
from chosen_roles cr
where p.id = cr.user_id
  and p.deleted_at is null
  and (p.primary_role is null or p.active_role is null);

-- Ensure an account's primary role is represented in user_roles so switching
-- checks and RLS policies based on has_role() remain consistent.
insert into public.user_roles (user_id, role, granted_by)
select p.id, p.primary_role, p.id
from public.profiles p
where p.primary_role is not null
  and p.deleted_at is null
  and not exists (
    select 1
    from public.user_roles ur
    where ur.user_id = p.id
      and ur.role = p.primary_role
  )
on conflict (user_id, role) do nothing;

-- If an active role no longer exists in user_roles, fall back to primary_role.
update public.profiles p
set active_role = p.primary_role
where p.deleted_at is null
  and p.active_role is not null
  and p.primary_role is not null
  and not exists (
    select 1
    from public.user_roles ur
    where ur.user_id = p.id
      and ur.role = p.active_role
  )
  and exists (
    select 1
    from public.user_roles ur
    where ur.user_id = p.id
      and ur.role = p.primary_role
  );

-- 3. Allow the self-service username column only -----------------------------

revoke insert, update on table public.profiles from anon, authenticated;
grant update (full_name, username, avatar_path) on table public.profiles
  to authenticated;

-- Tombstoned profiles must not be editable by clients.
drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles
  for update
  to authenticated
  using (
    deleted_at is null
    and (id = auth.uid() or public.is_admin(auth.uid()))
  )
  with check (
    deleted_at is null
    and (id = auth.uid() or public.is_admin(auth.uid()))
  );

-- Public profile discovery remains intentionally revoked by
-- 20261207200138_public_property_views_security_invoker.sql. Do not re-expose
-- it here; tombstoned profiles are excluded there if access is revisited.

-- 4. Active-role enforcement for role-gated capabilities -------------------

-- A user may hold several roles, but role-gated actions such as creating a
-- listing or an ownership party follow the active role selected in Account →
-- Switch Role. Legacy profiles that have not yet been backfilled fall back to
-- their granted roles. Admin remains grant-based and cannot be self-selected.
create or replace function public.has_active_role(
  _user_id uuid,
  _role public.app_role
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  _active public.app_role;
begin
  if _user_id is null or _role is null then
    return false;
  end if;
  if _role = 'admin'::public.app_role then
    return public.is_admin(_user_id);
  end if;

  select coalesce(p.active_role, p.primary_role)
  into _active
  from public.profiles p
  where p.id = _user_id
    and p.deleted_at is null;

  if _active is not null then
    return _active = _role;
  end if;

  return public.has_role(_user_id, _role);
end;
$function$;

revoke all on function public.has_active_role(uuid, public.app_role)
  from public, anon;
grant execute on function public.has_active_role(uuid, public.app_role)
  to authenticated, service_role;

drop policy if exists "ownership_parties_insert_agent_or_landlord"
  on public.ownership_parties;
create policy "ownership_parties_insert_agent_or_landlord"
  on public.ownership_parties
  for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and (
      public.has_active_role(auth.uid(), 'agent'::public.app_role)
      or public.has_active_role(auth.uid(), 'landlord'::public.app_role)
      or public.is_admin(auth.uid())
    )
  );

drop policy if exists "properties_insert_agent_or_landlord"
  on public.properties;
create policy "properties_insert_agent_or_landlord"
  on public.properties
  for insert
  to authenticated
  with check (
    created_by_user_id = auth.uid()
    and (
      public.has_active_role(auth.uid(), 'agent'::public.app_role)
      or public.has_active_role(auth.uid(), 'landlord'::public.app_role)
      or public.is_admin(auth.uid())
    )
  );

-- 5. Role switching and onboarding hardening --------------------------------

create or replace function public.complete_role_onboarding(
  _role public.app_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _existing_primary public.app_role;
  _deleted_at timestamptz;
begin
  if _uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if _role is null or _role = 'admin'::public.app_role then
    raise exception 'choose a valid non-admin role' using errcode = '22023';
  end if;
  if public.is_admin(_uid) then
    raise exception 'admin accounts cannot use user onboarding' using errcode = '42501';
  end if;

  select p.primary_role, p.deleted_at into _existing_primary, _deleted_at
  from public.profiles p
  where p.id = _uid
  for update;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  if _deleted_at is not null then
    raise exception 'account is deleted' using errcode = '42501';
  end if;

  if _existing_primary is not null then
    -- Retried submissions are successful only for the same role.
    -- Repair related records idempotently without re-auditing the retry.
    if _existing_primary = _role then
      insert into public.user_roles (user_id, role, granted_by)
      values (_uid, _role, _uid)
      on conflict (user_id, role) do nothing;

      perform public._create_role_verification_requests(_uid, _role);

      update public.profiles
      set active_role = coalesce(active_role, _role),
          updated_at = case when active_role is null then now() else updated_at end
      where id = _uid;

      return;
    end if;

    raise exception 'primary role has already been selected' using errcode = '23505';
  end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (_uid, _role, _uid)
  on conflict (user_id, role) do nothing;

  update public.profiles
  set primary_role = _role,
      active_role = _role,
      updated_at = now()
  where id = _uid;

  perform public._create_role_verification_requests(_uid, _role);

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    _uid, 'complete_role_onboarding', 'user_role', _uid,
    pg_catalog.jsonb_build_object('role', _role::text)
  );
end;
$function$;

revoke all on function public.complete_role_onboarding(public.app_role)
  from public, anon;
grant execute on function public.complete_role_onboarding(public.app_role)
  to authenticated;

create or replace function public.request_additional_role(
  _role public.app_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _primary public.app_role;
  _deleted_at timestamptz;
begin
  if _uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if _role is null or _role = 'admin'::public.app_role then
    raise exception 'admin role cannot be requested' using errcode = '42501';
  end if;
  if public.is_admin(_uid) then
    raise exception 'admin accounts cannot request roles through this endpoint' using errcode = '42501';
  end if;

  select p.primary_role, p.deleted_at into _primary, _deleted_at
  from public.profiles p
  where p.id = _uid
  for update;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  if _deleted_at is not null then
    raise exception 'account is deleted' using errcode = '42501';
  end if;
  if _primary is null then
    raise exception 'complete primary-role onboarding first' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.user_roles ur
    where ur.user_id = _uid and ur.role = _role
  ) then
    raise exception 'user already has this role' using errcode = '23505';
  end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (_uid, _role, _uid);

  perform public._create_role_verification_requests(_uid, _role);

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    _uid, 'request_additional_role', 'user_role', _uid,
    pg_catalog.jsonb_build_object('role', _role::text)
  );
end;
$function$;

revoke all on function public.request_additional_role(public.app_role)
  from public, anon;
grant execute on function public.request_additional_role(public.app_role)
  to authenticated;

-- Switching is allowed only to a non-admin role already granted to a
-- non-admin, non-deleted account. Admin stays protected from self-selection.
create or replace function public.switch_active_role(
  _role public.app_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _previous public.app_role;
  _deleted_at timestamptz;
begin
  if _uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if _role is null or _role = 'admin'::public.app_role then
    raise exception 'admin role cannot be activated here' using errcode = '42501';
  end if;
  if public.is_admin(_uid) then
    raise exception 'admin accounts cannot switch roles here' using errcode = '42501';
  end if;

  select p.active_role, p.deleted_at into _previous, _deleted_at
  from public.profiles p
  where p.id = _uid
  for update;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  if _deleted_at is not null then
    raise exception 'account is deleted' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_roles ur
    where ur.user_id = _uid
      and ur.role = _role
      and ur.role <> 'admin'::public.app_role
  ) then
    raise exception 'you do not have this role' using errcode = '42501';
  end if;

  if _previous is distinct from _role then
    update public.profiles
    set active_role = _role,
        updated_at = now()
    where id = _uid;

    insert into public.audit_logs (
      actor_user_id, action, entity_type, entity_id, metadata
    ) values (
      _uid, 'switch_active_role', 'user_role', _uid,
      pg_catalog.jsonb_build_object(
        'role', _role::text,
        'previous_role', _previous::text
      )
    );
  end if;
end;
$function$;

revoke all on function public.switch_active_role(public.app_role)
  from public, anon;
grant execute on function public.switch_active_role(public.app_role)
  to authenticated;

-- 6. Account deletion tombstone + data processing ---------------------------

-- Allow the profile row to outlive the auth.users row as an anonymised
-- tombstone referenced by retained legal/property records.
alter table public.profiles drop constraint if exists profiles_id_fkey;

create or replace function public.delete_account_data(_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _profile public.profiles%rowtype;
  _retained_properties integer := 0;
  _retained_parties integer := 0;
  _retained_authorizations integer := 0;
  _revoked_representative_links integer := 0;
  _removed_owner_contacts integer := 0;
begin
  if _user_id is null then
    raise exception 'user id is required' using errcode = '22004';
  end if;

  select * into _profile
  from public.profiles p
  where p.id = _user_id
  for update;

  if not found then
    -- No profile row exists to process; the Edge Function can still close the
    -- Auth user record.
    return pg_catalog.jsonb_build_object(
      'status', 'profile_missing',
      'user_id', _user_id
    );
  end if;

  -- Idempotent retry support when the Edge Function failed after this RPC
  -- completed but before the Auth user was deleted.
  if _profile.deleted_at is not null then
    return pg_catalog.jsonb_build_object(
      'status', 'already_deleted',
      'user_id', _user_id
    );
  end if;

  select count(*) into _retained_properties
  from public.properties p
  where p.created_by_user_id = _user_id
     or exists (
       select 1
       from public.ownership_parties op
       where op.id = p.owner_party_id
         and op.user_id = _user_id
     );

  select count(*) into _retained_authorizations
  from public.property_authorizations pa
  where pa.submitted_by = _user_id
     or pa.representative_user_id = _user_id;

  select count(*) into _retained_parties
  from public.ownership_parties op
  where op.user_id = _user_id
     or op.created_by = _user_id;

  -- Remove direct contact details for ownership parties owned by this account
  -- while retaining the party/property legal record.
  delete from public.ownership_party_contacts opc
  using public.ownership_parties op
  where opc.party_id = op.id
    and op.user_id = _user_id;
  get diagnostics _removed_owner_contacts = row_count;

  -- Detach the account from ownership parties without deleting property
  -- ownership links.
  update public.ownership_parties op
  set user_id = null,
      updated_at = now()
  where op.user_id = _user_id;

  -- Revoke representative access links instead of destroying authorization
  -- history.
  update public.property_representatives pr
  set status = 'revoked'::public.representative_status,
      revoked_at = coalesce(pr.revoked_at, now()),
      updated_at = now()
  where pr.user_id = _user_id
    and pr.status <> 'revoked'::public.representative_status;
  get diagnostics _revoked_representative_links = row_count;

  delete from public.profile_private pp
  where pp.user_id = _user_id;

  delete from public.role_verifications rv
  where rv.user_id = _user_id;

  delete from public.user_roles ur
  where ur.user_id = _user_id;

  update public.profiles p
  set full_name = 'Deleted user',
      username = null,
      avatar_path = null,
      primary_role = null,
      active_role = null,
      deleted_at = now(),
      updated_at = now()
  where p.id = _user_id;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, metadata
  ) values (
    _user_id,
    'delete_account_data',
    'profile',
    _user_id,
    pg_catalog.jsonb_build_object(
      'retained_properties', _retained_properties,
      'retained_parties', _retained_parties,
      'retained_authorizations', _retained_authorizations,
      'revoked_representative_links', _revoked_representative_links,
      'removed_owner_contacts', _removed_owner_contacts
    )
  );

  return pg_catalog.jsonb_build_object(
    'status', 'deleted',
    'user_id', _user_id,
    'retained_properties', _retained_properties,
    'retained_parties', _retained_parties,
    'retained_authorizations', _retained_authorizations,
    'revoked_representative_links', _revoked_representative_links,
    'removed_owner_contacts', _removed_owner_contacts
  );
end;
$function$;

-- Only the service-role Edge Function may tombstone/delete account data.
revoke all on function public.delete_account_data(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid)
  to service_role;

commit;
