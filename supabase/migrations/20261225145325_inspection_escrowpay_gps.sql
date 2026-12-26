-- TrueStay inspection availability, EscrowPay escrow funding, GPS verification and Realtime.
-- EscrowPay is the escrow/payment rail for this workflow. Paystack/Flutterwave are not used here.

alter table public.property_inspection_settings
  add column if not exists inspection_fee_available boolean not null default false;

-- Preserve existing configured positive fees as available.
update public.property_inspection_settings
set inspection_fee_available = true
where inspection_fee_minor > 0 and inspection_fee_available = false;

alter table public.inspection_bookings
  add column if not exists gps_verified_at timestamptz,
  add column if not exists gps_verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists gps_distance_m integer,
  add column if not exists gps_accuracy_m integer,
  add column if not exists escrowpay_transaction_id text,
  add column if not exists escrowpay_funded_minor bigint,
  add column if not exists escrowpay_agent_payout_completed_at timestamptz,
  add column if not exists escrowpay_platform_payout_completed_at timestamptz,
  add column if not exists availability_end_at timestamptz,
  add column if not exists manager_message text;

alter table public.inspection_bookings drop constraint if exists inspection_bookings_total_due_check;
alter table public.inspection_bookings add constraint inspection_bookings_total_due_check
  check (total_due_minor is null or (agent_fee_minor is not null and agent_fee_minor >= 0 and total_due_minor = agent_fee_minor + platform_fee_minor));

create unique index if not exists inspection_bookings_escrowpay_transaction_uidx
  on public.inspection_bookings(escrowpay_transaction_id) where escrowpay_transaction_id is not null;

-- Prevent duplicate pending EscrowPay checkout intents for the same booking.
create unique index if not exists inspection_payment_intents_pending_booking_uidx
  on public.inspection_payment_intents(booking_id)
  where provider = 'escrowpay' and status = 'pending';

