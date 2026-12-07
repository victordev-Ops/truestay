-- Profiles, private contact data, roles, and admin role management.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_private (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  phone_number text,
  contact_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_at timestamptz not null default now(),
  granted_by uuid references public.profiles (id) on delete set null,
  primary key (user_id, role)
);

create index if not exists user_roles_role_idx on public.user_roles (role);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = _user_id
      and ur.role = _role
  );
$$;

create or replace function public.is_admin(_user_id uuid)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  select public.has_role(_user_id, 'admin'::public.app_role);
$$;

revoke all on function public.has_role(uuid, public.app_role) from public;
revoke all on function public.is_admin(uuid) from public;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;
grant execute on function public.is_admin(uuid) to authenticated, service_role;

create or replace function public.handle_new_user()
returns trigger
security definer
set search_path = ''
language plpgsql
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'tenant')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

create or replace function public.admin_set_user_role(
  _user_id uuid,
  _role public.app_role,
  _grant boolean
)
returns void
security definer
set search_path = ''
language plpgsql
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if not _grant and _role = 'admin' and _user_id = auth.uid() then
    raise exception 'cannot revoke your own admin role' using errcode = '22023';
  end if;

  if _grant then
    insert into public.user_roles (user_id, role, granted_by)
    values (_user_id, _role, auth.uid())
    on conflict (user_id, role) do nothing;
  else
    delete from public.user_roles
    where user_id = _user_id
      and role = _role;
  end if;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, metadata
  )
  values (
    auth.uid(),
    case when _grant then 'grant_role' else 'revoke_role' end,
    'user_role',
    _user_id,
    jsonb_build_object('role', _role)
  );
end;
$$;

revoke all on function public.admin_set_user_role(uuid, public.app_role, boolean) from public;
grant execute on function public.admin_set_user_role(uuid, public.app_role, boolean)
  to authenticated, service_role;

alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
alter table public.user_roles enable row level security;

create policy "profiles_select_own_or_admin"
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()));

create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (id = auth.uid());

create policy "profiles_update_own_or_admin"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid() or public.is_admin(auth.uid()))
  with check (id = auth.uid() or public.is_admin(auth.uid()));

create policy "profile_private_select_own_or_admin"
  on public.profile_private
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

create policy "profile_private_insert_own"
  on public.profile_private
  for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "profile_private_update_own_or_admin"
  on public.profile_private
  for update
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()))
  with check (user_id = auth.uid() or public.is_admin(auth.uid()));

create policy "user_roles_select_own_or_admin"
  on public.user_roles
  for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

create policy "audit_logs_admin_select"
  on public.audit_logs
  for select
  to authenticated
  using (public.is_admin(auth.uid()));

create or replace view public.public_profiles
with (security_invoker = false)
as
select
  p.id,
  p.full_name,
  p.avatar_path
from public.profiles p
where exists (
  select 1
  from public.user_roles ur
  where ur.user_id = p.id
    and ur.role in ('agent', 'landlord', 'artisan')
);

revoke all on public.profiles from anon, authenticated;
revoke all on public.profile_private from anon, authenticated;
revoke all on public.user_roles from anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.profile_private to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.audit_logs to authenticated;
grant select on public.public_profiles to anon, authenticated;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

create trigger profile_private_set_updated_at
  before update on public.profile_private
  for each row
  execute function public.set_updated_at();
