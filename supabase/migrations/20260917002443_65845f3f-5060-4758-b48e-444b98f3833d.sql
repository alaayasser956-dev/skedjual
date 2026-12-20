ALTER TABLE public.services ADD COLUMN IF NOT EXISTS locations jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS location_name text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS location_address text;

DROP FUNCTION IF EXISTS public.get_active_services_for_business(uuid);

CREATE FUNCTION public.get_active_services_for_business(p_business_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  description text,
  duration_minutes integer,
  price_cents integer,
  slot_interval_minutes integer,
  slot_capacity integer,
  staff_members jsonb,
  locations jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name, description, duration_minutes, price_cents,
         slot_interval_minutes, slot_capacity,
         COALESCE(
           (SELECT jsonb_agg(jsonb_build_object(
              'id', m->>'id',
              'name', m->>'name',
              'image_url', m->>'image_url',
              'has_own_schedule', m->'has_own_schedule',
              'working_hours', m->'working_hours'
            ))
            FROM jsonb_array_elements(COALESCE(s.staff_members, '[]'::jsonb)) AS m),
           '[]'::jsonb
         ) AS staff_members,
         COALESCE(s.locations, '[]'::jsonb) AS locations
  FROM public.services s
  WHERE s.user_id = p_business_id
    AND s.is_active = true
  ORDER BY s.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_services_for_business(uuid) TO anon, authenticated;