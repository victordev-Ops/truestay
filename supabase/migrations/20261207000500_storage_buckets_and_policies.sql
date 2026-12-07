-- Storage buckets and object policies for the first implementation slice.
-- Identity documents and video hosting are intentionally deferred.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'avatars',
    'avatars',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'property-media',
    'property-media',
    false,
    10485760,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'property-authorization-evidence',
    'property-authorization-evidence',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  )
on conflict (id) do nothing;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "property_media_manager_read" on storage.objects;
create policy "property_media_manager_read"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'property-media'
    and public.can_manage_property(
      public.try_uuid((storage.foldername(name))[1]),
      auth.uid()
    )
  );

drop policy if exists "property_media_manager_insert" on storage.objects;
create policy "property_media_manager_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'property-media'
    and public.can_manage_property(
      public.try_uuid((storage.foldername(name))[1]),
      auth.uid()
    )
  );

drop policy if exists "property_media_manager_update" on storage.objects;
create policy "property_media_manager_update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'property-media'
    and public.can_manage_property(
      public.try_uuid((storage.foldername(name))[1]),
      auth.uid()
    )
  )
  with check (
    bucket_id = 'property-media'
    and public.can_manage_property(
      public.try_uuid((storage.foldername(name))[1]),
      auth.uid()
    )
  );

drop policy if exists "property_media_manager_delete" on storage.objects;
create policy "property_media_manager_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'property-media'
    and public.can_manage_property(
      public.try_uuid((storage.foldername(name))[1]),
      auth.uid()
    )
  );

drop policy if exists "authorization_evidence_related_read" on storage.objects;
create policy "authorization_evidence_related_read"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'property-authorization-evidence'
    and exists (
      select 1
      from public.property_authorizations pa
      where pa.id = public.try_uuid((storage.foldername(name))[1])
        and (
          pa.submitted_by = auth.uid()
          or pa.representative_user_id = auth.uid()
          or public.can_manage_property(pa.property_id, auth.uid())
          or public.is_admin(auth.uid())
        )
    )
  );

drop policy if exists "authorization_evidence_related_insert" on storage.objects;
create policy "authorization_evidence_related_insert"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'property-authorization-evidence'
    and exists (
      select 1
      from public.property_authorizations pa
      where pa.id = public.try_uuid((storage.foldername(name))[1])
        and (
          pa.submitted_by = auth.uid()
          or pa.representative_user_id = auth.uid()
          or public.can_manage_property(pa.property_id, auth.uid())
          or public.is_admin(auth.uid())
        )
    )
  );

drop policy if exists "authorization_evidence_related_delete" on storage.objects;
create policy "authorization_evidence_related_delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'property-authorization-evidence'
    and exists (
      select 1
      from public.property_authorizations pa
      where pa.id = public.try_uuid((storage.foldername(name))[1])
        and (
          pa.submitted_by = auth.uid()
          or public.is_admin(auth.uid())
        )
    )
  );
