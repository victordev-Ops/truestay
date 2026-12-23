-- Additional property fees, audited publication declarations, expanded Nigerian
-- amenity catalog, and persisted agent workspace CRM/inspection contracts.
-- Additive and non-destructive. Existing authorization and representative rows
-- are preserved; publishing never marks authorization verified.

-- 1. Expanded amenity catalog (matches packages/types AMENITY_GROUPS).
insert into public.amenities (slug, name, category)
values
  ('reliable-electricity', 'Reliable electricity', 'Power'),
  ('24-hour-electricity', '24-hour power', 'Power'),
  ('generator', 'Generator', 'Power'),
  ('inverter', 'Inverter', 'Power'),
  ('solar-power', 'Solar power', 'Power'),
  ('prepaid-meter', 'Prepaid meter', 'Power'),
  ('estate-transformer', 'Estate transformer', 'Power'),
  ('backup-generator', 'Standby generator', 'Power'),
  ('borehole-water', 'Borehole water', 'Water & internet'),
  ('24-hour-water', '24-hour water', 'Water & internet'),
  ('treated-water', 'Treated water', 'Water & internet'),
  ('water-heater', 'Water heater', 'Water & internet'),
  ('water-treatment', 'Water treatment', 'Water & internet'),
  ('reliable-internet', 'Reliable internet', 'Water & internet'),
  ('fiber-internet', 'Fiber internet', 'Water & internet'),
  ('starlink-internet', 'Starlink internet', 'Water & internet'),
  ('cable-tv-ready', 'Cable TV ready', 'Water & internet'),
  ('security', 'Security', 'Property amenities'),
  ('cctv', 'CCTV', 'Property amenities'),
  ('gated-estate', 'Gated estate', 'Property amenities'),
  ('security-gate', 'Security gate', 'Property amenities'),
  ('parking', 'Parking', 'Property amenities'),
  ('covered-parking', 'Covered parking', 'Property amenities'),
  ('furnished', 'Furnished', 'Property amenities'),
  ('air-conditioning', 'Air conditioning', 'Property amenities'),
  ('fitted-kitchen', 'Fitted kitchen', 'Property amenities'),
  ('fitted-wardrobe', 'Fitted wardrobe', 'Property amenities'),
  ('swimming-pool', 'Swimming pool', 'Property amenities'),
  ('gym', 'Gym', 'Property amenities'),
  ('elevator', 'Elevator', 'Property amenities'),
  ('balcony', 'Balcony', 'Property amenities'),
  ('garden', 'Garden', 'Property amenities'),
  ('boys-quarters', 'Boys quarters', 'Property amenities'),
  ('laundry-room', 'Laundry room', 'Property amenities'),
  ('pet-friendly', 'Pet friendly', 'Property amenities')
on conflict (slug) do update
set name = excluded.name,
    category = excluded.category;

-- 2. Additional property fees (not TrueStay platform fees).
create table if not exists public.property_fees (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  fee_type text not null check (
    fee_type in (
      'agency',
      'agreement_legal',
      'caution',
      'service_charge',
      'security_deposit',
      'estate_fee',
      'development_levy',
      'other'
    )
  ),
  custom_label text check (custom_label is null or char_length(custom_label) between 1 and 80),
  amount_basis text not null check (amount_basis in ('fixed', 'percentage')),
  amount_minor bigint check (amount_minor is null or amount_minor > 0),
  percentage_basis_points integer check (
    percentage_basis_points is null or percentage_basis_points between 1 and 10000
  ),
  frequency text not null check (frequency in ('one_time', 'monthly', 'quarterly', 'annually')),
  description text check (description is null or char_length(description) <= 240),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_fees_amount_matches_basis check (
    (
      amount_basis = 'fixed'
      and amount_minor is not null
      and amount_minor > 0
      and percentage_basis_points is null
    )
    or (
      amount_basis = 'percentage'
      and percentage_basis_points is not null
      and percentage_basis_points between 1 and 10000
      and amount_minor is null
    )
  ),
  constraint property_fees_other_requires_label check (
    fee_type <> 'other' or (custom_label is not null and char_length(trim(custom_label)) between 2 and 80)
  )
);

