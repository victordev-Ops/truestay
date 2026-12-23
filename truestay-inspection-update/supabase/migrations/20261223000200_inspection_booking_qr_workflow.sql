-- TrueStay inspection booking foundation
-- Tenant pays agent's disclosed fee PLUS a fixed ₦1,000 TrueStay platform fee.
-- NGN minor units are kobo: ₦1,000 = 100,000.
-- This migration records payment/settlement states; it does NOT integrate a payment provider
-- or claim escrow. Release must be performed only by a provider that supports conditional settlement.

create table if not exists public.property_inspection_settings (
  property_id uuid primary key references public.properties(id) on delete cascade,
  inspection_fee_minor bigint not null check (inspection_fee_minor >= 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  set_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.inspection_bookings
  add column if not exists tenant_user_id uuid references public.profiles(id) on delete restrict,
  add column if not exists workflow_state text not null default 'legacy',
  add column if not exists agent_fee_minor bigint,
  add column if not exists platform_fee_minor bigint not null default 100000,
  add column if not exists total_due_minor bigint,
  add column if not exists currency text not null default 'NGN',
  add column if not exists payment_state text not null default 'not_required',
  add column if not exists payment_provider text,
  add column if not exists payment_reference text,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists qr_token_hash text,
  add column if not exists qr_expires_at timestamptz,
  add column if not exists qr_scanned_at timestamptz,
  add column if not exists qr_scanned_by uuid references public.profiles(id) on delete set null,
  add column if not exists agent_confirmed_at timestamptz,
  add column if not exists tenant_confirmed_at timestamptz,
  add column if not exists dispute_reason text,
  add column if not exists release_state text not null default 'not_applicable';

alter table public.inspection_bookings
  add constraint inspection_bookings_workflow_state_check
    check (workflow_state in ('legacy','requested','accepted_awaiting_payment','scheduled','awaiting_inspection','awaiting_confirmation','ready_for_release','completed','rejected','cancelled','disputed')),
  add constraint inspection_bookings_payment_state_check
    check (payment_state in ('not_required','unpaid','pending','paid_held','refund_pending','refunded','failed')),
  add constraint inspection_bookings_release_state_check
    check (release_state in ('not_applicable','held','ready_for_release','released','refund_pending','refunded','disputed')),
  add constraint inspection_bookings_amounts_check
    check (
      (agent_fee_minor is null or agent_fee_minor >= 0)
      and platform_fee_minor = 100000
      and (total_due_minor is null or total_due_minor = agent_fee_minor + 100000)
    );

create unique index if not exists inspection_bookings_payment_reference_uidx
  on public.inspection_bookings(payment_reference) where payment_reference is not null;
create unique index if not exists inspection_bookings_qr_token_hash_uidx
  on public.inspection_bookings(qr_token_hash) where qr_token_hash is not null;
create index if not exists inspection_bookings_tenant_created_idx
  on public.inspection_bookings(tenant_user_id, created_at desc);
create index if not exists inspection_bookings_agent_schedule_idx
  on public.inspection_bookings(agent_user_id, scheduled_at);

create table if not exists public.inspection_booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.inspection_bookings(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint inspection_booking_events_type_check check (event_type in (
    'requested','accepted','rejected','payment_pending','payment_verified','qr_issued',
    'qr_scanned','agent_confirmed','tenant_confirmed','ready_for_release',
    'released','refund_requested','refunded','disputed','cancelled'
  ))
);
create index if not exists inspection_booking_events_booking_idx
  on public.inspection_booking_events(booking_id, created_at);

alter table public.property_inspection_settings enable row level security;
alter table public.inspection_booking_events enable row level security;

-- Managers can configure a fee; authenticated users can read the fee for a public property.
drop policy if exists property_inspection_settings_read on public.property_inspection_settings;
create policy property_inspection_settings_read on public.property_inspection_settings
  for select to anon, authenticated using (
    exists (select 1 from public.properties p where p.id = property_id and p.status = 'published')
    or public.can_manage_property(property_id, (select auth.uid()))
  );
drop policy if exists property_inspection_settings_manage on public.property_inspection_settings;
create policy property_inspection_settings_manage on public.property_inspection_settings
  for all to authenticated using (public.can_manage_property(property_id, (select auth.uid())))
  with check (public.can_manage_property(property_id, (select auth.uid())) and set_by = (select auth.uid()));

-- Tenants can read their own booking; assigned agents/managers and admins retain access.
drop policy if exists inspection_bookings_tenant_read on public.inspection_bookings;
create policy inspection_bookings_tenant_read on public.inspection_bookings
  for select to authenticated using (
    tenant_user_id = (select auth.uid())
    or agent_user_id = (select auth.uid())
    or public.is_admin((select auth.uid()))
  );

-- Event log is visible only to participants/admins. Writes are made by trusted functions.
drop policy if exists inspection_booking_events_participant_read on public.inspection_booking_events;
create policy inspection_booking_events_participant_read on public.inspection_booking_events
  for select to authenticated using (
    exists (
      select 1 from public.inspection_bookings b
      where b.id = booking_id
        and (b.tenant_user_id = (select auth.uid()) or b.agent_user_id = (select auth.uid()) or public.is_admin((select auth.uid())))
    )
  );

-- A tenant may see exact coordinates only after the booking is accepted AND payment is verified.
create or replace function public.can_view_property_private(_property_id uuid, _user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.can_manage_property(_property_id, _user_id)
    or exists (
      select 1
      from public.inspection_bookings b
      where b.property_id = _property_id
        and b.tenant_user_id = _user_id
        and b.payment_state = 'paid_held'
        and b.workflow_state in ('scheduled','awaiting_inspection','awaiting_confirmation','ready_for_release','completed')
        and b.status <> 'cancelled'
        and b.qr_expires_at is not null
        and b.qr_expires_at > now()
    );
$$;

-- Agent/landlord accepts or rejects a tenant request. Fee is snapshotted at request time.
create or replace function public.decide_inspection_booking(
  _booking_id uuid,
  _decision text,
  _new_scheduled_at timestamptz default null
)
returns public.inspection_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare v_booking public.inspection_bookings;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_booking from public.inspection_bookings where id = _booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.agent_user_id <> auth.uid() and not public.is_admin(auth.uid()) then raise exception 'Not authorized'; end if;
  if v_booking.workflow_state <> 'requested' then raise exception 'Booking is not awaiting a decision'; end if;

  if _decision = 'accept' then
    update public.inspection_bookings
      set workflow_state = 'accepted_awaiting_payment', status = 'confirmed',
          scheduled_at = coalesce(_new_scheduled_at, scheduled_at),
          payment_state = 'unpaid', release_state = 'not_applicable', updated_at = now()
      where id = _booking_id returning * into v_booking;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data)
      values (_booking_id,auth.uid(),'accepted',jsonb_build_object('scheduled_at',v_booking.scheduled_at));
  elsif _decision = 'reject' then
    update public.inspection_bookings
      set workflow_state = 'rejected', status = 'cancelled', updated_at = now()
      where id = _booking_id returning * into v_booking;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type)
      values (_booking_id,auth.uid(),'rejected');
  else
    raise exception 'Decision must be accept or reject';
  end if;
  return v_booking;
end;
$$;

-- Only service_role may call this after independently verifying the provider transaction.
create or replace function public.mark_inspection_payment_held(
  _booking_id uuid,
  _provider text,
  _provider_reference text,
  _qr_token_hash text,
  _qr_expires_at timestamptz
)
returns public.inspection_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare v_booking public.inspection_bookings;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Service role required'; end if;
  if length(coalesce(_provider_reference,'')) < 6 or length(coalesce(_qr_token_hash,'')) <> 64 then
    raise exception 'Invalid payment reference or QR token hash';
  end if;
  select * into v_booking from public.inspection_bookings where id = _booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.workflow_state <> 'accepted_awaiting_payment' or v_booking.payment_state not in ('unpaid','pending') then
    raise exception 'Booking is not payable';
  end if;
  if _qr_expires_at <= now() then raise exception 'QR expiry must be in the future'; end if;
  update public.inspection_bookings set
    payment_state='paid_held', payment_provider=_provider,
    payment_reference=_provider_reference, payment_verified_at=now(),
    qr_token_hash=_qr_token_hash, qr_expires_at=_qr_expires_at,
    workflow_state='scheduled', release_state='held', updated_at=now()
    where id=_booking_id returning * into v_booking;
  insert into public.inspection_booking_events(booking_id,event_type,event_data)
    values (_booking_id,'payment_verified',jsonb_build_object('provider',_provider,'reference',_provider_reference,'total_due_minor',v_booking.total_due_minor));
  insert into public.inspection_booking_events(booking_id,event_type,event_data)
    values (_booking_id,'qr_issued',jsonb_build_object('expires_at',_qr_expires_at));
  return v_booking;
end;
$$;

-- Called by authenticated agent after scanning tenant QR. The Edge Function verifies the
-- token hash and actor using service-role access, then invokes this restricted RPC.
create or replace function public.mark_inspection_qr_scanned(_booking_id uuid, _agent_user_id uuid)
returns public.inspection_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare v_booking public.inspection_bookings;
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'Service role required'; end if;
  select * into v_booking from public.inspection_bookings where id=_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.agent_user_id <> _agent_user_id then raise exception 'Only assigned agent can scan'; end if;
  if v_booking.payment_state <> 'paid_held' or v_booking.workflow_state not in ('scheduled','awaiting_inspection') then
    raise exception 'Booking is not eligible for QR verification';
  end if;
  if v_booking.qr_scanned_at is not null then raise exception 'QR already used'; end if;
  if v_booking.qr_expires_at is null or v_booking.qr_expires_at <= now() then raise exception 'QR expired'; end if;
  update public.inspection_bookings set qr_scanned_at=now(),qr_scanned_by=_agent_user_id,
    workflow_state='awaiting_confirmation',updated_at=now()
    where id=_booking_id returning * into v_booking;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type)
    values (_booking_id,_agent_user_id,'qr_scanned');
  return v_booking;
