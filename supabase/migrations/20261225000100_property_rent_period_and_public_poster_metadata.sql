-- TrueStay rent period and public poster metadata.

ALTER TABLE public.properties
  ADD COLUMN IF NOT EXISTS rent_period text NOT NULL DEFAULT 'monthly';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'properties_rent_period_check'
      AND conrelid = 'public.properties'::regclass
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_rent_period_check
      CHECK (rent_period IN ('monthly', 'yearly'));
  END IF;
END $$;

CREATE OR REPLACE VIEW public.public_properties
WITH (security_invoker = true) AS
SELECT
  p.id, p.slug, p.title, p.description, p.purpose, p.property_type,
  p.price_minor, p.currency, p.bedrooms, p.bathrooms, p.toilets,
  p.state, p.city, p.area, p.published_at, p.created_at,
  COALESCE(pa.status, 'unverified'::public.authorization_status)
    AS authorization_status,
  p.maintenance_fee_minor,
  p.rent_period,
  p.updated_at AS last_updated_at,
  CASE
    WHEN pr.primary_role::text = 'agent' THEN 'agent'
    WHEN pr.primary_role::text = 'landlord' THEN 'landlord'
    WHEN EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = p.created_by_user_id
        AND ur.role::text = 'agent'
    ) THEN 'agent'
    ELSE 'landlord'
  END AS poster_type
FROM public.properties p
LEFT JOIN public.profiles pr
  ON pr.id = p.created_by_user_id
LEFT JOIN LATERAL (
  SELECT pa1.status
  FROM public.property_authorizations pa1
  WHERE pa1.property_id = p.id
  ORDER BY pa1.created_at DESC
  LIMIT 1
) pa ON true
WHERE p.status = 'published'::public.property_status;
