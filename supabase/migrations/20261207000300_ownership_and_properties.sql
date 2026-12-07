-- Ownership parties, listings, private property details, representatives, and
-- property authorization.

create table if not exists public.ownership_parties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  party_type text not null check (party_type in ('individual', 'organisation')),
  display_name text not null check (char_length(display_name) between 1 and 200),
  legal_name text,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ownership_parties_user_idx on public.ownership_parties (user_id);
create index if not exists ownership_parties_created_by_idx on public.ownership_parties (created_by);

create table if not exists public.ownership_party_contacts (
  party_id uuid primary key references public.ownership_parties (id) on delete cascade,
  contact_name text,
  email text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  created_by_user_id uuid not null references public.profiles (id) on delete restrict,
  owner_party_id uuid not null references public.ownership_parties (id) on delete restrict,
  purpose public.property_purpose not null,
  property_type public.property_type not null,
  title text not null check (char_length(title) between 5 and 200),
  description text not null check (char_length(description) between 20 and 10000),
  price_minor bigint not null check (price_minor >= 0),
  currency char(3) not null default 'NGN' check (currency ~ '^[A-Z]{3}$'),
  bedrooms smallint check (bedrooms is null or bedrooms >= 0),
  bathrooms smallint check (bathrooms is null or bathrooms >= 0),
  toilets smallint check (toilets is null or toilets >= 0),
  state text not null check (char_length(state) between 1 and 100),
  city text not null check (char_length(city) between 1 and 100),
  area text,
  status public.property_status not null default 'draft',
  published_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint properties_published_has_date
    check (status <> 'published' or published_at is not null)
);

create index if not exists properties_public_search_idx
  on public.properties (status, purpose, property_type, price_minor)
  where status = 'published';

create index if not exists properties_location_idx
  on public.properties (state, city, area, status);

create index if not exists properties_created_by_idx
  on public.properties (created_by_user_id);

create index if not exists properties_owner_party_idx
  on public.properties (owner_party_id);

create index if not exists properties_published_pagination_idx
  on public.properties (published_at desc, id)
  where status = 'published';