-- Provider-side identity/payout references only. Raw NIN/BVN and bank account numbers must never be stored here.
create table if not exists public.escrowpay_party_links (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  party_id text not null unique,
  payout_account_id text,
  party_status text not null default 'pending' check (party_status in ('pending','verified','restricted','rejected')),
  payout_account_status text not null default 'pending' check (payout_account_status in ('pending','verified','disabled','rejected')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.escrowpay_party_links enable row level security;
revoke all on public.escrowpay_party_links from anon, authenticated;
grant all on public.escrowpay_party_links to service_role;

-- Webhook deduplication: EscrowPay guarantees at-least-once delivery.
create table if not exists public.escrowpay_webhook_events (
  event_id text primary key,
  event_type text not null,
  object_id text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  processing_error text,
  payload jsonb not null default '{}'::jsonb
);
alter table public.escrowpay_webhook_events enable row level security;
revoke all on public.escrowpay_webhook_events from anon, authenticated;
grant all on public.escrowpay_webhook_events to service_role;

-- Switch the existing payment-intent provider constraint to EscrowPay.
alter table public.inspection_payment_intents drop constraint if exists inspection_payment_intents_provider_check;
alter table public.inspection_payment_intents add constraint inspection_payment_intents_provider_check
  check (provider in ('flutterwave','escrowpay'));
alter table public.inspection_payment_intents alter column provider set default 'escrowpay';

-- Public fee settings return an explicit availability flag. No row means inspection fee is unavailable.
create or replace function public.get_public_inspection_fee_config(_property_id uuid)
returns jsonb
language sql stable security definer set search_path=''
as $$
  select jsonb_build_object(
    'available', coalesce(s.inspection_fee_available, false),
    'fee_minor', case when coalesce(s.inspection_fee_available, false) then coalesce(s.inspection_fee_minor, 0) else 0 end,
    'platform_fee_minor', 100000
  )
  from public.properties p
  left join public.property_inspection_settings s on s.property_id=p.id
  where p.id=_property_id and p.status='published';
$$;
revoke all on function public.get_public_inspection_fee_config(uuid) from public;
grant execute on function public.get_public_inspection_fee_config(uuid) to anon, authenticated;

create or replace function public.get_public_inspection_fee(_property_id uuid)
returns bigint language sql stable security definer set search_path=''
as $$
  select case when coalesce(s.inspection_fee_available,false) then coalesce(s.inspection_fee_minor,0) else null end
  from public.properties p
  left join public.property_inspection_settings s on s.property_id=p.id
  where p.id=_property_id and p.status='published';
$$;
revoke all on function public.get_public_inspection_fee(uuid) from public;
grant execute on function public.get_public_inspection_fee(uuid) to anon, authenticated;

create or replace function public.set_property_inspection_fee_config(
  _property_id uuid, _available boolean, _fee_minor bigint
) returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.can_manage_property(_property_id,auth.uid()) then raise exception 'Not authorized'; end if;
  if _fee_minor < 0 or _fee_minor > 100000000 then raise exception 'Inspection fee is outside the allowed range'; end if;
  if not coalesce(_available,false) and _fee_minor <> 0 then
    raise exception 'Set the fee amount to zero when inspection fee is unavailable';
  end if;
  insert into public.property_inspection_settings(property_id,inspection_fee_available,inspection_fee_minor,updated_by)
  values(_property_id,coalesce(_available,false),case when _available then _fee_minor else 0 end,auth.uid())
  on conflict(property_id) do update set
    inspection_fee_available=excluded.inspection_fee_available,
    inspection_fee_minor=excluded.inspection_fee_minor,
    updated_by=excluded.updated_by,
    updated_at=now();
end $$;
revoke all on function public.set_property_inspection_fee_config(uuid,boolean,bigint) from public,anon;
grant execute on function public.set_property_inspection_fee_config(uuid,boolean,bigint) to authenticated;

create or replace function public.set_property_inspection_fee(_property_id uuid,_fee_minor bigint)
returns void language plpgsql security definer set search_path=''
as $$
begin
  perform public.set_property_inspection_fee_config(_property_id,true,_fee_minor);
end $$;
revoke all on function public.set_property_inspection_fee(uuid,bigint) from public,anon;
grant execute on function public.set_property_inspection_fee(uuid,bigint) to authenticated;

-- Tenant supplies an availability window; scheduled_at stores the start until the manager accepts or proposes a specific time.
create or replace function public.create_tenant_inspection_request_v2(
  _property_id uuid, _available_from timestamptz, _available_until timestamptz, _notes text default null
) returns public.inspection_bookings
language plpgsql security definer set search_path=''
as $$
declare
  v_user uuid:=auth.uid(); v_manager uuid; v_property public.properties;
  v_fee bigint:=0; v_fee_available boolean:=false; v_booking public.inspection_bookings;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not public.has_active_role(v_user, 'tenant'::public.app_role) then raise exception 'Switch to a tenant account to request an inspection'; end if;
  if _available_from <= now() or _available_until <= _available_from or _available_until > now()+interval '90 days' then
    raise exception 'Choose a valid inspection availability window within the next 90 days';
  end if;
  if length(coalesce(_notes,''))>1000 then raise exception 'Notes are too long'; end if;
  select * into v_property from public.properties where id=_property_id and status='published';
  if not found then raise exception 'Published property not found'; end if;
  -- Route to the person who created/listed the property, falling back to an active representative for older listings.
  select coalesce(
    case when v_property.created_by_user_id is not null and public.can_manage_property(_property_id,v_property.created_by_user_id) then v_property.created_by_user_id end,
    (select pr.user_id from public.property_representatives pr where pr.property_id=_property_id and pr.status='active' order by pr.created_at asc limit 1)
  ) into v_manager;
  if v_manager is null or not public.can_manage_property(_property_id,v_manager) then raise exception 'No active property manager can receive this request'; end if;
  if v_manager=v_user then raise exception 'You cannot request an inspection for a property you manage'; end if;
  select coalesce(inspection_fee_available,false),
         case when coalesce(inspection_fee_available,false) then coalesce(inspection_fee_minor,0) else 0 end
    into v_fee_available,v_fee
  from public.property_inspection_settings where property_id=_property_id;
  v_fee:=coalesce(v_fee,0); v_fee_available:=coalesce(v_fee_available,false);
  insert into public.inspection_bookings(
    agent_user_id,property_id,client_name,property_label,scheduled_at,availability_end_at,status,notes,
    tenant_user_id,workflow_state,agent_fee_minor,platform_fee_minor,total_due_minor,currency,payment_state,settlement_state
  ) values (
    v_manager,_property_id,'Tenant request',v_property.title,_available_from,_available_until,'pending',nullif(trim(_notes),''),
    v_user,'requested',v_fee,100000,v_fee+100000,'NGN','unpaid','disabled'
  ) returning * into v_booking;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data)
  values(v_booking.id,v_user,'requested',jsonb_build_object(
    'available_from',_available_from,'available_until',_available_until,'inspection_fee_available',v_fee_available,
    'agent_fee_minor',v_fee,'platform_fee_minor',100000,'total_due_minor',v_fee+100000
  ));
  return v_booking;
end $$;
revoke all on function public.create_tenant_inspection_request_v2(uuid,timestamptz,timestamptz,text) from public,anon;
grant execute on function public.create_tenant_inspection_request_v2(uuid,timestamptz,timestamptz,text) to authenticated;

-- A listing can accept inspection requests even when no manager fee is charged.
create or replace function public.create_tenant_inspection_request(
  _property_id uuid, _scheduled_at timestamptz, _notes text default null
) returns public.inspection_bookings
language plpgsql security definer set search_path=''
as $$
declare
  v_user uuid:=auth.uid(); v_agent uuid; v_property public.properties;
  v_fee bigint:=0; v_fee_available boolean:=false; v_booking public.inspection_bookings;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not public.has_active_role(v_user, 'tenant'::public.app_role) then raise exception 'Switch to a tenant account to request an inspection'; end if;
  if _scheduled_at <= now() or _scheduled_at > now()+interval '90 days' then raise exception 'Choose an inspection time within the next 90 days'; end if;
  if length(coalesce(_notes,''))>1000 then raise exception 'Notes are too long'; end if;
  select * into v_property from public.properties where id=_property_id and status='published';
  if not found then raise exception 'Published property not found'; end if;
  -- Route to the person who actually created/listed the property first.
  -- Fall back to an active representative only for older listings without a creator.
  select coalesce(
    case when v_property.created_by_user_id is not null and public.can_manage_property(_property_id,v_property.created_by_user_id) then v_property.created_by_user_id end,
    (select pr.user_id from public.property_representatives pr where pr.property_id=_property_id and pr.status='active' order by pr.created_at asc limit 1)
  ) into v_agent;
  if v_agent is null or not public.can_manage_property(_property_id,v_agent) then raise exception 'No active property representative can receive this request'; end if;
  if v_agent=v_user then raise exception 'You cannot request an inspection for a property you manage'; end if;
  select coalesce(inspection_fee_available,false),
         case when coalesce(inspection_fee_available,false) then coalesce(inspection_fee_minor,0) else 0 end
    into v_fee_available,v_fee
  from public.property_inspection_settings where property_id=_property_id;
  -- No settings row is treated as fee unavailable, not as a blocked booking.
  v_fee:=coalesce(v_fee,0);
  v_fee_available:=coalesce(v_fee_available,false);
  insert into public.inspection_bookings(
    agent_user_id,property_id,client_name,property_label,scheduled_at,status,notes,
    tenant_user_id,workflow_state,agent_fee_minor,platform_fee_minor,total_due_minor,
    currency,payment_state,settlement_state
  ) values (
    v_agent,_property_id,'Tenant request',v_property.title,_scheduled_at,'pending',nullif(trim(_notes),''),
    v_user,'requested',v_fee,100000,v_fee+100000,'NGN','unpaid','disabled'
  ) returning * into v_booking;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data)
  values(v_booking.id,v_user,'requested',jsonb_build_object(
    'scheduled_at',_scheduled_at,'inspection_fee_available',v_fee_available,
    'agent_fee_minor',v_fee,'platform_fee_minor',100000,'total_due_minor',v_fee+100000
  ));
  return v_booking;
