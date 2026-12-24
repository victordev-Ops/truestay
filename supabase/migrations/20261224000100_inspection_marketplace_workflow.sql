-- TrueStay inspection booking workflow (NGN). This migration does not enable live payments.
-- Existing agent CRM inspection rows are preserved; tenant booking data extends the same table.

create table if not exists public.property_inspection_settings (
  property_id uuid primary key references public.properties(id) on delete cascade,
  inspection_fee_minor bigint not null default 0 check (inspection_fee_minor >= 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  updated_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.inspection_bookings
  add column if not exists tenant_user_id uuid references public.profiles(id) on delete restrict,
  add column if not exists workflow_state text not null default 'legacy',
  add column if not exists proposed_scheduled_at timestamptz,
  add column if not exists agent_fee_minor bigint,
  add column if not exists platform_fee_minor bigint not null default 100000,
  add column if not exists total_due_minor bigint,
  add column if not exists currency text not null default 'NGN',
  add column if not exists payment_state text not null default 'not_required',
  add column if not exists payment_reference text,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists qr_token_hash text,
  add column if not exists qr_expires_at timestamptz,
  add column if not exists qr_scanned_at timestamptz,
  add column if not exists qr_scanned_by uuid references public.profiles(id) on delete set null,
  add column if not exists agent_confirmed_at timestamptz,
  add column if not exists tenant_confirmed_at timestamptz,
  add column if not exists dispute_reason text,
  add column if not exists settlement_state text not null default 'not_applicable';

alter table public.inspection_bookings drop constraint if exists inspection_bookings_workflow_state_check;
alter table public.inspection_bookings add constraint inspection_bookings_workflow_state_check
  check (workflow_state in ('legacy','requested','proposed','accepted_awaiting_payment','scheduled','awaiting_confirmation','ready_for_release','completed','rejected','cancelled','disputed'));
alter table public.inspection_bookings drop constraint if exists inspection_bookings_payment_state_check;
alter table public.inspection_bookings add constraint inspection_bookings_payment_state_check
  check (payment_state in ('not_required','unpaid','pending','paid','failed','refund_pending','refunded'));
alter table public.inspection_bookings drop constraint if exists inspection_bookings_settlement_state_check;
alter table public.inspection_bookings add constraint inspection_bookings_settlement_state_check
  check (settlement_state in ('not_applicable','disabled','pending_provider_approval','eligible','processing','paid','refund_pending','refunded','disputed'));
alter table public.inspection_bookings drop constraint if exists inspection_bookings_amounts_check;
alter table public.inspection_bookings add constraint inspection_bookings_amounts_check
  check (agent_fee_minor is null or agent_fee_minor >= 0);
alter table public.inspection_bookings add constraint inspection_bookings_platform_fee_check
  check (platform_fee_minor = 100000);
alter table public.inspection_bookings add constraint inspection_bookings_total_due_check
  check (total_due_minor is null or (agent_fee_minor is not null and total_due_minor = agent_fee_minor + platform_fee_minor));

create unique index if not exists inspection_bookings_payment_reference_uidx
  on public.inspection_bookings(payment_reference) where payment_reference is not null;
create unique index if not exists inspection_bookings_qr_token_hash_uidx
  on public.inspection_bookings(qr_token_hash) where qr_token_hash is not null;
create index if not exists inspection_bookings_tenant_created_idx
  on public.inspection_bookings(tenant_user_id, created_at desc) where tenant_user_id is not null;

create table if not exists public.inspection_payment_intents (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.inspection_bookings(id) on delete restrict,
  tenant_user_id uuid not null references public.profiles(id) on delete restrict,
  provider text not null default 'flutterwave' check (provider = 'flutterwave'),
  provider_reference text not null unique,
  provider_transaction_id text unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  checkout_url text,
  status text not null default 'pending' check (status in ('pending','successful','failed','cancelled','refunded')),
  verified_at timestamptz,
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inspection_payment_intents_booking_idx
  on public.inspection_payment_intents(booking_id, created_at desc);

create table if not exists public.inspection_booking_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.inspection_bookings(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists inspection_booking_events_booking_idx
  on public.inspection_booking_events(booking_id, created_at);

alter table public.property_inspection_settings enable row level security;
alter table public.inspection_payment_intents enable row level security;
alter table public.inspection_booking_events enable row level security;

 drop policy if exists property_inspection_settings_read on public.property_inspection_settings;
create policy property_inspection_settings_read on public.property_inspection_settings for select to anon, authenticated
  using (public.is_property_published(property_id) or public.can_manage_property(property_id, auth.uid()));
drop policy if exists property_inspection_settings_manage on public.property_inspection_settings;
create policy property_inspection_settings_manage on public.property_inspection_settings for all to authenticated
  using (public.can_manage_property(property_id, auth.uid()))
  with check (public.can_manage_property(property_id, auth.uid()) and updated_by=auth.uid());

-- Preserve legacy CRM reads while allowing tenant participants to see their own requests.
drop policy if exists inspection_bookings_tenant_read on public.inspection_bookings;
create policy inspection_bookings_tenant_read on public.inspection_bookings for select to authenticated
  using (tenant_user_id=auth.uid() or agent_user_id=auth.uid() or public.is_admin(auth.uid()));

-- Restrict direct writes to legacy CRM-safe fields. Workflow/payment columns are RPC/service-only.
revoke insert, update on public.inspection_bookings from authenticated;
grant insert (agent_user_id,client_id,property_id,client_name,property_label,scheduled_at,status,notes) on public.inspection_bookings to authenticated;
grant update (client_name,property_label,scheduled_at,status,notes,updated_at) on public.inspection_bookings to authenticated;

-- A property owner/creator or active representative receives inspection requests.
create or replace function public.create_tenant_inspection_request(
  _property_id uuid, _scheduled_at timestamptz, _notes text default null
) returns public.inspection_bookings
language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_agent uuid; v_property public.properties; v_fee bigint; v_booking public.inspection_bookings;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not public.has_active_role(v_user, 'tenant'::public.app_role) then raise exception 'Switch to a tenant account to request an inspection'; end if;
  if _scheduled_at <= now() or _scheduled_at > now()+interval '90 days' then raise exception 'Choose an inspection time within the next 90 days'; end if;
  if length(coalesce(_notes,''))>1000 then raise exception 'Notes are too long'; end if;
  select * into v_property from public.properties where id=_property_id and status='published';
  if not found then raise exception 'Published property not found'; end if;
  select coalesce(
    (select pr.user_id from public.property_representatives pr where pr.property_id=_property_id and pr.status='active' order by pr.created_at asc limit 1),
    v_property.created_by_user_id
  ) into v_agent;
  if v_agent is null or not public.can_manage_property(_property_id,v_agent) then raise exception 'No active property representative can receive this request'; end if;
  if v_agent=v_user then raise exception 'You cannot request an inspection for a property you manage'; end if;
  select inspection_fee_minor into v_fee from public.property_inspection_settings where property_id=_property_id;
  if v_fee is null then raise exception 'The property manager has not configured an inspection fee'; end if;
  insert into public.inspection_bookings(agent_user_id,property_id,client_name,property_label,scheduled_at,status,notes,tenant_user_id,workflow_state,agent_fee_minor,platform_fee_minor,total_due_minor,currency,payment_state,settlement_state)
  values(v_agent,_property_id,'Tenant request',v_property.title,_scheduled_at,'pending',nullif(trim(_notes),''),v_user,'requested',v_fee,100000,v_fee+100000,'NGN','unpaid','disabled') returning * into v_booking;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data)
  values(v_booking.id,v_user,'requested',jsonb_build_object('scheduled_at',_scheduled_at,'agent_fee_minor',v_fee,'platform_fee_minor',100000,'total_due_minor',v_fee+100000));
  return v_booking;
end $$;

create or replace function public.set_property_inspection_fee(_property_id uuid,_fee_minor bigint)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not public.can_manage_property(_property_id,auth.uid()) then raise exception 'Not authorized'; end if;
  if _fee_minor < 0 or _fee_minor > 100000000 then raise exception 'Inspection fee is outside the allowed range'; end if;
  insert into public.property_inspection_settings(property_id,inspection_fee_minor,updated_by)
  values(_property_id,_fee_minor,auth.uid())
  on conflict(property_id) do update set inspection_fee_minor=excluded.inspection_fee_minor,updated_by=excluded.updated_by,updated_at=now();
end $$;

create or replace function public.decide_tenant_inspection_request(_booking_id uuid,_decision text,_proposed_at timestamptz default null)
returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings;
begin
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if auth.uid() is null or (b.agent_user_id<>auth.uid() and not public.is_admin(auth.uid())) then raise exception 'Not authorized'; end if;
  if b.workflow_state not in ('requested','proposed') then raise exception 'Request is no longer awaiting a decision'; end if;
  if _decision='reject' then
    update public.inspection_bookings set workflow_state='rejected',status='cancelled',updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type) values(_booking_id,auth.uid(),'rejected');
  elsif _decision='accept' then
    update public.inspection_bookings set workflow_state='accepted_awaiting_payment',status='confirmed',proposed_scheduled_at=null,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'accepted',jsonb_build_object('scheduled_at',b.scheduled_at));
  elsif _decision='propose_time' then
    if _proposed_at is null or _proposed_at<=now() or _proposed_at>now()+interval '90 days' then raise exception 'Choose a valid alternative time'; end if;
    update public.inspection_bookings set workflow_state='proposed',proposed_scheduled_at=_proposed_at,updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,auth.uid(),'time_proposed',jsonb_build_object('proposed_at',_proposed_at));
  else raise exception 'Invalid decision'; end if;
  return b;