create table if not exists public.property_private_details (
  property_id uuid primary key references public.properties (id) on delete cascade,
  exact_address text not null check (char_length(exact_address) between 5 and 500),
  latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  contact_name text,
  contact_phone text,
  contact_email text,
  access_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.property_representatives (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  representative_role public.representative_role not null default 'agent',
  status public.representative_status not null default 'pending',
  authorized_by_party_id uuid references public.ownership_parties (id) on delete set null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (property_id, user_id)
);

create index if not exists property_representatives_user_idx
  on public.property_representatives (user_id, status);

create table if not exists public.property_authorizations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  ownership_party_id uuid not null references public.ownership_parties (id) on delete restrict,
  representative_user_id uuid references public.profiles (id) on delete set null,
  method public.authorization_method not null,
  status public.authorization_status not null default 'pending',
  submitted_by uuid not null references public.profiles (id) on delete restrict,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists property_authorizations_property_idx
  on public.property_authorizations (property_id, status);

create unique index if not exists property_authorizations_current_uidx
  on public.property_authorizations (property_id)
  where status in ('pending', 'verified');

create table if not exists public.property_authorization_documents (
  id uuid primary key default gen_random_uuid(),
  authorization_id uuid not null references public.property_authorizations (id) on delete cascade,
  storage_path text not null,
  document_type text not null,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (authorization_id, storage_path)
);

create or replace function public.owns_property(_property_id uuid, _user_id uuid)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  select exists (
    select 1
    from public.properties p
    join public.ownership_parties op on op.id = p.owner_party_id
    where p.id = _property_id
      and op.user_id = _user_id
  );
$$;

create or replace function public.is_active_representative(_property_id uuid, _user_id uuid)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  select exists (
    select 1
    from public.property_representatives pr
    where pr.property_id = _property_id
      and pr.user_id = _user_id
      and pr.status = 'active'
  );
$$;

create or replace function public.can_manage_property(_property_id uuid, _user_id uuid)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  select
    public.is_admin(_user_id)
    or public.owns_property(_property_id, _user_id)
    or exists (
      select 1
      from public.properties p
      where p.id = _property_id
        and p.created_by_user_id = _user_id
    )
    or public.is_active_representative(_property_id, _user_id);
$$;

create or replace function public.can_view_property_private(_property_id uuid, _user_id uuid)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  -- Property unlocks will extend this function once the unlock policy is approved.
  select public.can_manage_property(_property_id, _user_id);
$$;

create or replace function public.is_property_published(_property_id uuid)
returns boolean
security definer
stable
set search_path = ''
language sql
as $$
  select exists (
    select 1
    from public.properties p
    where p.id = _property_id
      and p.status = 'published'
  );
$$;

revoke all on function public.owns_property(uuid, uuid) from public;
revoke all on function public.is_active_representative(uuid, uuid) from public;
revoke all on function public.can_manage_property(uuid, uuid) from public;
revoke all on function public.can_view_property_private(uuid, uuid) from public;
revoke all on function public.is_property_published(uuid) from public;

grant execute on function public.owns_property(uuid, uuid) to authenticated, service_role;
grant execute on function public.is_active_representative(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_manage_property(uuid, uuid) to authenticated, service_role;
grant execute on function public.can_view_property_private(uuid, uuid) to authenticated, service_role;
grant execute on function public.is_property_published(uuid) to authenticated, service_role;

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

revoke all on function public.enforce_property_status_transition() from public;

create trigger properties_enforce_status_transition
  before update of status on public.properties
  for each row
  execute function public.enforce_property_status_transition();

create or replace function public.admin_moderate_property(
  _property_id uuid,
  _status public.property_status,
  _reason text default null
)
returns void
security definer
set search_path = ''
language plpgsql
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if _status = 'rejected' and nullif(_reason, '') is null then
    raise exception 'a rejection reason is required' using errcode = '22023';
  end if;

  update public.properties
  set
    status = _status,
    rejection_reason = case when _status = 'rejected' then _reason else null end,
    published_at = case
      when _status = 'published' then coalesce(published_at, now())
      else published_at
    end
  where id = _property_id;

  if not found then
    raise exception 'property not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, metadata
  )
  values (
    auth.uid(),
    'moderate_property',
    'property',
    _property_id,
    jsonb_build_object('status', _status, 'reason', _reason)
  );
end;
$$;

revoke all on function public.admin_moderate_property(uuid, public.property_status, text) from public;
grant execute on function public.admin_moderate_property(uuid, public.property_status, text)
  to authenticated, service_role;

create or replace function public.admin_review_property_authorization(
  _authorization_id uuid,
  _status public.authorization_status,
  _reason text default null
)
returns void
security definer
set search_path = ''
language plpgsql
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if _status = 'rejected' and nullif(_reason, '') is null then
    raise exception 'a rejection reason is required' using errcode = '22023';
  end if;

  update public.property_authorizations
  set
    status = _status,
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    rejection_reason = case when _status = 'rejected' then _reason else null end
  where id = _authorization_id;

  if not found then
    raise exception 'authorization not found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (
    actor_user_id, action, entity_type, entity_id, metadata
  )
  values (
    auth.uid(),
    'review_property_authorization',
    'property_authorization',
    _authorization_id,
    jsonb_build_object('status', _status, 'reason', _reason)
  );
end;
$$;

revoke all on function public.admin_review_property_authorization(uuid, public.authorization_status, text) from public;
grant execute on function public.admin_review_property_authorization(uuid, public.authorization_status, text)
  to authenticated, service_role;

create or replace function public.get_property_contact(_property_id uuid)
returns table (
  exact_address text,
  latitude numeric,
  longitude numeric,
  contact_name text,
  contact_phone text,
  contact_email text,
  access_notes text
)
security definer
stable
set search_path = ''
language sql
as $$
  select
    d.exact_address,
    d.latitude,
    d.longitude,
    d.contact_name,
    d.contact_phone,
    d.contact_email,
    d.access_notes
  from public.property_private_details d
  where d.property_id = _property_id
    and public.can_view_property_private(_property_id, auth.uid());
$$;

revoke all on function public.get_property_contact(uuid) from public;
grant execute on function public.get_property_contact(uuid) to authenticated, service_role;

alter table public.ownership_parties enable row level security;
alter table public.ownership_party_contacts enable row level security;
alter table public.properties enable row level security;
alter table public.property_private_details enable row level security;
alter table public.property_representatives enable row level security;
alter table public.property_authorizations enable row level security;
alter table public.property_authorization_documents enable row level security;

