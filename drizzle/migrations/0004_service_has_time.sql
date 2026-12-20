ALTER TABLE public.services ADD COLUMN IF NOT EXISTS has_time boolean NOT NULL DEFAULT true;
DROP FUNCTION IF EXISTS public.get_active_services_for_business(uuid);
CREATE FUNCTION public.get_active_services_for_business(p_business_id uuid)
RETURNS TABLE(id uuid, name text, description text, duration_minutes integer, price_cents integer, slot_interval_minutes integer, slot_capacity integer, staff_members jsonb, locations jsonb, location_id uuid, category_id uuid, working_hours jsonb, has_duration boolean, has_schedule boolean, has_time boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT s.id, s.name, s.description, s.duration_minutes, s.price_cents,
         s.slot_interval_minutes, s.slot_capacity, s.staff_members, s.locations,
         s.location_id, s.category_id, s.working_hours, s.has_duration, s.has_schedule, s.has_time
  FROM public.services s
  WHERE s.user_id = p_business_id AND s.is_active = true
  ORDER BY s.created_at ASC
$$;
GRANT EXECUTE ON FUNCTION public.get_active_services_for_business(uuid) TO anon, authenticated;