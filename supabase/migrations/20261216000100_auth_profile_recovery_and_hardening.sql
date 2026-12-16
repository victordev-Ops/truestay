-- Authentication/account lifecycle repair migration.
--
-- 1. Adds a restricted RPC that safely creates the caller's own profile row
--    when it is missing. It never accepts or assigns a role.
-- 2. Keeps complete_role_onboarding idempotent while repairing missing
--    user_roles/role_verifications records on a retried same-role request.
-- 3. Hardens SECURITY DEFINER trigger helpers that were created after the
--    function-privilege hardening migration.
--
-- Production Supabase dashboard settings (email confirmation, redirect URLs,
-- leaked-password protection) are documented in README.md and must be set in
-- the dashboard; they cannot be changed by this migration.

begin;

create or replace function public.ensure_own_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _full_name text;
begin
  if _uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  select coalesce(
    nullif(pg_catalog.btrim(au.raw_user_meta_data ->> 'full_name'), ''),
    nullif(pg_catalog.btrim(au.raw_user_meta_data ->> 'name'), ''),
    nullif(pg_catalog.split_part(coalesce(au.email, ''), '@', 1), ''),
    ''
  )
  into _full_name
  from auth.users au
  where au.id = _uid;

  if not found then
    raise exception 'user not found' using errcode = 'P0002';
  end if;

  insert into public.profiles (id, full_name)
  values (_uid, coalesce(_full_name, ''))
  on conflict (id) do nothing;
end;
$function$;

revoke all on function public.ensure_own_profile() from public, anon, authenticated;
grant execute on function public.ensure_own_profile() to authenticated, service_role;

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

-- Trigger-only SECURITY DEFINER helpers should not be callable as public RPCs.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sync_profile_roles_after_role_delete()
  from public, anon, authenticated;
revoke all on function public._create_role_verification_requests(uuid, public.app_role)
  from public, anon, authenticated;

-- Keep the role_verifications timestamp consistent with other profile tables.
drop trigger if exists role_verifications_set_updated_at on public.role_verifications;
create trigger role_verifications_set_updated_at
  before update on public.role_verifications
  for each row
  execute function public.set_updated_at();

commit;