end $$;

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

create or replace function public.mark_inspection_qr_scanned(_booking_id uuid,_agent_user_id uuid)
returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings;
begin
  if coalesce(auth.role(),'')<>'service_role' then raise exception 'Service role required'; end if;
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found or b.agent_user_id<>_agent_user_id then raise exception 'Booking not found or agent mismatch'; end if;
  if b.payment_state<>'paid' or b.workflow_state<>'scheduled' then raise exception 'Booking is not eligible for check-in'; end if;
  if b.qr_scanned_at is not null or b.qr_expires_at is null or b.qr_expires_at<=now() then raise exception 'QR has expired or has already been used'; end if;
  update public.inspection_bookings set qr_scanned_at=now(),qr_scanned_by=_agent_user_id,workflow_state='awaiting_confirmation',updated_at=now() where id=_booking_id returning * into b;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type) values(_booking_id,_agent_user_id,'qr_scanned');
  return b;
end $$;

create or replace function public.confirm_inspection_attendance(_booking_id uuid)
returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings; u uuid:=auth.uid();
begin
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found or u not in (b.tenant_user_id,b.agent_user_id) then raise exception 'Booking not found or not a participant'; end if;
  if b.payment_state<>'paid' or b.qr_scanned_at is null or b.workflow_state in ('disputed','cancelled','completed') then raise exception 'Inspection is not ready for confirmation'; end if;
  if u=b.tenant_user_id then update public.inspection_bookings set tenant_confirmed_at=coalesce(tenant_confirmed_at,now()) where id=_booking_id returning * into b;
  else update public.inspection_bookings set agent_confirmed_at=coalesce(agent_confirmed_at,now()) where id=_booking_id returning * into b; end if;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type) values(_booking_id,u,case when u=b.tenant_user_id then 'tenant_confirmed' else 'agent_confirmed' end);
  if b.tenant_confirmed_at is not null and b.agent_confirmed_at is not null then
    update public.inspection_bookings set workflow_state='ready_for_release',settlement_state='pending_provider_approval',updated_at=now() where id=_booking_id returning * into b;
    insert into public.inspection_booking_events(booking_id,event_type,event_data) values(_booking_id,'ready_for_release',jsonb_build_object('settlement','disabled_pending_provider_approval'));
  end if;
  return b;
