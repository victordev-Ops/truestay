-- pgTAP tests for profiles, property ownership, private details, and RLS.
-- Run against a local or staging database, never production.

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

select plan(14);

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
    'owner@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Owner"}'::jsonb
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    'agent@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Agent"}'::jsonb
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    'tenant@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Tenant"}'::jsonb
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    'admin@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Admin"}'::jsonb
  )
on conflict (id) do nothing;

insert into public.user_roles (user_id, role)
values
  ('11111111-1111-1111-1111-111111111111', 'landlord'),
  ('22222222-2222-2222-2222-222222222222', 'agent'),
  ('44444444-4444-4444-4444-444444444444', 'admin')
on conflict (user_id, role) do nothing;

insert into public.ownership_parties (
  id, user_id, party_type, display_name, created_by
)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  '11111111-1111-1111-1111-111111111111',
  'individual',
  'Owner',
  '11111111-1111-1111-1111-111111111111'
);

insert into public.properties (
  id,
  slug,
  created_by_user_id,
  owner_party_id,
  purpose,
  property_type,
  title,
  description,
  price_minor,
  currency,
  state,
  city,
  status
)
values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'draft-property',
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'rent',
  'apartment',
  'Draft property',
  'A draft property description long enough for validation.',
  100000,
  'NGN',
  'Lagos',
  'Ikeja',
  'draft'
);

insert into public.property_private_details (
  property_id, exact_address, contact_name, contact_phone
)
values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  '12 Test Street, Ikeja',
  'Owner',
  '+2348000000000'
);

insert into public.properties (
  id,
  slug,
  created_by_user_id,
  owner_party_id,
  purpose,
  property_type,
  title,
  description,
  price_minor,
  currency,
  state,
  city,
  status,
  published_at
)
values (
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'published-property',
  '11111111-1111-1111-1111-111111111111',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'rent',
  'apartment',
  'Published property',
  'A published property description long enough for validation.',
  150000,
  'NGN',
  'Lagos',
  'Lekki',
  'published',
  now()
);

-- Anonymous callers have no direct access to the base properties table.
select ok(
  not has_table_privilege('anon', 'public.properties', 'select'),
  'anonymous role cannot select the base properties table'
);

-- Owner can read their own draft.
reset role;
select tests.authenticate('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*) from public.properties where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  1::bigint,
  'owner can read their own draft property'
);

-- Unrelated tenant cannot read the draft.
reset role;
select tests.authenticate('33333333-3333-3333-3333-333333333333');
set local role authenticated;

select is(
  (select count(*) from public.properties where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  0::bigint,
  'unrelated user cannot read a draft property'
);

-- Anonymous discovery sees only the published property.
reset role;
set local request.jwt.claims = '{}';
set local role anon;

select is(
  (select count(*) from public.public_properties),
  1::bigint,
  'anonymous discovery exposes only published properties'
);

-- Owner can read private details.
reset role;
select tests.authenticate('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*) from public.property_private_details where property_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  1::bigint,
  'owner can read private property details'
);

-- Unrelated tenant cannot read private details.
reset role;
select tests.authenticate('33333333-3333-3333-3333-333333333333');
set local role authenticated;

select is(
  (select count(*) from public.property_private_details where property_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  0::bigint,
  'unrelated user cannot read private property details'
);

-- Owner contact RPC succeeds; unrelated caller receives no row.
reset role;
select tests.authenticate('11111111-1111-1111-1111-111111111111');
set local role authenticated;

select is(
  (select count(*) from public.get_property_contact('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')),
  1::bigint,
  'owner can retrieve private contact details through the RPC'
);

reset role;
select tests.authenticate('33333333-3333-3333-3333-333333333333');
set local role authenticated;

select is(
  (select count(*) from public.get_property_contact('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')),
  0::bigint,
  'unrelated user receives no contact details'
);

-- Agent can create an external ownership party and a listing for it.
reset role;
select tests.authenticate('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$
    insert into public.ownership_parties (
      id, user_id, party_type, display_name, created_by
    )
    values (
      'dddddddd-dddd-dddd-dddd-dddddddddddd',
      null,
      'individual',
      'External Landlord',
      '22222222-2222-2222-2222-222222222222'
    )
  $$,
  'agent can create an ownership party for an unregistered landlord'
);

select lives_ok(
  $$
    insert into public.properties (
      id, slug, created_by_user_id, owner_party_id, purpose, property_type,
      title, description, price_minor, currency, state, city, status
    )
    values (
      'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      'agent-external-owner-property',
      '22222222-2222-2222-2222-222222222222',
      'dddddddd-dddd-dddd-dddd-dddddddddddd',
      'rent',
      'apartment',
      'Agent external owner property',
      'A property submitted by an agent for an external landlord.',
      120000,
      'NGN',
      'Abuja',
      'Wuse',
      'draft'
    )
  $$,
  'agent can submit a listing when the landlord has no account'
);

-- Tenant cannot create a listing.
reset role;
select tests.authenticate('33333333-3333-3333-3333-333333333333');
set local role authenticated;

select throws_ok(
  $$
    insert into public.properties (
      id, slug, created_by_user_id, owner_party_id, purpose, property_type,
      title, description, price_minor, currency, state, city, status
    )
    values (
      'ffffffff-ffff-ffff-ffff-ffffffffffff',
      'tenant-property',
      '33333333-3333-3333-3333-333333333333',
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      'rent',
      'apartment',
      'Tenant property',
      'A tenant should not be able to create this property listing.',
      100000,
      'NGN',
      'Lagos',
      'Yaba',
      'draft'
    )
  $$,
  '42501',
  null,
  'tenant cannot create a property listing'
);

-- Agent cannot self-publish.
reset role;
select tests.authenticate('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select throws_ok(
  $$
    update public.properties
    set status = 'published', published_at = now()
    where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
  $$,
  '22023',
  null,
  'agent cannot self-publish a property without a publication declaration'
);

-- Admin can publish through the audited RPC.
reset role;
select tests.authenticate('44444444-4444-4444-4444-444444444444');
set local role authenticated;

select lives_ok(
  $$
    select public.admin_moderate_property(
      'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      'published',
      null
    )
  $$,
  'admin can publish a property through the moderation RPC'
);

-- Anonymous discovery now sees both published properties.
reset role;
set local request.jwt.claims = '{}';
set local role anon;

select is(
  (select count(*) from public.public_properties),
  2::bigint,
  'anonymous discovery sees the newly published property'
);

select * from finish();

rollback;
