-- Allow landlords to view unpublished properties linked to ownership parties
-- they own (for example drafts created by an agent on their behalf).

begin;

alter policy "properties_select_published_or_managed"
  on public.properties
  to authenticated
  using (
    status = 'published'
    or created_by_user_id = (select auth.uid())
    or public.owns_property(id, (select auth.uid()))
    or public.is_active_representative(id, (select auth.uid()))
    or public.is_admin((select auth.uid()))
  );

commit;
