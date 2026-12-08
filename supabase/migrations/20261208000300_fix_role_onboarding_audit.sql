-- Fix onboarding transaction failure caused by casting a uuid to text when
-- writing public.audit_logs.entity_id (declared uuid).
--
-- PostgreSQL will not implicitly cast text back to uuid on assignment, so the
-- previous `_uid::text` / `_user_id::text` values made the whole onboarding
-- RPC fail and roll back even after the role and profile updates succeeded.
--
-- This migration:
--   1. writes uuid values directly to audit_logs.entity_id;
--   2. makes complete_role_onboarding idempotent when the same role is
--      submitted again (safe retries after a lost response);
--   3. keeps the profile name fallback aligned with common OAuth metadata.

begin;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), ''),
      pg_catalog.split_part(coalesce(new.email, ''), '@', 1),
      ''
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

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

  select p.primary_role into _existing_primary
  from public.profiles p
  where p.id = _uid
  for update;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;

  if _existing_primary is not null then
    -- Retried submissions are successful when they ask for the same role.
    -- A genuinely different role remains a conflict.
    if _existing_primary = _role then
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

  select p.primary_role into _primary
  from public.profiles p
  where p.id = _uid
  for update;

  if not found or _primary is null then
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

create or replace function public.admin_review_role_verification(
  _user_id uuid,
  _role public.app_role,
  _verification_type public.verification_type,
  _status public.verification_status,
  _rejection_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _before jsonb;
  _after jsonb;
begin
  if _uid is null or not public.is_admin(_uid) then
    raise exception 'admin access required' using errcode = '42501';
  end if;
  if _role = 'admin'::public.app_role then
    raise exception 'admin role has no user verification record' using errcode = '22023';
  end if;
  if _status not in (
    'pending'::public.verification_status,
    'verified'::public.verification_status,
    'rejected'::public.verification_status,
    'unverified'::public.verification_status
  ) then
    raise exception 'invalid verification status' using errcode = '22023';
  end if;
  if _status = 'rejected'::public.verification_status
     and nullif(pg_catalog.btrim(coalesce(_rejection_reason, '')), '') is null then
    raise exception 'a rejection reason is required' using errcode = '22023';
  end if;

  select pg_catalog.to_jsonb(rv) into _before
  from public.role_verifications rv
  where rv.user_id = _user_id
    and rv.role = _role
    and rv.verification_type = _verification_type
  for update;

  if _before is null then
    raise exception 'verification request not found' using errcode = 'P0002';
  end if;

  update public.role_verifications
  set status = _status,
      reviewed_by = _uid,
      reviewed_at = now(),
      rejection_reason = case
        when _status = 'rejected'::public.verification_status
          then pg_catalog.btrim(_rejection_reason)
        else null
      end,
      updated_at = now()
  where user_id = _user_id
    and role = _role
    and verification_type = _verification_type
  returning pg_catalog.to_jsonb(role_verifications) into _after;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id,
    before_data, after_data, metadata
  ) values (
    _uid, 'review_role_verification', 'role_verification', _user_id,
    _before, _after,
    pg_catalog.jsonb_build_object(
      'role', _role::text,
      'verification_type', _verification_type::text
    )
  );
end;
$function$;

commit;
