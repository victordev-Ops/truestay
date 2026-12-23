-- pgTAP coverage for property fees, audited publication declarations, and the
-- persisted agent workspace CRM/inspection contracts.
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

select plan(22);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data
)
values
  (
    '22222222-2222-2222-2222-222222222222',
    'authenticated',
    'authenticated',
    'fees-agent@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Fees Agent"}'::jsonb
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    'authenticated',
    'authenticated',
    'fees-other@example.test',
    extensions.crypt('password', extensions.gen_salt('bf')),
    now(),
    '{}'::jsonb,
    '{"full_name":"Other User"}'::jsonb
  )
on conflict (id) do nothing;

insert into public.profiles (id, full_name, primary_role, active_role)
values
  ('22222222-2222-2222-2222-222222222222', 'Fees Agent', 'agent', 'agent'),
  ('33333333-3333-3333-3333-333333333333', 'Other User', 'tenant', 'tenant')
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
values (
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'fees-publish-property',
  '22222222-2222-2222-2222-222222222222',
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'rent',
  'apartment',
  'Fees and declaration test property',
  'A property used to test additional property fees and audit declarations.',
  10000000,
  'NGN',
  'Lagos State',
  'Lagos',
  'draft'
);

select tests.authenticate('22222222-2222-2222-2222-222222222222');
set local role authenticated;

select lives_ok(
  $$ insert into public.property_fees (
       property_id, fee_type, amount_basis, amount_minor, frequency, created_by
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'agency', 'fixed', 500000, 'one_time',
       '22222222-2222-2222-2222-222222222222'
     ) $$,
  'property manager can add a fixed additional property fee'
);

select lives_ok(
  $$ insert into public.property_fees (
       property_id, fee_type, custom_label, amount_basis, percentage_basis_points,
       frequency, created_by
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'other', 'Refuse levy', 'percentage', 250,
       'annually', '22222222-2222-2222-2222-222222222222'
     ) $$,
  'property manager can add a percentage custom fee'
);

select throws_ok(
  $$ insert into public.property_fees (
       property_id, fee_type, amount_basis, amount_minor, percentage_basis_points, frequency
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'caution', 'fixed', 100000, 500, 'one_time'
     ) $$,
  '23514',
  null,
  'fee cannot mix fixed amount with percentage basis points'
);

select throws_ok(
  $$ insert into public.property_fees (
       property_id, fee_type, amount_basis, amount_minor, frequency
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'other', 'fixed', 100000, 'one_time'
     ) $$,
  '23514',
  null,
  'custom fee type requires a descriptive label'
);

