-- Published, approved property media is visible to both signed-out visitors
-- and signed-in users. The bucket remains private and its policy checks the
-- linked database records on every download.
DROP POLICY IF EXISTS property_media_public_read ON storage.objects;
CREATE POLICY property_media_public_read
  ON storage.objects FOR SELECT TO anon, authenticated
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