end $$;

create or replace function public.report_inspection_dispute(_booking_id uuid,_reason text)
returns public.inspection_bookings language plpgsql security definer set search_path=''
as $$
declare b public.inspection_bookings; u uuid:=auth.uid();
begin
  if length(trim(coalesce(_reason,'')))<10 or length(_reason)>1000 then raise exception 'Provide a dispute reason (10-1000 characters)'; end if;
  select * into b from public.inspection_bookings where id=_booking_id for update;
  if not found or (u not in (b.tenant_user_id,b.agent_user_id) and not public.is_admin(u)) then raise exception 'Not authorized'; end if;
  if b.payment_state<>'paid' or b.settlement_state in ('paid','refunded') then raise exception 'No unsettled payment to dispute'; end if;
  update public.inspection_bookings set workflow_state='disputed',settlement_state='disputed',dispute_reason=trim(_reason),updated_at=now() where id=_booking_id returning * into b;
  insert into public.inspection_booking_events(booking_id,actor_user_id,event_type,event_data) values(_booking_id,u,'disputed',jsonb_build_object('reason',trim(_reason)));
  return b;
end $$;

-- Exact property location is private until an authenticated tenant has a verified paid booking.
create or replace function public.can_view_property_private(_property_id uuid,_user_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
  select public.can_manage_property(_property_id,_user_id) or exists(
    select 1 from public.inspection_bookings b where b.property_id=_property_id and b.tenant_user_id=_user_id
      and b.payment_state='paid' and b.workflow_state in ('scheduled','awaiting_confirmation','ready_for_release','completed')
      and b.status<>'cancelled' and b.scheduled_at >= now()-interval '24 hours'
  );
$$;

-- Read policies for participants and service-side payment processing.
drop policy if exists inspection_payment_intents_participant_read on public.inspection_payment_intents;
create policy inspection_payment_intents_participant_read on public.inspection_payment_intents for select to authenticated
  using (tenant_user_id=auth.uid() or exists(select 1 from public.inspection_bookings b where b.id=booking_id and (b.agent_user_id=auth.uid() or public.is_admin(auth.uid()))));
drop policy if exists inspection_booking_events_participant_read on public.inspection_booking_events;
create policy inspection_booking_events_participant_read on public.inspection_booking_events for select to authenticated
  using (exists(select 1 from public.inspection_bookings b where b.id=booking_id and (b.tenant_user_id=auth.uid() or b.agent_user_id=auth.uid() or public.is_admin(auth.uid()))));
grant all on public.inspection_payment_intents, public.inspection_booking_events to service_role;
revoke all on public.inspection_payment_intents from anon,authenticated;
grant select on public.inspection_payment_intents to authenticated;
revoke all on public.inspection_booking_events from anon,authenticated;
grant select on public.inspection_booking_events to authenticated;
revoke all on public.property_inspection_settings from anon,authenticated;
grant select on public.property_inspection_settings to anon,authenticated;
grant insert,update,delete on public.property_inspection_settings to authenticated;

revoke all on function public.create_tenant_inspection_request(uuid,timestamptz,text) from public,anon;
revoke all on function public.set_property_inspection_fee(uuid,bigint) from public,anon;
revoke all on function public.decide_tenant_inspection_request(uuid,text,timestamptz) from public,anon;
revoke all on function public.accept_proposed_inspection_time(uuid) from public,anon;
revoke all on function public.mark_inspection_qr_scanned(uuid,uuid) from public,anon,authenticated;
revoke all on function public.confirm_inspection_attendance(uuid) from public,anon;
revoke all on function public.report_inspection_dispute(uuid,text) from public,anon;
grant execute on function public.create_tenant_inspection_request(uuid,timestamptz,text) to authenticated;
grant execute on function public.set_property_inspection_fee(uuid,bigint) to authenticated;
grant execute on function public.decide_tenant_inspection_request(uuid,text,timestamptz) to authenticated;
grant execute on function public.accept_proposed_inspection_time(uuid) to authenticated;
grant execute on function public.mark_inspection_qr_scanned(uuid,uuid) to service_role;
grant execute on function public.confirm_inspection_attendance(uuid) to authenticated;
grant execute on function public.report_inspection_dispute(uuid,text) to authenticated;

create trigger property_inspection_settings_set_updated_at before update on public.property_inspection_settings for each row execute function public.set_updated_at();
create trigger inspection_payment_intents_set_updated_at before update on public.inspection_payment_intents for each row execute function public.set_updated_at();

comment on column public.inspection_bookings.platform_fee_minor is 'Fixed TrueStay platform fee: 100000 kobo = NGN 1,000.';
comment on column public.inspection_bookings.settlement_state is 'pending_provider_approval is NOT escrow and does not mean funds are held. Payout remains disabled until Flutterwave approval.';

create or replace function public.get_public_inspection_fee(_property_id uuid)
returns bigint language sql stable security definer set search_path=''
as $$
  select s.inspection_fee_minor from public.property_inspection_settings s
  join public.properties p on p.id=s.property_id
  where s.property_id=_property_id and p.status='published';
$$;
revoke all on function public.get_public_inspection_fee(uuid) from public;
grant execute on function public.get_public_inspection_fee(uuid) to anon,authenticated;
