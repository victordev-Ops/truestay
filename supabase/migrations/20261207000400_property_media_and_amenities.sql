-- Amenities and property media metadata. Video hosting remains unresolved; the
-- media type exists for future use, but the storage bucket only accepts images.

create table if not exists public.amenities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 100),
  category text,
  created_at timestamptz not null default now()
);

create table if not exists public.property_amenities (
  property_id uuid not null references public.properties (id) on delete cascade,
  amenity_id uuid not null references public.amenities (id) on delete cascade,
  primary key (property_id, amenity_id)
);

create index if not exists property_amenities_amenity_idx
  on public.property_amenities (amenity_id);

create table if not exists public.property_media (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  storage_path text not null,
  media_type public.media_type not null default 'image',
  mime_type text not null,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  position integer not null default 0 check (position >= 0),
  alt_text text,
  status public.media_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, storage_path)
);

create index if not exists property_media_property_idx
  on public.property_media (property_id, position);

create index if not exists property_media_published_idx
  on public.property_media (property_id, status)
  where status = 'approved';

alter table public.amenities enable row level security;
alter table public.property_amenities enable row level security;
alter table public.property_media enable row level security;

create policy "amenities_public_read"
  on public.amenities
  for select
  to anon, authenticated
  using (true);

create policy "amenities_admin_write"
  on public.amenities
  for insert
  to authenticated
  with check (public.is_admin(auth.uid()));

create policy "amenities_admin_update"
  on public.amenities
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy "amenities_admin_delete"
  on public.amenities
  for delete
  to authenticated
  using (public.is_admin(auth.uid()));

create policy "property_amenities_select_managed_or_published"
  on public.property_amenities
  for select
  to authenticated
  using (
    public.can_manage_property(property_id, auth.uid())
    or public.is_property_published(property_id)
    or public.is_admin(auth.uid())
  );

create policy "property_amenities_insert_managed"
  on public.property_amenities
  for insert
  to authenticated
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_amenities_delete_managed"
  on public.property_amenities
  for delete
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()));

create policy "property_media_select_managed_or_published"
  on public.property_media
  for select
  to authenticated
  using (
    public.can_manage_property(property_id, auth.uid())
    or (status = 'approved' and public.is_property_published(property_id))
    or public.is_admin(auth.uid())
  );

create policy "property_media_insert_managed"
  on public.property_media
  for insert
  to authenticated
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_media_update_managed"
  on public.property_media
  for update
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()))
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_media_delete_managed"
  on public.property_media
  for delete
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()));

create or replace view public.public_property_media
with (security_invoker = false)
as
select
  m.id,
  m.property_id,
  m.storage_path,
  m.media_type,
  m.mime_type,
  m.width,
  m.height,
  m.position,
  m.alt_text
from public.property_media m
join public.properties p on p.id = m.property_id
where p.status = 'published'
  and m.status = 'approved';

create or replace view public.public_property_amenities
with (security_invoker = false)
as
select
  pa.property_id,
  a.id as amenity_id,
  a.slug,
  a.name,
  a.category
from public.property_amenities pa
join public.amenities a on a.id = pa.amenity_id
join public.properties p on p.id = pa.property_id
where p.status = 'published';

revoke all on public.amenities from anon, authenticated;
revoke all on public.property_amenities from anon, authenticated;
revoke all on public.property_media from anon, authenticated;

grant select on public.amenities to anon, authenticated;
grant insert, update, delete on public.amenities to authenticated;
grant select, insert, delete on public.property_amenities to authenticated;
grant select, insert, update, delete on public.property_media to authenticated;

grant select on public.public_property_media to anon, authenticated;
grant select on public.public_property_amenities to anon, authenticated;

create trigger property_media_set_updated_at
  before update on public.property_media
  for each row
  execute function public.set_updated_at();