select is(
  (select count(*) from public.property_fees
   where property_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  2::bigint,
  'property manager can read their property fees'
);

select lives_ok(
  $$ insert into public.property_publication_declarations (
       property_id, user_id, declaration_version,
       declaration_text, accepted_at
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       '22222222-2222-2222-2222-222222222222',
       '2026-12-23-v1',
       'By publishing this listing, I confirm that all property details, photos and additional fees are accurate and complete; that I own the property or have the legal authority of the owner to advertise it; and that I have the authority to submit this listing on behalf of the owner where I am acting as an agent or representative. I understand that TrueStay may remove listings that are inaccurate or unauthorized, and that publishing does not verify my identity or property authorization.',
       '2026-12-23T10:00:00Z'
     ) $$,
  'property manager can record an auditable publication declaration'
);

select is(
  (with changed as (
     update public.property_publication_declarations
     set declaration_version = 'tampered'
     where property_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
     returning id
   ) select count(*) from changed),
  0::bigint,
  'publication declarations cannot be altered by clients'
);

select lives_ok(
  $$ update public.properties
     set status = 'published'
     where id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' $$,
  'property publishes after the declaration is recorded'
);

select is(
  (select count(*) from public.public_property_fees
   where property_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  2::bigint,
  'public fee view exposes fees for published properties'
);

select lives_ok(
  $$ insert into public.agent_clients (
       id, agent_user_id, full_name, phone, stage, property_interest
     ) values (
       'cccccccc-cccc-cccc-cccc-cccccccccccc',
       '22222222-2222-2222-2222-222222222222',
       'Ada Client',
       '08012345678',
       'leads',
       'Lekki 2 bedroom'
     ) $$,
  'agent can create a persisted CRM client'
);

select lives_ok(
  $$ insert into public.agent_client_interactions (
       client_id, agent_user_id, interaction_type, summary
     ) values (
       'cccccccc-cccc-cccc-cccc-cccccccccccc',
       '22222222-2222-2222-2222-222222222222',
       'call',
       'Discussed inspection availability'
     ) $$,
  'agent can record a client interaction'
);

select lives_ok(
  $$ insert into public.inspection_bookings (
       id, agent_user_id, client_id, property_id, client_name,
       property_label, scheduled_at, status
     ) values (
       'dddddddd-dddd-dddd-dddd-dddddddddddd',
       '22222222-2222-2222-2222-222222222222',
       'cccccccc-cccc-cccc-cccc-cccccccccccc',
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       'Ada Client',
       'Fees and declaration test property',
       '2026-12-24T10:00:00Z',
       'pending'
     ) $$,
  'agent can create an inspection booking tied to a real client and property'
);

select throws_ok(
  $$ insert into public.inspection_bookings (
       agent_user_id, property_id, client_name, scheduled_at
     ) values (
       '22222222-2222-2222-2222-222222222222',
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '', '2026-12-24T10:00:00Z'
     ) $$,
  '23514',
  null,
  'inspection booking requires a client name'
);

select lives_ok(
  $$ update public.inspection_bookings
     set status = 'confirmed'
     where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' $$,
  'agent can update their inspection booking status'
);

reset role;
select tests.authenticate('33333333-3333-3333-3333-333333333333');
set local role authenticated;

select is(
  (select count(*) from public.agent_clients
   where agent_user_id = '22222222-2222-2222-2222-222222222222'),
  0::bigint,
  'unrelated user cannot read another agent CRM clients'
);

select throws_ok(
  $$ insert into public.agent_clients (agent_user_id, full_name)
     values ('22222222-2222-2222-2222-222222222222', 'Intruder Client') $$,
  '42501',
  null,
  'unrelated user cannot create a client for another agent'
);

select throws_ok(
  $$ insert into public.agent_client_interactions (
       client_id, agent_user_id, interaction_type, summary
     ) values (
       'cccccccc-cccc-cccc-cccc-cccccccccccc',
       '33333333-3333-3333-3333-333333333333',
       'note',
       'Unauthorized interaction'
     ) $$,
  '42501',
  null,
  'unrelated user cannot write interactions on another agent client'
);

select throws_ok(
  $$ insert into public.inspection_bookings (
       agent_user_id, property_id, client_name, scheduled_at
     ) values (
       '33333333-3333-3333-3333-333333333333',
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       'Intruder Client',
       '2026-12-24T10:00:00Z'
     ) $$,
  '42501',
  null,
  'unrelated user cannot book an inspection on another agent property'
);

select is(
  (select count(*) from public.inspection_bookings
   where id = 'dddddddd-dddd-dddd-dddd-dddddddddddd'),
  0::bigint,
  'unrelated user cannot read another agent inspection bookings'
);

select throws_ok(
  $$ insert into public.property_publication_declarations (
       property_id, user_id, declaration_version, declaration_text
     ) values (
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       '33333333-3333-3333-3333-333333333333',
       '2026-12-23-v1',
       'By publishing this listing, I confirm that all property details, photos and additional fees are accurate and complete.'
     ) $$,
  '42501',
  null,
  'unrelated user cannot record a declaration on another property'
);

reset role;
set local request.jwt.claims = '{}';
set local role anon;

select is(
  (select count(*) from public.public_property_fees
   where property_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
  2::bigint,
  'anonymous discovery can read fees for published properties'
);

select throws_ok(
  $$ select count(*) from public.property_publication_declarations $$,
  '42501',
  null,
  'anonymous users cannot read publication declarations'
);

select * from finish();
rollback;