end;
$$;

-- Both parties independently confirm. This function does not release money; it marks
-- the booking ready for provider-side settlement after both confirmations.
create or replace function public.confirm_inspection_attendance(_booking_id uuid)
returns public.inspection_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare v_booking public.inspection_bookings; v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  select * into v_booking from public.inspection_bookings where id=_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.payment_state <> 'paid_held' or v_booking.qr_scanned_at is null then
    raise exception 'A paid booking and successful agent QR scan are required';
  end if;
  if v_booking.workflow_state in ('disputed','cancelled','completed') then raise exception 'Booking is closed'; end if;
  if v_actor = v_booking.agent_user_id then
    update public.inspection_bookings set agent_confirmed_at=coalesce(agent_confirmed_at,now()),updated_at=now()
      where id=_booking_id returning * into v_booking;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type)
      values (_booking_id,v_actor,'agent_confirmed');
  elsif v_actor = v_booking.tenant_user_id then
    update public.inspection_bookings set tenant_confirmed_at=coalesce(tenant_confirmed_at,now()),updated_at=now()
      where id=_booking_id returning * into v_booking;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type)
      values (_booking_id,v_actor,'tenant_confirmed');
  else
    raise exception 'Only booking participants can confirm';
  end if;
  if v_booking.agent_confirmed_at is not null and v_booking.tenant_confirmed_at is not null then
    update public.inspection_bookings set workflow_state='ready_for_release',release_state='ready_for_release',updated_at=now()
      where id=_booking_id returning * into v_booking;
    insert into public.inspection_booking_events(booking_id,event_type)
      values (_booking_id,'ready_for_release');
  end if;
  return v_booking;