create policy "ownership_parties_select_related"
  on public.ownership_parties
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or created_by = auth.uid()
    or public.is_admin(auth.uid())
  );

create policy "ownership_parties_insert_agent_or_landlord"
  on public.ownership_parties
  for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and (
      public.has_role(auth.uid(), 'agent')
      or public.has_role(auth.uid(), 'landlord')
      or public.is_admin(auth.uid())
    )
  );

create policy "ownership_parties_update_related"
  on public.ownership_parties
  for update
  to authenticated
  using (
    user_id = auth.uid()
    or created_by = auth.uid()
    or public.is_admin(auth.uid())
  )
  with check (
    user_id = auth.uid()
    or created_by = auth.uid()
    or public.is_admin(auth.uid())
  );

create policy "ownership_parties_delete_unused"
  on public.ownership_parties
  for delete
  to authenticated
  using (
    public.is_admin(auth.uid())
    or (
      created_by = auth.uid()
      and not exists (
        select 1 from public.properties p where p.owner_party_id = ownership_parties.id
      )
    )
  );

create policy "ownership_party_contacts_select_related"
  on public.ownership_party_contacts
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.ownership_parties op
      where op.id = ownership_party_contacts.party_id
        and (
          op.user_id = auth.uid()
          or op.created_by = auth.uid()
          or public.is_admin(auth.uid())
        )
    )
  );

create policy "ownership_party_contacts_insert_related"
  on public.ownership_party_contacts
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.ownership_parties op
      where op.id = ownership_party_contacts.party_id
        and (
          op.user_id = auth.uid()
          or op.created_by = auth.uid()
          or public.is_admin(auth.uid())
        )
    )
  );

create policy "ownership_party_contacts_update_related"
  on public.ownership_party_contacts
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.ownership_parties op
      where op.id = ownership_party_contacts.party_id
        and (
          op.user_id = auth.uid()
          or op.created_by = auth.uid()
          or public.is_admin(auth.uid())
        )
    )
  )
  with check (
    exists (
      select 1
      from public.ownership_parties op
      where op.id = ownership_party_contacts.party_id
        and (
          op.user_id = auth.uid()
          or op.created_by = auth.uid()
          or public.is_admin(auth.uid())
        )
    )
  );

create policy "ownership_party_contacts_delete_related"
  on public.ownership_party_contacts
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.ownership_parties op
      where op.id = ownership_party_contacts.party_id
        and (
          op.user_id = auth.uid()
          or op.created_by = auth.uid()
          or public.is_admin(auth.uid())
        )
    )
  );

create policy "properties_select_published_or_managed"
  on public.properties
  for select
  to authenticated
  using (
    status = 'published'
    or created_by_user_id = auth.uid()
    or public.is_active_representative(id, auth.uid())
    or public.is_admin(auth.uid())
  );

create policy "properties_insert_agent_or_landlord"
  on public.properties
  for insert
  to authenticated
  with check (
    created_by_user_id = auth.uid()
    and (
      public.has_role(auth.uid(), 'agent')
      or public.has_role(auth.uid(), 'landlord')
      or public.is_admin(auth.uid())
    )
  );

create policy "properties_update_managed"
  on public.properties
  for update
  to authenticated
  using (public.can_manage_property(id, auth.uid()))
  with check (public.can_manage_property(id, auth.uid()));

create policy "properties_delete_draft_or_admin"
  on public.properties
  for delete
  to authenticated
  using (
    public.is_admin(auth.uid())
    or (created_by_user_id = auth.uid() and status = 'draft')
  );

create policy "property_private_details_select_authorized"
  on public.property_private_details
  for select
  to authenticated
  using (public.can_view_property_private(property_id, auth.uid()));

create policy "property_private_details_insert_managed"
  on public.property_private_details
  for insert
  to authenticated
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_private_details_update_managed"
  on public.property_private_details
  for update
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()))
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_private_details_delete_managed"
  on public.property_private_details
  for delete
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()));

create policy "property_representatives_select_related"
  on public.property_representatives
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.can_manage_property(property_id, auth.uid())
    or public.is_admin(auth.uid())
  );

create policy "property_representatives_insert_managed"
  on public.property_representatives
  for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and public.can_manage_property(property_id, auth.uid())
  );

