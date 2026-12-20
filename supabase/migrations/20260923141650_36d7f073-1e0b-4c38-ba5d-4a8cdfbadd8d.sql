ALTER TABLE public.services
ADD COLUMN IF NOT EXISTS working_hours jsonb;

UPDATE public.services AS s
SET working_hours = COALESCE(
  s.working_hours,
  p.working_hours,
  '{"0":{"enabled":false,"open":"09:00","close":"17:00"},"1":{"enabled":true,"open":"09:00","close":"17:00"},"2":{"enabled":true,"open":"09:00","close":"17:00"},"3":{"enabled":true,"open":"09:00","close":"17:00"},"4":{"enabled":true,"open":"09:00","close":"17:00"},"5":{"enabled":true,"open":"09:00","close":"17:00"},"6":{"enabled":false,"open":"09:00","close":"17:00"}}'::jsonb
)
FROM public.profiles AS p
WHERE p.id = s.user_id
  AND s.working_hours IS NULL;

UPDATE public.services
SET working_hours = '{"0":{"enabled":false,"open":"09:00","close":"17:00"},"1":{"enabled":true,"open":"09:00","close":"17:00"},"2":{"enabled":true,"open":"09:00","close":"17:00"},"3":{"enabled":true,"open":"09:00","close":"17:00"},"4":{"enabled":true,"open":"09:00","close":"17:00"},"5":{"enabled":true,"open":"09:00","close":"17:00"},"6":{"enabled":false,"open":"09:00","close":"17:00"}}'::jsonb
WHERE working_hours IS NULL;

ALTER TABLE public.services
ALTER COLUMN working_hours SET DEFAULT '{"0":{"enabled":false,"open":"09:00","close":"17:00"},"1":{"enabled":true,"open":"09:00","close":"17:00"},"2":{"enabled":true,"open":"09:00","close":"17:00"},"3":{"enabled":true,"open":"09:00","close":"17:00"},"4":{"enabled":true,"open":"09:00","close":"17:00"},"5":{"enabled":true,"open":"09:00","close":"17:00"},"6":{"enabled":false,"open":"09:00","close":"17:00"}}'::jsonb,
ALTER COLUMN working_hours SET NOT NULL;

DROP FUNCTION IF EXISTS public.get_active_services_for_business(uuid);

CREATE FUNCTION public.get_active_services_for_business(p_business_id uuid)
RETURNS TABLE(
  id uuid,
  name text,
  description text,
  duration_minutes integer,
  price_cents integer,
  slot_interval_minutes integer,
  slot_capacity integer,
  staff_members jsonb,
  locations jsonb,
  location_id uuid,
  category_id uuid,
  working_hours jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    s.id,
    s.name,
    s.description,
    s.duration_minutes,
    s.price_cents,
    s.slot_interval_minutes,
    s.slot_capacity,
    s.staff_members,
    s.locations,
    s.location_id,
    s.category_id,
    s.working_hours
  FROM public.services AS s
  JOIN public.profiles AS p ON p.id = s.user_id
  WHERE s.user_id = p_business_id
    AND s.is_active = true
    AND p.is_active = true
    AND p.approval_status = 'approved'
  ORDER BY s.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_active_services_for_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_services_for_business(uuid) TO anon, authenticated, service_role;