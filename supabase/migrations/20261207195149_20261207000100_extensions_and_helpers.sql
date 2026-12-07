-- TrueStay foundation: extensions, enums, timestamp helpers, and audit logging.

create extension if not exists pgcrypto with schema extensions;

do $$
begin
  create type public.app_role as enum ('tenant', 'agent', 'landlord', 'artisan', 'admin');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.verification_type as enum ('identity', 'agent');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.property_purpose as enum ('rent', 'sale');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.property_type as enum (
    'apartment', 'house', 'duplex', 'bungalow', 'land', 'commercial', 'other'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.property_status as enum (
    'draft', 'pending_review', 'published', 'rented', 'sold', 'rejected', 'archived'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.representative_role as enum (
    'agent', 'manager', 'landlord_representative', 'other'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.representative_status as enum ('pending', 'active', 'revoked');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.authorization_method as enum (
    'landlord_authorization', 'ownership_document', 'management_agreement', 'other'
  );
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.authorization_status as enum ('unverified', 'pending', 'verified', 'rejected');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.media_type as enum ('image', 'video');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.media_status as enum ('pending', 'approved', 'rejected');
exception
  when duplicate_object then null;
end $$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.try_uuid(_value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return _value::uuid;
exception
  when others then
    return null;
end;
$$;

revoke all on function public.try_uuid(text) from public;
grant execute on function public.try_uuid(text) to anon, authenticated, service_role;

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.audit_logs enable row level security;

revoke all on public.audit_logs from anon, authenticated;

create index if not exists audit_logs_entity_idx
  on public.audit_logs (entity_type, entity_id, created_at desc);

create index if not exists audit_logs_actor_idx
  on public.audit_logs (actor_user_id, created_at desc);

create or replace function public.audit_row_change()
returns trigger
security definer
set search_path = ''
language plpgsql
as $$
declare
  v_actor uuid;
  v_entity_id uuid;
begin
  v_actor := public.try_uuid(nullif(current_setting('request.jwt.claim.sub', true), ''));

  if v_actor is null then
    v_actor := public.try_uuid(
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    );
  end if;

  if tg_op = 'DELETE' then
    v_entity_id := old.id;

    insert into public.audit_logs (
      actor_user_id, action, entity_type, entity_id, before_data
    )
    values (v_actor, 'delete', tg_table_name, v_entity_id, to_jsonb(old));

    return old;
  end if;

  v_entity_id := new.id;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, before_data, after_data
  )
  values (
    v_actor,
    lower(tg_op),
    tg_table_name,
    v_entity_id,
    case when tg_op = 'UPDATE' then to_jsonb(old) end,
    to_jsonb(new)
  );

  return new;
end;
$$;

revoke all on function public.audit_row_change() from public;
