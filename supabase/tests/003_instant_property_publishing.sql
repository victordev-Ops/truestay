-- pgTAP coverage for instant publishing and account-less external owners.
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
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
)
values
  (
    '22222222-2222-2222-2222-222222222222',
    'authenticated',
    'authenticated',
    'instant-agent@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Instant Agent"}'::jsonb
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    'authenticated',
    'authenticated',
    'instant-tenant@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Instant Tenant"}'::jsonb
  )
on conflict (id) do nothing;

insert into public.profiles (id, full_name, primary_role, active_role)
values
  (
    '22222222-2222-2222-2222-222222222222',
    'Instant Agent',
    'agent',
    'agent'
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    'Instant Tenant',
    'tenant',
    'tenant'
  )
on conflict (id) do update
set primary_role = excluded.primary_role,
    active_role = excluded.active_role;

insert into public.user_roles (user_id, role)
values
  ('22222222-2222-2222-2222-222222222222', 'agent'),
  ('33333333-3333-3333-3333-333333333333', 'tenant')
on conflict (user_id, role) do nothing;

insert into public.ownership_parties (
  id, user_id, party_type, display_name, created_by
)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  null,
  'individual',
  'External Landlord',
  '22222222-2222-2222-2222-222222222222'
);

insert into public.properties (
  id, slug, created_by_user_id, owner_party_id, purpose, property_type,
  title, description, price_minor, currency, state, city, status
)
values
  (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    'instant-agent-draft',
    '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'rent',
    'apartment',
    'Instant rental listing',
    'A listing that is ready to publish without an approval delay.',
    10000000,
    'NGN',
    'Lagos State',
    'Lagos',
    'draft'
  ),
  (
    'cccccccc-cccc-cccc-cccc-cccccccccccc',
    'tenant-cannot-publish',
    '22222222-2222-2222-2222-222222222222',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    'rent',
    'apartment',
    'Protected draft listing',
    'An unrelated tenant must not be able to publish this property.',
    10000000,
    'NGN',
    'Lagos State',
    'Lagos',
    'draft'
  );

select tests.authenticate('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select ok(
  public.has_public_contact_details('Call 08012345678'),
  'public contact validation recognizes Nigerian phone numbers'
);

select ok(
  not public.has_public_contact_details('Lekki Phase 1'),
  'public contact validation allows ordinary locations'
);

select throws_ok(
  $$ insert into public.properties (
       id, slug, created_by_user_id, owner_party_id, purpose, property_type,
       title, description, price_minor, currency, state, city, status
     ) values (
       'ffffffff-ffff-ffff-ffff-ffffffffffff',
       'contact-details-blocked',
       '22222222-2222-2222-2222-222222222222',
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
       'rent',
       'apartment',
       '08012345678 Apartment',
       'A new rental listing with enough detail.',
       10000000,
       'NGN',
       'Lagos State',
       'Lagos',
       'draft'
     ) $$,
  '23514',
  null,
  'database rejects public listing text containing a phone number'
);

select lives_ok(
  $$ insert into public.ownership_parties (
       id, user_id, party_type, display_name, created_by
     ) values (
       'dddddddd-dddd-dddd-dddd-dddddddddddd',
       null,
       'individual',
       'Landlord without a TrueStay account',
       '22222222-2222-2222-2222-222222222222'
     ) $$,
  'an agent may create an owner party without a TrueStay user'
);

select is(
  (select user_id from public.ownership_parties
   where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'),
  null::uuid,
  'external owner remains unlinked to a TrueStay account'
);

select throws_ok(
  $$ insert into public.properties (
       id, slug, created_by_user_id, owner_party_id, purpose, property_type,
       title, description, price_minor, currency, state, city, status, published_at
     ) values (
       'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
       'direct-publish-blocked',
       '22222222-2222-2222-2222-222222222222',
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
       'rent',
       'apartment',
       'Direct published insert',
       'A client cannot skip the database-controlled publication transition.',
       10000000,
       'NGN',
       'Lagos State',
       'Lagos',
       'published',
       now()
     ) $$,
  '42501',
  null,
  'an agent cannot bypass the publication transition with a direct insert'
);

select throws_ok(
  $$ update public.properties
     set status = 'published'
     where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' $$,
  '22023',
  null,
  'an agent cannot publish without recording the publication declaration'
);

select lives_ok(
  $$ insert into public.property_publication_declarations (
       property_id, user_id, declaration_version, declaration_text
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       '22222222-2222-2222-2222-222222222222',
       '2026-12-23-v1',
       'By publishing this listing, I confirm that all property details, photos and additional fees are accurate and complete; that I own the property or have the legal authority of the owner to advertise it; and that I have the authority to submit this listing on behalf of the owner where I am acting as an agent or representative. I understand that TrueStay may remove listings that are inaccurate or unauthorized, and that publishing does not verify my identity or property authorization.'
     ) $$,
  'an agent can record the publication declaration for their own draft'
);

select lives_ok(
  $$ update public.properties
     set status = 'published'
     where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' $$,
  'an agent can publish their own draft immediately after declaring'
);

select is(
  (select status::text from public.properties
   where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  'published',
  'agent listing becomes publicly publishable'
);

select ok(
  (select published_at is not null from public.properties
   where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  'publication timestamp is set by the database'
);

select is(
  (select authorization_status::text from public.public_properties
   where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  'unverified',
  'publishing does not mark property authorization verified'
);

reset role;
select tests.authenticate('33333333-3333-3333-3333-333333333333');
set local role authenticated;

select lives_ok(
  $$ update public.properties
     set status = 'published'
     where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc' $$,
  'unauthorized tenant update is safely blocked by row-level security'
);

reset role;
select is(
  (select status::text from public.properties
   where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'),
  'draft',
  'tenant cannot publish an agent listing'
);

select * from finish();
rollback;
