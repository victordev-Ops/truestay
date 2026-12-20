-- pgTAP tests for username, role switching hardening, and account deletion
-- data processing. Run against a local or staging database, never production.

begin;

create extension if not exists pgtap with schema extensions;

create schema if not exists tests;

create or replace function tests.authenticate(_user_id uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', _user_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', _user_id, 'role', 'authenticated')::text,
    true
  );
end;
$$;

select plan(20);

insert into auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data
)
values
  (
    '11111111-1111-1111-1111-111111111111',
    'authenticated',
    'authenticated',
    'settings-owner@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Settings Owner"}'::jsonb
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    'authenticated',
    'authenticated',
    'settings-tenant@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Settings Tenant"}'::jsonb
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    'authenticated',
    'authenticated',
    'settings-admin@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Settings Admin"}'::jsonb
  )
on conflict (id) do nothing;

insert into public.profiles (id, full_name, primary_role, active_role)
values
  (
    '11111111-1111-1111-1111-111111111111',
    'Settings Owner',
    'landlord',
    'landlord'
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    'Settings Tenant',
    'tenant',
    'tenant'
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    'Settings Admin',
    'admin',
    'admin'
  )
on conflict (id) do update
set full_name = excluded.full_name,
    primary_role = excluded.primary_role,
    active_role = excluded.active_role;

insert into public.user_roles (user_id, role)
values
  ('11111111-1111-1111-1111-111111111111', 'landlord'),
  ('22222222-2222-2222-2222-222222222222', 'tenant'),
  ('44444444-4444-4444-4444-444444444444', 'admin')
on conflict (user_id, role) do nothing;

insert into public.ownership_parties (
  id, user_id, party_type, display_name, created_by
)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '11111111-1111-1111-1111-111111111111',
  'individual',
  'Settings Owner',
  '11111111-1111-1111-1111-111111111111'
);

insert into public.ownership_party_contacts (party_id, contact_name, email, phone)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'Settings Owner',
  'owner@example.test',
  '+2348000000000'
);

insert into public.properties (
  id, slug, created_by_user_id, owner_party_id, purpose, property_type,
  title, description, price_minor, currency, state, city, status
)
values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'settings-retained-property',
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'rent',
  'apartment',
  'Retained legal property',
  'A retained legal property record owned by the deleting account.',
  100000,
  'NGN',
  'Lagos',
  'Ikeja',
  'draft'
);

-- Username can be updated by its owner.
reset role;
select tests.authenticate('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ update public.profiles set username = 'ada_tenant' where id = '22222222-2222-2222-2222-222222222222' $$,
  'owner can set a valid username'
);

select is(
  (select username from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  'ada_tenant',
  'username is stored in the profile'
);

select throws_ok(
  $$ update public.profiles set username = 'Bad Name' where id = '22222222-2222-2222-2222-222222222222' $$,
  '23514',
  null,
  'invalid username format is rejected by the database'
);

select throws_ok(
  $$ update public.profiles set primary_role = 'agent' where id = '22222222-2222-2222-2222-222222222222' $$,
  '42501',
  null,
  'clients cannot directly update role columns'
);

select lives_ok(
  $$ update public.profiles set username = 'another_user' where id = '11111111-1111-1111-1111-111111111111' $$,
  'a user cannot update another profile row through RLS'
);

select is(
  (select username from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  null::text,
  'another profile row is unchanged by the blocked update'
);

-- Duplicate usernames are rejected.
reset role;
select tests.authenticate('11111111-1111-1111-1111-111111111111');
set local role authenticated;
select throws_ok(
  $$ update public.profiles set username = 'ada_tenant' where id = '11111111-1111-1111-1111-111111111111' $$,
  '23505',
  null,
  'duplicate username is rejected'
);

-- Role switching: granted roles work and admin is protected.
select lives_ok(
  $$ select public.request_additional_role('agent') $$,
  'a non-admin user can request an additional self-service role'
);

select lives_ok(
  $$ select public.switch_active_role('agent') $$,
  'a granted self-service role can be activated'
);

select is(
  (select active_role from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
  'agent'::public.app_role,
  'active_role is updated when switching'
);

select is(
  public.has_active_role(
    '11111111-1111-1111-1111-111111111111',
    'agent'::public.app_role
  )
  and not public.has_active_role(
    '11111111-1111-1111-1111-111111111111',
    'landlord'::public.app_role
  ),
  true,
  'role-gated backend permissions follow the active role'
);

select throws_ok(
  $$ select public.switch_active_role('admin') $$,
  '42501',
  null,
  'admin role cannot be self-activated'
);

reset role;
select tests.authenticate('44444444-4444-4444-4444-444444444444');
set local role authenticated;
select throws_ok(
  $$ select public.switch_active_role('tenant') $$,
  '42501',
  null,
  'admin accounts cannot use self-service role switching'
);

-- delete_account_data is restricted to service_role.
reset role;
select tests.authenticate('22222222-2222-2222-2222-222222222222');
set local role authenticated;
select throws_ok(
  $$ select public.delete_account_data('22222222-2222-2222-2222-222222222222') $$,
  '42501',
  null,
  'authenticated users cannot execute delete_account_data'
);

-- Service-role deletion tombstones the profile, anonymises personal data,
-- revokes representative/session data and preserves property records.
reset role;
set local role service_role;
select lives_ok(
  $$ select public.delete_account_data('11111111-1111-1111-1111-111111111111') $$,
  'service role can process account deletion data'
);

reset role;
select is(
  (
    select count(*)
    from public.profiles
    where id = '11111111-1111-1111-1111-111111111111'
      and deleted_at is not null
      and full_name = 'Deleted user'
      and username is null
      and primary_role is null
      and active_role is null
  ),
  1::bigint,
  'profile is retained as an anonymised tombstone'
);

select is(
  (
    select count(*)
    from public.properties
    where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
      and created_by_user_id = '11111111-1111-1111-1111-111111111111'
  ),
  1::bigint,
  'legal property record is preserved'
);

select is(
  (
    select count(*)
    from public.ownership_parties
    where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
      and user_id is null
  ),
  1::bigint,
  'ownership party record is preserved and detached from the account'
);

select is(
  (
    select count(*)
    from public.ownership_party_contacts
    where party_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  ),
  0::bigint,
  'owned ownership-party contact data is removed'
);

select is(
  (
    select count(*)
    from public.user_roles
    where user_id = '11111111-1111-1111-1111-111111111111'
  ),
  0::bigint,
  'deleted account loses all role grants'
);

select * from finish();

rollback;