create index if not exists property_fees_property_idx
  on public.property_fees (property_id, created_at);

alter table public.property_fees enable row level security;
revoke all on public.property_fees from anon, authenticated;

create policy "property_fees_select_managed_or_published"
  on public.property_fees
  for select
  to authenticated
  using (
    public.can_manage_property(property_id, auth.uid())
    or public.is_property_published(property_id)
    or public.is_admin(auth.uid())
  );

create policy "property_fees_public_published_read"
  on public.property_fees
  for select
  to anon
  using (
    exists (
      select 1 from public.properties p
      where p.id = property_fees.property_id
        and p.status = 'published'::public.property_status
    )
  );

create policy "property_fees_insert_managed"
  on public.property_fees
  for insert
  to authenticated
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_fees_update_managed"
  on public.property_fees
  for update
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()))
  with check (public.can_manage_property(property_id, auth.uid()));

create policy "property_fees_delete_managed"
  on public.property_fees
  for delete
  to authenticated
  using (public.can_manage_property(property_id, auth.uid()));

grant select on public.property_fees to authenticated;
grant insert, update, delete on public.property_fees to authenticated;
grant select (
  id, property_id, fee_type, custom_label, amount_basis, amount_minor,
  percentage_basis_points, frequency, description, created_at, updated_at
) on public.property_fees to anon;

create or replace view public.public_property_fees
with (security_invoker = true)
as
select
  f.id,
  f.property_id,
  f.fee_type,
  f.custom_label,
  f.amount_basis,
  f.amount_minor,
  f.percentage_basis_points,
  f.frequency,
  f.description,
  f.created_at
from public.property_fees f
join public.properties p on p.id = f.property_id
where p.status = 'published';

revoke all on public.public_property_fees from public, anon, authenticated;
grant select on public.public_property_fees to anon, authenticated;

create trigger property_fees_set_updated_at
  before update on public.property_fees
  for each row
  execute function public.set_updated_at();

-- 3. Auditable publication declaration (immutable history, append-only).
create table if not exists public.property_publication_declarations (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  declaration_version text not null check (char_length(declaration_version) between 1 and 40),
  declaration_text text not null check (char_length(declaration_text) >= 50),
  accepted_at timestamptz not null default now(),
  unique (property_id, user_id, declaration_version)
);

create index if not exists property_publication_declarations_property_idx
  on public.property_publication_declarations (property_id, accepted_at desc);

alter table public.property_publication_declarations enable row level security;
revoke all on public.property_publication_declarations from anon, authenticated;

create policy "property_publication_declarations_select_managed_or_admin"
  on public.property_publication_declarations
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.can_manage_property(property_id, auth.uid())
    or public.is_admin(auth.uid())
  );

create policy "property_publication_declarations_insert_owner"
  on public.property_publication_declarations
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.can_manage_property(property_id, auth.uid())
  );

grant select, insert on public.property_publication_declarations to authenticated;
grant select on public.property_publication_declarations to service_role;
grant insert on public.property_publication_declarations to service_role;

-- 4. Enforce the declaration on the trusted draft -> published transition.
create or replace function public.enforce_property_status_transition()
returns trigger
security definer
set search_path = ''
language plpgsql
as $$
declare
  v_is_admin boolean;
  v_declaration_required boolean;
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
    select exists (
      select 1
      from public.property_publication_declarations d
      where d.property_id = old.id
        and d.user_id = auth.uid()
        and d.declaration_version = '2026-12-23-v1'
    ) into v_declaration_required;

    if not v_declaration_required then
      raise exception 'publication declaration required before publishing'
        using errcode = '22023';
    end if;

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

