CREATE TABLE IF NOT EXISTS public.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  maps_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.locations TO authenticated;
GRANT ALL ON public.locations TO service_role;

ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own locations" ON public.locations
  FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins view all locations" ON public.locations
  FOR SELECT TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER set_locations_updated_at
  BEFORE UPDATE ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS locations_user_id_idx ON public.locations(user_id);

ALTER TABLE public.services ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;

-- Migrate existing per-service JSONB locations into the new table
DO $$
DECLARE
  rec record;
  loc jsonb;
  new_id uuid;
BEGIN
  FOR rec IN SELECT id, user_id, locations FROM public.services WHERE jsonb_typeof(locations) = 'array' AND jsonb_array_length(locations) > 0 LOOP
    loc := rec.locations->0;
    SELECT l.id INTO new_id FROM public.locations l
      WHERE l.user_id = rec.user_id AND l.name = coalesce(loc->>'name', 'Location') LIMIT 1;
    IF new_id IS NULL THEN
      INSERT INTO public.locations (user_id, name, address, maps_url)
      VALUES (rec.user_id, coalesce(nullif(loc->>'name',''), 'Location'), nullif(loc->>'address',''), nullif(loc->>'maps_url',''))
      RETURNING id INTO new_id;
    END IF;
    UPDATE public.services SET location_id = new_id WHERE id = rec.id;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.get_locations_for_business(p_business_id uuid)
RETURNS TABLE(id uuid, name text, address text, maps_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT l.id, l.name, l.address, l.maps_url
  FROM public.locations l
  WHERE l.user_id = p_business_id
  ORDER BY l.created_at ASC
$$;

GRANT EXECUTE ON FUNCTION public.get_locations_for_business(uuid) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_active_services_for_business(uuid);

CREATE OR REPLACE FUNCTION public.get_active_services_for_business(p_business_id uuid)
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
  location_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id, s.name, s.description, s.duration_minutes, s.price_cents,
         s.slot_interval_minutes, s.slot_capacity, s.staff_members, s.locations, s.location_id
  FROM public.services s
  WHERE s.user_id = p_business_id AND s.is_active = true
  ORDER BY s.created_at ASC
$$;

GRANT EXECUTE ON FUNCTION public.get_active_services_for_business(uuid) TO anon, authenticated;