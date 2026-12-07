-- TrueStay auth and role onboarding foundation.
-- This file is intentionally NOT applied by this script.

begin;

-- Keep the user's original onboarding role and the currently selected role
-- separate. A user can only select roles already present in user_roles.
alter table public.profiles
  add column if not exists primary_role public.app_role,
  add column if not exists active_role public.app_role;

-- Preserve existing users. Prefer a non-admin role as the primary role;
-- fall back to admin only for admin-only accounts.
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
    active_role = coalesce(p.active_role, cr.role)
from chosen_roles cr
where p.id = cr.user_id
  and (p.primary_role is null or p.active_role is null);

create table if not exists public.role_verifications (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  verification_type public.verification_type not null,
  status public.verification_status not null default 'pending',
  provider text,
  provider_reference text,
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, role, verification_type),
  constraint role_verifications_no_admin
    check (role <> 'admin'::public.app_role)
);

create index if not exists role_verifications_status_idx
  on public.role_verifications (status, created_at desc);

alter table public.role_verifications enable row level security;

 drop policy if exists role_verifications_select_own_or_admin
   on public.role_verifications;
create policy role_verifications_select_own_or_admin
  on public.role_verifications
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin((select auth.uid())));

revoke all on table public.role_verifications from anon, authenticated;
grant select on table public.role_verifications to authenticated;

-- The profile trigger creates the profile only. Users explicitly choose their
-- first role during onboarding instead of being silently made tenants.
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
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

-- Internal helper. It is called only by the SECURITY DEFINER RPCs below.
create or replace function public._create_role_verification_requests(
  _user_id uuid,
  _role public.app_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if _role = 'admin'::public.app_role then
    raise exception 'admin role cannot be requested through onboarding'
      using errcode = '42501';
  end if;

  insert into public.role_verifications (
    user_id, role, verification_type, status, submitted_at
  ) values (
    _user_id, _role, 'identity'::public.verification_type,
    'pending'::public.verification_status, now()
  )
  on conflict (user_id, role, verification_type) do nothing;

  if _role = 'agent'::public.app_role then
    insert into public.role_verifications (
      user_id, role, verification_type, status, submitted_at
    ) values (
      _user_id, _role, 'agent'::public.verification_type,
      'pending'::public.verification_status, now()
    )
    on conflict (user_id, role, verification_type) do nothing;
  end if;
end;
$function$;

revoke all on function public._create_role_verification_requests(uuid, public.app_role)
  from public, anon, authenticated;

-- First role selection. Existing legacy role rows are preserved; this call
-- sets the chosen primary/active role and ensures the user has it.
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
    _uid, 'complete_role_onboarding', 'user_role', _uid::text,
    pg_catalog.jsonb_build_object('role', _role::text)
  );
end;
$function$;

-- Add another non-admin role. The role is active immediately; verification
-- is tracked separately and does not silently imply identity approval.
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
    _uid, 'request_additional_role', 'user_role', _uid::text,
    pg_catalog.jsonb_build_object('role', _role::text)
  );
end;
$function$;

-- Switching is allowed only to a role already granted to this user.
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
begin
  if _uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = _uid and ur.role = _role
  ) then
    raise exception 'you do not have this role' using errcode = '42501';
  end if;

  update public.profiles
  set active_role = _role,
      updated_at = now()
  where id = _uid;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
end;
$function$;

-- Only an existing admin may approve/reject verification records.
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
    _uid, 'review_role_verification', 'role_verification', _user_id::text,
    _before, _after,
    pg_catalog.jsonb_build_object(
      'role', _role::text,
      'verification_type', _verification_type::text
    )
  );
end;
$function$;

-- Keep primary/active role valid when an admin revokes a user's role.
create or replace function public.sync_profile_roles_after_role_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _next_role public.app_role;
begin
  select ur.role into _next_role
  from public.user_roles ur
  where ur.user_id = old.user_id
  order by
    case when ur.role = 'admin'::public.app_role then 1 else 0 end,
    ur.granted_at asc,
    ur.role::text asc
  limit 1;

  update public.profiles p
  set primary_role = case when p.primary_role = old.role then _next_role else p.primary_role end,
      active_role = case when p.active_role = old.role then _next_role else p.active_role end,
      updated_at = now()
  where p.id = old.user_id;

  return old;
end;
$function$;

 drop trigger if exists sync_profile_roles_after_role_delete
   on public.user_roles;
create trigger sync_profile_roles_after_role_delete
  after delete on public.user_roles
  for each row execute function public.sync_profile_roles_after_role_delete();

-- Users may edit ordinary profile fields only. Role columns are writable only
-- through the SECURITY DEFINER functions above.
revoke insert, update on table public.profiles from anon, authenticated;
grant update (full_name, avatar_path) on table public.profiles to authenticated;

-- No direct role writes from clients. Existing SELECT policy remains intact.
revoke insert, update, delete on table public.user_roles from anon, authenticated;

revoke all on function public.complete_role_onboarding(public.app_role)
  from public, anon;
revoke all on function public.request_additional_role(public.app_role)
  from public, anon;
revoke all on function public.switch_active_role(public.app_role)
  from public, anon;
revoke all on function public.admin_review_role_verification(
  uuid, public.app_role, public.verification_type, public.verification_status, text
) from public, anon;

grant execute on function public.complete_role_onboarding(public.app_role)
  to authenticated;
grant execute on function public.request_additional_role(public.app_role)
  to authenticated;
grant execute on function public.switch_active_role(public.app_role)
  to authenticated;
grant execute on function public.admin_review_role_verification(
  uuid, public.app_role, public.verification_type, public.verification_status, text
) to authenticated;

commit;
