-- pgTAP coverage for anonymous public_properties reads and narrow metadata helpers.
-- Run against a local or staging database, never production.

begin;

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;

select plan(7);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
)
values (
  '55555555-5555-5555-5555-555555555555',
  'authenticated',
  'authenticated',
  'public-properties-agent@example.test',
  extensions.crypt('password', extensions.gen_salt('bf')),
  now(),
  '{}'::jsonb,
  '{"full_name":"Public Properties Agent"}'::jsonb
)
on conflict (id) do nothing;

insert into public.profiles (id, full_name, primary_role, active_role)
values ('55555555-5555-5555-5555-555555555555', 'Public Properties Agent', 'agent', 'agent')
on conflict (id) do update
set primary_role = excluded.primary_role,
    active_role = excluded.active_role;

insert into public.user_roles (user_id, role)
values ('55555555-5555-5555-5555-555555555555', 'agent')
on conflict (user_id, role) do nothing;

insert into public.ownership_parties (
  id, user_id, party_type, display_name, created_by
)
values (
  '66666666-6666-6666-6666-666666666666',
  null,
  'individual',
  'Public Properties External Landlord',
  '55555555-5555-5555-5555-555555555555'
);

insert into public.properties (
  id, slug, created_by_user_id, owner_party_id, purpose, property_type,
  title, description, price_minor, currency, state, city, status, published_at
)
values (
  '77777777-7777-7777-7777-777777777777',
  'public-properties-anon-access',
  '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666',
  'rent',
  'apartment',
  'Public properties anonymous access test',
  'A published property used to verify narrow anonymous public_properties access.',
  15000000,
  'NGN',
  'Lagos State',
  'Lagos',
  'published',
  now()
);

reset role;
set local request.jwt.claims = '{}';
set local role anon;

select lives_ok(
  $$ select id, slug, poster_type, authorization_status, rent_period, last_updated_at
     from public.public_properties
     where id = '77777777-7777-7777-7777-777777777777' $$,
  'anonymous discovery can read the published public_properties row'
);

select results_eq(
  $$ select poster_type, authorization_status::text, rent_period
     from public.public_properties
     where id = '77777777-7777-7777-7777-777777777777' $$,
  $$ values ('agent'::text, 'unverified'::text, 'monthly'::text) $$,
  'public_properties derives poster type and authorization status without exposing private tables'
);

select is(
  has_table_privilege('anon', 'public.properties', 'select'),
  false,
  'anonymous role still lacks table-level select on base properties'
);

select is(
  has_column_privilege('anon', 'public.properties', 'created_by_user_id', 'select'),
  false,
  'anonymous role cannot read property creator ids'
);

select throws_ok(
  $$ select created_by_user_id from public.properties limit 1 $$,
  '42501',
  null,
  'anonymous role cannot select private property columns directly'
);

select throws_ok(
  $$ select count(*) from public.profiles $$,
  '42501',
  null,
  'anonymous role cannot read profile rows directly'
);

select is(
  has_function_privilege('anon', 'public.public_property_poster_type(uuid)', 'execute'),
  true,
  'anonymous role can call only the narrow public poster metadata helper'
);

select * from finish();
rollback;