-- 5. Persisted agent CRM: clients, interactions and inspection bookings.
create table if not exists public.agent_clients (
  id uuid primary key default gen_random_uuid(),
  agent_user_id uuid not null references public.profiles (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 160),
  phone text check (phone is null or char_length(phone) <= 40),
  email text check (email is null or char_length(email) <= 254),
  stage text not null default 'leads' check (stage in ('leads', 'potential', 'active')),
  property_interest text check (property_interest is null or char_length(property_interest) <= 240),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agent_clients_agent_idx
  on public.agent_clients (agent_user_id, stage, updated_at desc);
create index if not exists agent_clients_agent_name_idx
  on public.agent_clients (agent_user_id, lower(full_name));

alter table public.agent_clients enable row level security;
revoke all on public.agent_clients from anon, authenticated;

create policy "agent_clients_owner_all"
  on public.agent_clients
  for all
  to authenticated
  using (agent_user_id = auth.uid() or public.is_admin(auth.uid()))
  with check (agent_user_id = auth.uid() or public.is_admin(auth.uid()));

grant select, insert, update, delete on public.agent_clients to authenticated;

create table if not exists public.agent_client_interactions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.agent_clients (id) on delete cascade,
  agent_user_id uuid not null references public.profiles (id) on delete cascade,
  interaction_type text not null default 'note' check (
    interaction_type in ('note', 'call', 'whatsapp', 'email', 'meeting', 'inspection')
  ),
  summary text not null check (char_length(trim(summary)) between 1 and 1000),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists agent_client_interactions_client_idx
  on public.agent_client_interactions (client_id, occurred_at desc);

alter table public.agent_client_interactions enable row level security;
revoke all on public.agent_client_interactions from anon, authenticated;

create policy "agent_client_interactions_owner_all"
  on public.agent_client_interactions
  for all
  to authenticated
  using (
    agent_user_id = auth.uid()
    and exists (
      select 1 from public.agent_clients c
      where c.id = agent_client_interactions.client_id
        and c.agent_user_id = auth.uid()
    )
  )
  with check (
    agent_user_id = auth.uid()
    and exists (
      select 1 from public.agent_clients c
      where c.id = agent_client_interactions.client_id
        and c.agent_user_id = auth.uid()
    )
  );

grant select, insert, update, delete on public.agent_client_interactions to authenticated;

create table if not exists public.inspection_bookings (
  id uuid primary key default gen_random_uuid(),
  agent_user_id uuid not null references public.profiles (id) on delete cascade,
  client_id uuid references public.agent_clients (id) on delete set null,
  property_id uuid references public.properties (id) on delete set null,
  client_name text not null check (char_length(trim(client_name)) between 1 and 160),
  property_label text check (property_label is null or char_length(property_label) <= 240),
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled')),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inspection_bookings_agent_schedule_idx
  on public.inspection_bookings (agent_user_id, scheduled_at);
create index if not exists inspection_bookings_status_idx
  on public.inspection_bookings (agent_user_id, status);

alter table public.inspection_bookings enable row level security;
revoke all on public.inspection_bookings from anon, authenticated;

create policy "inspection_bookings_owner_select"
  on public.inspection_bookings
  for select
  to authenticated
  using (agent_user_id = auth.uid() or public.is_admin(auth.uid()));

create policy "inspection_bookings_owner_insert"
  on public.inspection_bookings
  for insert
  to authenticated
  with check (
    agent_user_id = auth.uid()
    and (
      client_id is null
      or exists (
        select 1 from public.agent_clients c
        where c.id = inspection_bookings.client_id
          and c.agent_user_id = auth.uid()
      )
    )
    and (
      property_id is null
      or public.can_manage_property(property_id, auth.uid())
    )
  );

create policy "inspection_bookings_owner_update"
  on public.inspection_bookings
  for update
  to authenticated
  using (agent_user_id = auth.uid() or public.is_admin(auth.uid()))
  with check (
    public.is_admin(auth.uid())
    or (
      agent_user_id = auth.uid()
      and (
        client_id is null
        or exists (
          select 1 from public.agent_clients c
          where c.id = inspection_bookings.client_id
            and c.agent_user_id = auth.uid()
        )
      )
      and (
        property_id is null
        or public.can_manage_property(property_id, auth.uid())
      )
    )
  );

create policy "inspection_bookings_owner_delete"
  on public.inspection_bookings
  for delete
  to authenticated
  using (agent_user_id = auth.uid() or public.is_admin(auth.uid()));

grant select, insert, update, delete on public.inspection_bookings to authenticated;

create trigger agent_clients_set_updated_at
  before update on public.agent_clients
  for each row
  execute function public.set_updated_at();

create trigger inspection_bookings_set_updated_at
  before update on public.inspection_bookings
  for each row
  execute function public.set_updated_at();
