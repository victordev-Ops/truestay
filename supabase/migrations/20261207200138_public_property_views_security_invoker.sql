-- Make public property feed views respect the requesting role's privileges and RLS.
ALTER VIEW public.public_profiles SET (security_invoker = true);
ALTER VIEW public.public_properties SET (security_invoker = true);
ALTER VIEW public.public_property_media SET (security_invoker = true);
ALTER VIEW public.public_property_amenities SET (security_invoker = true);

-- Do not expose profile-role lookup data through the public profile view yet.
REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;

-- Only expose read-only public listing projections.
REVOKE ALL ON public.public_properties, public.public_property_media, public.public_property_amenities
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_properties, public.public_property_media, public.public_property_amenities
  TO anon, authenticated;

-- Column-level grants keep the underlying tables from becoming broad public APIs.
GRANT SELECT (
  id, slug, title, description, purpose, property_type, price_minor, currency,
  bedrooms, bathrooms, toilets, state, city, area, published_at, created_at, status
) ON public.properties TO anon;
GRANT SELECT (property_id, status, created_at)
  ON public.property_authorizations TO anon;
GRANT SELECT (
  id, property_id, storage_path, media_type, mime_type, width, height,
  position, alt_text, status
) ON public.property_media TO anon;
GRANT SELECT (property_id, amenity_id)
  ON public.property_amenities TO anon;

-- Anonymous reads are limited to published properties and their approved public data.
DROP POLICY IF EXISTS properties_public_published_read ON public.properties;
CREATE POLICY properties_public_published_read
  ON public.properties FOR SELECT TO anon
  USING (status = 'published'::public.property_status);

DROP POLICY IF EXISTS property_authorizations_public_published_read ON public.property_authorizations;
CREATE POLICY property_authorizations_public_published_read
  ON public.property_authorizations FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = property_authorizations.property_id
        AND p.status = 'published'::public.property_status
    )
  );

DROP POLICY IF EXISTS property_media_public_approved_read ON public.property_media;
CREATE POLICY property_media_public_approved_read
  ON public.property_media FOR SELECT TO anon
  USING (
    status = 'approved'::public.media_status
    AND EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = property_media.property_id
        AND p.status = 'published'::public.property_status
    )
  );

DROP POLICY IF EXISTS property_amenities_public_published_read ON public.property_amenities;
CREATE POLICY property_amenities_public_published_read
  ON public.property_amenities FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = property_amenities.property_id
        AND p.status = 'published'::public.property_status
    )
  );

-- Private property-media objects are downloadable only when the linked media is approved
-- and its property is published. The bucket remains private.
DROP POLICY IF EXISTS property_media_public_read ON storage.objects;
CREATE POLICY property_media_public_read
  ON storage.objects FOR SELECT TO anon
  USING (
    bucket_id = 'property-media'
    AND EXISTS (
      SELECT 1
      FROM public.property_media pm
      JOIN public.properties p ON p.id = pm.property_id
      WHERE pm.storage_path = storage.objects.name
        AND pm.status = 'approved'::public.media_status
        AND p.status = 'published'::public.property_status
    )
  );

-- Trigger functions are invoked by their triggers; they need not be public RPCs.
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO service_role;