end $$;

-- Either the assigned representative or a property manager can decide the request.
create or replace function public.decide_tenant_inspection_request(
  _booking_id uuid,_decision text,_proposed_at timestamptz default null
) returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if auth.uid() is null or (b.agent_user_id<>auth.uid() and not public.can_manage_property(b.property_id,auth.uid()) and not public.is_admin(auth.uid())) then raise exception 'Not authorized'; end if;
  if b.workflow_state not in ('requested','proposed') then raise exception 'Request is no longer awaiting a decision'; end if;
  if _decision='reject' then
    update public.inspection_bookings set workflow_state='rejected',status='cancelled',updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type) values(_booking_id,auth.uid(),'rejected');
  elsif _decision='accept' then
    update public.inspection_bookings set workflow_state='accepted_awaiting_payment',status='confirmed',proposed_scheduled_at=null,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'accepted',jsonb_build_object('scheduled_at',b.scheduled_at,'total_due_minor',b.total_due_minor));
  elsif _decision='propose_time' then
    if _proposed_at is null or _proposed_at<=now() or _proposed_at>now()+interval '90 days' then raise exception 'Choose a valid alternative time'; end if;
    update public.inspection_bookings set workflow_state='proposed',proposed_scheduled_at=_proposed_at,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'time_proposed',jsonb_build_object('proposed_at',_proposed_at));
  else raise exception 'Invalid decision'; end if;
  return b;
