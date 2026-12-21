-- Let authenticated property managers publish their own completed listings
-- without an administrative review. Authorization remains an independent state.

alter table public.properties
  add column if not exists maintenance_fee_minor bigint
    check (maintenance_fee_minor is null or maintenance_fee_minor >= 0);

create or replace function public.has_public_contact_details(_value text)
returns boolean
immutable
set search_path = ''
language sql
as $$
  select coalesce(
    _value ~* '[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}'
    or _value ~* '(https?://|www[.])'
    or _value ~ '(^|[^0-9])([+]?234|0)[[:space:]().-]*[0-9]([[:space:]().-]*[0-9]){9}([^0-9]|$)',
    false
  );
$$;

revoke all on function public.has_public_contact_details(text) from public;
grant execute on function public.has_public_contact_details(text)
  to anon, authenticated, service_role;

alter table public.properties
  add constraint properties_public_text_has_no_contact_details
  check (
    not public.has_public_contact_details(title)
    and not public.has_public_contact_details(description)
    and not public.has_public_contact_details(city)
    and not public.has_public_contact_details(state)
    and not public.has_public_contact_details(area)
  ) not valid;

create or replace function public.enforce_property_status_transition()
returns trigger
security definer
set search_path = ''
language plpgsql
as $$
declare
  v_is_admin boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  v_is_admin :=
    public.is_admin(auth.uid())
    or coalesce(auth.role(), '') = 'service_role';

  if v_is_admin then
    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;

    return new;
  end if;

  if old.status = 'draft' and new.status = 'published'
    and (
      public.has_active_role(auth.uid(), 'agent'::public.app_role)
      or public.has_active_role(auth.uid(), 'landlord'::public.app_role)
    ) then
    new.published_at := now();
    return new;
  end if;

  if old.status = 'draft' and new.status = 'pending_review' then
    return new;
  end if;

  if old.status = 'pending_review' and new.status = 'draft' then
    return new;
  end if;

  if old.status = 'rejected' and new.status = 'draft' then
    return new;
  end if;

  if old.status in ('published', 'rented', 'sold')
    and new.status in ('rented', 'sold', 'archived') then
    return new;
  end if;

  raise exception 'property status transition not allowed' using errcode = '22023';
end;
$$;

drop policy if exists "properties_insert_agent_or_landlord" on public.properties;
create policy "properties_insert_agent_or_landlord"
  on public.properties
  for insert
  to authenticated
  with check (
    created_by_user_id = auth.uid()
    and status = 'draft'::public.property_status
    and (
      public.has_active_role(auth.uid(), 'agent'::public.app_role)
      or public.has_active_role(auth.uid(), 'landlord'::public.app_role)
      or public.is_admin(auth.uid())
    )
  );

insert into public.amenities (slug, name, category)
values
  ('reliable-electricity', 'Reliable electricity', 'Power'),
  ('24-hour-electricity', '24-hour power', 'Power'),
  ('generator', 'Generator', 'Power'),
  ('inverter', 'Inverter', 'Power'),
  ('prepaid-meter', 'Prepaid meter', 'Power'),
  ('borehole-water', 'Borehole water', 'Water & internet'),
  ('24-hour-water', '24-hour water', 'Water & internet'),
  ('treated-water', 'Treated water', 'Water & internet'),
  ('reliable-internet', 'Reliable internet', 'Water & internet'),
  ('fiber-internet', 'Fiber internet', 'Water & internet'),
  ('security', 'Security', 'Property amenities'),
  ('cctv', 'CCTV', 'Property amenities'),
  ('gated-estate', 'Gated estate', 'Property amenities'),
  ('parking', 'Parking', 'Property amenities'),
  ('furnished', 'Furnished', 'Property amenities'),
  ('air-conditioning', 'Air conditioning', 'Property amenities'),
  ('fitted-kitchen', 'Fitted kitchen', 'Property amenities'),
  ('swimming-pool', 'Swimming pool', 'Property amenities'),
  ('elevator', 'Elevator', 'Property amenities'),
  ('pet-friendly', 'Pet friendly', 'Property amenities')
on conflict (slug) do update
set name = excluded.name,
    category = excluded.category;

create or replace view public.public_properties
with (security_invoker = true)
as
select
  p.id,
  p.slug,
  p.title,
  p.description,
  p.purpose,
  p.property_type,
  p.price_minor,
  p.currency,
  p.bedrooms,
  p.bathrooms,
  p.toilets,
  p.state,
  p.city,
  p.area,
  p.published_at,
  p.created_at,
  coalesce(pa.status, 'unverified'::public.authorization_status) as authorization_status,
  p.maintenance_fee_minor
from public.properties p
left join lateral (
  select pa.status
  from public.property_authorizations pa
  where pa.property_id = p.id
  order by pa.created_at desc
  limit 1
) pa on true
where p.status = 'published';

grant select (maintenance_fee_minor) on public.properties to anon;
grant select on public.public_properties to anon, authenticated;

