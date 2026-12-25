-- TrueStay rent period and public poster metadata.
alter table public.properties add column if not exists rent_period text not null default 'monthly';
do $$
begin
  if not exists (select 1 from pg_constraint where conname='properties_rent_period_check' and conrelid='public.properties'::regclass) then
    alter table public.properties add constraint properties_rent_period_check check (rent_period in ('monthly','yearly'));
  end if;
end $$;
create or replace view public.public_properties with (security_invoker=true) as
select p.id,p.slug,p.title,p.description,p.purpose,p.property_type,p.price_minor,p.currency,
p.bedrooms,p.bathrooms,p.toilets,p.state,p.city,p.area,p.published_at,p.created_at,
coalesce(pa.status,'unverified'::public.authorization_status) as authorization_status,
p.maintenance_fee_minor,p.rent_period,p.updated_at as last_updated_at,
case when pr.primary_role::text='agent' then 'agent'
when pr.primary_role::text='landlord' then 'landlord'
when exists(select 1 from public.user_roles ur where ur.user_id=p.created_by_user_id and ur.role::text='agent') then 'agent'
else 'landlord' end as poster_type
from public.properties p
left join public.profiles pr on pr.id=p.created_by_user_id
left join lateral (select pa1.status from public.property_authorizations pa1 where pa1.property_id=p.id order by pa1.created_at desc limit 1) pa on true
where p.status='published'::public.property_status;