end $$;

-- Manager can accept, reject or propose a time and include appointment terms/instructions for the tenant.
create or replace function public.decide_tenant_inspection_request_v2(
  _booking_id uuid, _decision text, _proposed_at timestamptz default null, _manager_message text default null
) returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings; v_message text:=nullif(trim(coalesce(_manager_message,'')),'');
begin
  if length(coalesce(v_message,''))>1000 then raise exception 'Appointment message is too long'; end if;
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if auth.uid() is null or (b.agent_user_id<>auth.uid() and not public.can_manage_property(b.property_id,auth.uid()) and not public.is_admin(auth.uid())) then raise exception 'Not authorized'; end if;
  if b.workflow_state not in ('requested','proposed') then raise exception 'Request is no longer awaiting a decision'; end if;
  if _decision='reject' then
    update public.inspection_bookings set workflow_state='rejected',status='cancelled',manager_message=v_message,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'rejected',jsonb_build_object('manager_message',v_message));
  elsif _decision='accept' then
    update public.inspection_bookings set workflow_state='accepted_awaiting_payment',status='confirmed',proposed_scheduled_at=null,manager_message=v_message,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'accepted',jsonb_build_object('scheduled_at',b.scheduled_at,'total_due_minor',b.total_due_minor,'manager_message',v_message));
  elsif _decision='propose_time' then
    if _proposed_at is null or _proposed_at<=now() or _proposed_at>now()+interval '90 days' then raise exception 'Choose a valid alternative time'; end if;
    update public.inspection_bookings set workflow_state='proposed',proposed_scheduled_at=_proposed_at,manager_message=v_message,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'time_proposed',jsonb_build_object('proposed_at',_proposed_at,'manager_message',v_message));
  else raise exception 'Invalid decision'; end if;
  return b;
end $$;
revoke all on function public.decide_tenant_inspection_request_v2(uuid,text,timestamptz,text) from public,anon;
grant execute on function public.decide_tenant_inspection_request_v2(uuid,text,timestamptz,text) to authenticated;

-- A proposed time can only be accepted by the requesting tenant.
create or replace function public.accept_proposed_inspection_time(_booking_id uuid)
returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found or b.tenant_user_id<>auth.uid() then raise exception 'Booking not found'; end if;
  if b.workflow_state<>'proposed' or b.proposed_scheduled_at is null then raise exception 'No proposed time to accept'; end if;
  update public.inspection_bookings set scheduled_at=proposed_scheduled_at,proposed_scheduled_at=null,workflow_state='accepted_awaiting_payment',status='confirmed',updated_at=now() where id=_booking_id returning * into b;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'time_accepted',jsonb_build_object('scheduled_at',b.scheduled_at));
  return b;
end $$;

-- GPS is recorded only as distance/accuracy evidence; raw device coordinates are not retained.
create or replace function public.record_inspection_gps_verification(
  _booking_id uuid, _agent_user_id uuid, _distance_m integer, _accuracy_m integer
) returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required'; end if;
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found or b.agent_user_id<>_agent_user_id then raise exception 'Booking not found or agent mismatch'; end if;
  if b.payment_state<>'paid' or b.workflow_state<>'awaiting_confirmation' or b.qr_scanned_at is null then raise exception 'QR check-in must be completed first'; end if;
  if _distance_m<0 or _distance_m>150 or _accuracy_m<0 or _accuracy_m>100 then raise exception 'GPS verification did not meet the location threshold'; end if;
  update public.inspection_bookings set gps_verified_at=now(),gps_verified_by=_agent_user_id,gps_distance_m=_distance_m,gps_accuracy_m=_accuracy_m,updated_at=now() where id=_booking_id returning * into b;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data)
  values(_booking_id,_agent_user_id,'gps_verified',jsonb_build_object('distance_m',_distance_m,'accuracy_m',_accuracy_m));
  return b;