create policy "property_representatives_update_managed"
  on public.property_representatives
  for update
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()))
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_representatives_delete_managed"
  on public.property_representatives
  for delete
  to authenticated
  using (
    created_by = auth.uid()
    or public.is_admin(auth.uid())
  );

create policy "property_authorizations_select_related"
  on public.property_authorizations
  for select
  to authenticated
  using (
    submitted_by = auth.uid()
    or representative_user_id = auth.uid()
    or public.can_manage_property(property_id, auth.uid())
    or public.is_admin(auth.uid())
  );

create policy "property_authorizations_insert_managed"
  on public.property_authorizations
  for insert
  to authenticated
  with check (
    submitted_by = auth.uid()
    and public.can_manage_property(property_id, auth.uid())
  );

create policy "property_authorizations_admin_update"
  on public.property_authorizations
  for update
  to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create policy "property_authorization_documents_select_related"
  on public.property_authorization_documents
  for select
  to authenticated
  using (
    uploaded_by = auth.uid()
    or exists (
      select 1
      from public.property_authorizations pa
      where pa.id = property_authorization_documents.authorization_id
        and (
          pa.submitted_by = auth.uid()
          or pa.representative_user_id = auth.uid()
          or public.can_manage_property(pa.property_id, auth.uid())
          or public.is_admin(auth.uid())
        )
    )
  );

create policy "property_authorization_documents_insert_related"
  on public.property_authorization_documents
  for insert
  to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (
      select 1
      from public.property_authorizations pa
      where pa.id = property_authorization_documents.authorization_id
        and (
          pa.submitted_by = auth.uid()
          or pa.representative_user_id = auth.uid()
          or public.can_manage_property(pa.property_id, auth.uid())
          or public.is_admin(auth.uid())
        )
    )
  );

create policy "property_authorization_documents_delete_related"
  on public.property_authorization_documents
  for delete
  to authenticated
  using (
    uploaded_by = auth.uid()
    or public.is_admin(auth.uid())
  );

create or replace view public.public_properties
with (security_invoker = false)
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
  coalesce(pa.status, 'unverified'::public.authorization_status) as authorization_status
from public.properties p
left join lateral (
  select pa.status
  from public.property_authorizations pa
  where pa.property_id = p.id
  order by pa.created_at desc
  limit 1
) pa on true
where p.status = 'published';

revoke all on public.ownership_parties from anon, authenticated;
revoke all on public.ownership_party_contacts from anon, authenticated;
revoke all on public.properties from anon, authenticated;
revoke all on public.property_private_details from anon, authenticated;
revoke all on public.property_representatives from anon, authenticated;
revoke all on public.property_authorizations from anon, authenticated;
revoke all on public.property_authorization_documents from anon, authenticated;

grant select, insert, update, delete on public.ownership_parties to authenticated;
grant select, insert, update, delete on public.ownership_party_contacts to authenticated;
grant select, insert, update, delete on public.properties to authenticated;
grant select, insert, update, delete on public.property_private_details to authenticated;
grant select, insert, update, delete on public.property_representatives to authenticated;
grant select, insert, update on public.property_authorizations to authenticated;
grant select, insert, delete on public.property_authorization_documents to authenticated;

grant select on public.public_properties to anon, authenticated;

create trigger ownership_parties_set_updated_at
  before update on public.ownership_parties
  for each row
  execute function public.set_updated_at();

create trigger ownership_party_contacts_set_updated_at
  before update on public.ownership_party_contacts
  for each row
  execute function public.set_updated_at();

create trigger properties_set_updated_at
  before update on public.properties
  for each row
  execute function public.set_updated_at();

create trigger property_private_details_set_updated_at
  before update on public.property_private_details
  for each row
  execute function public.set_updated_at();

create trigger property_representatives_set_updated_at
  before update on public.property_representatives
  for each row
  execute function public.set_updated_at();

create trigger property_authorizations_set_updated_at
  before update on public.property_authorizations
  for each row
  execute function public.set_updated_at();

create trigger properties_audit
  after insert or update or delete on public.properties
  for each row
  execute function public.audit_row_change();

create trigger property_representatives_audit
  after insert or update or delete on public.property_representatives
  for each row
  execute function public.audit_row_change();

create trigger property_authorizations_audit
  after insert or update or delete on public.property_authorizations
  for each row
  execute function public.audit_row_change();
