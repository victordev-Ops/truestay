-- Fix anonymous reads of public.public_properties.
--
-- The security_invoker view reads rent_period, updated_at, authorization and
-- poster metadata. anon lacked grants on those property columns and had no
-- access to profiles, user_roles or property_authorizations, which caused
-- every public property detail request to fail with 42501. Expose only the two
-- safe property columns and derive the published property metadata through
-- narrow security-definer helpers so private tables stay private.
grant select (rent_period, updated_at) on public.properties to anon;

create or replace function public.public_property_poster_type(_property_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when pr.primary_role::text = 'agent' then 'agent'
    when pr.primary_role::text = 'landlord' then 'landlord'
    when exists (
      select 1
      from public.user_roles ur
      where ur.user_id = p.created_by_user_id
        and ur.role::text = 'agent'
    ) then 'agent'
    else 'landlord'
  end
  from public.properties p
  left join public.profiles pr on pr.id = p.created_by_user_id
  where p.id = _property_id
    and p.status = 'published'::public.property_status;
$$;

revoke all on function public.public_property_poster_type(uuid) from public;
grant execute on function public.public_property_poster_type(uuid) to anon, authenticated;

create or replace function public.public_property_authorization_status(_property_id uuid)
returns public.authorization_status
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select pa.status
      from public.property_authorizations pa
      join public.properties p on p.id = pa.property_id
      where pa.property_id = _property_id
        and p.status = 'published'::public.property_status
      order by pa.created_at desc
      limit 1
    ),
    'unverified'::public.authorization_status
  );
$$;

revoke all on function public.public_property_authorization_status(uuid) from public;
grant execute on function public.public_property_authorization_status(uuid) to anon, authenticated;

create or replace view public.public_properties
with (security_invoker = true) as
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
  public.public_property_authorization_status(p.id) as authorization_status,
  p.maintenance_fee_minor,
  p.rent_period,
  p.updated_at as last_updated_at,
  coalesce(public.public_property_poster_type(p.id), 'landlord'::text) as poster_type
from public.properties p
where p.status = 'published'::public.property_status;

revoke all on public.public_properties from public, anon, authenticated;
grant select on public.public_properties to anon, authenticated;

comment on function public.public_property_poster_type(uuid) is
  'Returns only the public poster label (agent/landlord) for a published property; never exposes creator IDs or profile rows.';
comment on function public.public_property_authorization_status(uuid) is
  'Returns only the latest public authorization status for a published property; never exposes private authorization rows.';