end $$;

-- Both parties may confirm only after the assigned agent has scanned QR and passed GPS proximity validation.
create or replace function public.confirm_inspection_attendance(_booking_id uuid)
returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings; u uuid:=auth.uid();
begin
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found or u not in (b.tenant_user_id,b.agent_user_id) then raise exception 'Booking not found or not a participant'; end if;
  if b.payment_state<>'paid' or b.qr_scanned_at is null or b.gps_verified_at is null or b.workflow_state in ('disputed','cancelled','completed') then raise exception 'QR and GPS verification are required before attendance confirmation'; end if;
  if u=b.tenant_user_id then update public.inspection_bookings set tenant_confirmed_at=coalesce(tenant_confirmed_at,now()) where id=_booking_id returning * into b;
  else update public.inspection_bookings set agent_confirmed_at=coalesce(agent_confirmed_at,now()) where id=_booking_id returning * into b; end if;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type) values(_booking_id,u,case when u=b.tenant_user_id then 'tenant_confirmed' else 'agent_confirmed' end);
  if b.tenant_confirmed_at is not null and b.agent_confirmed_at is not null then
    update public.inspection_bookings set workflow_state='ready_for_release',settlement_state='eligible',updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,event_type,event_data) values(_booking_id,'ready_for_release',jsonb_build_object('provider','escrowpay','release_requires_admin_or_manager_action',true));
  end if;
  return b;
end $$;

-- Expand manager visibility to owners/authorized property managers.
drop policy if exists inspection_bookings_tenant_read on public.inspection_bookings;
create policy inspection_bookings_tenant_read on public.inspection_bookings for select to authenticated
  using (tenant_user_id=auth.uid() or agent_user_id=auth.uid() or (property_id is not null and public.can_manage_property(property_id,auth.uid())) or public.is_admin(auth.uid()));
drop policy if exists inspection_payment_intents_participant_read on public.inspection_payment_intents;
create policy inspection_payment_intents_participant_read on public.inspection_payment_intents for select to authenticated
  using (tenant_user_id=auth.uid() or exists(select 1 from public.inspection_bookings b where b.id=booking_id and (b.agent_user_id=auth.uid() or (b.property_id is not null and public.can_manage_property(b.property_id,auth.uid())) or public.is_admin(auth.uid()))));
drop policy if exists inspection_booking_events_participant_read on public.inspection_booking_events;
create policy inspection_booking_events_participant_read on public.inspection_booking_events for select to authenticated
  using (exists(select 1 from public.inspection_bookings b where b.id=booking_id and (b.tenant_user_id=auth.uid() or b.agent_user_id=auth.uid() or (b.property_id is not null and public.can_manage_property(b.property_id,auth.uid())) or public.is_admin(auth.uid()))));

revoke all on function public.record_inspection_gps_verification(uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.record_inspection_gps_verification(uuid,uuid,integer,integer) to service_role;

-- Realtime notifications are still protected by each table's RLS policies.
do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    begin alter publication supabase_realtime add table public.inspection_bookings; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.inspection_booking_events; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.inspection_payment_intents; exception when duplicate_object then null; end;
  end if;
end $$;

comment on column public.inspection_bookings.platform_fee_minor is 'Fixed TrueStay inspection commission: 100000 kobo = NGN 1,000.';
comment on column public.inspection_bookings.settlement_state is 'EscrowPay settlement state; paid is set only after required provider payout-completed webhooks.';
comment on column public.inspection_bookings.gps_distance_m is 'Server-calculated distance from the private property pin at verification time; raw device coordinates are not retained.';
comment on table public.escrowpay_party_links is 'Server-managed EscrowPay party and verified payout-account references. Never store raw KYC or bank details.';

-- Ensure public property discovery view runs as the querying role (not definer), preserving existing RLS/column grants.
alter view public.public_properties set (security_invoker = true);