end;
$$;

create or replace function public.report_inspection_dispute(_booking_id uuid,_reason text)
returns public.inspection_bookings
language plpgsql
security definer
set search_path = ''
as $$
declare v_booking public.inspection_bookings; v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(_reason,''))) < 10 or length(_reason) > 1000 then raise exception 'Provide a dispute reason (10-1000 characters)'; end if;
  select * into v_booking from public.inspection_bookings where id=_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_actor not in (v_booking.tenant_user_id,v_booking.agent_user_id) and not public.is_admin(v_actor) then raise exception 'Not authorized'; end if;
  if v_booking.payment_state <> 'paid_held' or v_booking.release_state='released' then raise exception 'No held payment to dispute'; end if;
  update public.inspection_bookings set workflow_state='disputed',release_state='disputed',dispute_reason=trim(_reason),updated_at=now()
    where id=_booking_id returning * into v_booking;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data)
    values (_booking_id,v_actor,'disputed',jsonb_build_object('reason',trim(_reason)));
  return v_booking;
end;
$$;

revoke all on function public.mark_inspection_payment_held(uuid,text,text,text,timestamptz) from public,anon,authenticated;
revoke all on function public.mark_inspection_qr_scanned(uuid,uuid) from public,anon,authenticated;
grant execute on function public.mark_inspection_payment_held(uuid,text,text,text,timestamptz) to service_role;
grant execute on function public.mark_inspection_qr_scanned(uuid,uuid) to service_role;
grant execute on function public.decide_inspection_booking(uuid,text,timestamptz) to authenticated;
grant execute on function public.confirm_inspection_attendance(uuid) to authenticated;
grant execute on function public.report_inspection_dispute(uuid,text) to authenticated;

comment on column public.inspection_bookings.platform_fee_minor is 'Fixed TrueStay booking fee: 100000 kobo = NGN 1,000. Added to the agent fee.';
comment on column public.inspection_bookings.total_due_minor is 'Tenant total = agent fee snapshot + fixed TrueStay platform fee.';
comment on column public.inspection_bookings.release_state is 'ready_for_release is an instruction state only; provider settlement must still be performed and reconciled.';
