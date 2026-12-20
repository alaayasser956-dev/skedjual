
-- 1. Profile flags
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_booking_codes boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS email_branding_enabled boolean NOT NULL DEFAULT false;

-- 2. Booking code column
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS booking_code text;

-- 3. Generator function
CREATE OR REPLACE FUNCTION public.generate_booking_code()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i int;
  attempts int := 0;
BEGIN
  LOOP
    candidate := 'BK-';
    FOR i IN 1..5 LOOP
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.bookings WHERE booking_code = candidate);
    attempts := attempts + 1;
    IF attempts > 20 THEN
      candidate := 'BK-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
      EXIT;
    END IF;
  END LOOP;
  RETURN candidate;
END;
$$;

-- 4. Trigger
CREATE OR REPLACE FUNCTION public.set_booking_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.booking_code IS NULL OR NEW.booking_code = '' THEN
    NEW.booking_code := public.generate_booking_code();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_set_code ON public.bookings;
CREATE TRIGGER bookings_set_code
BEFORE INSERT ON public.bookings
FOR EACH ROW
EXECUTE FUNCTION public.set_booking_code();

-- 5. Backfill
UPDATE public.bookings
SET booking_code = public.generate_booking_code()
WHERE booking_code IS NULL;

-- 6. Unique index
CREATE UNIQUE INDEX IF NOT EXISTS bookings_booking_code_key ON public.bookings(booking_code);

-- 7. Recreate public business lookups with new fields
DROP FUNCTION IF EXISTS public.get_business_by_slug(text);
DROP FUNCTION IF EXISTS public.get_business_by_id(uuid);

CREATE OR REPLACE FUNCTION public.get_business_by_slug(p_slug text)
 RETURNS TABLE(id uuid, email text, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = public
AS $function$
  SELECT id, email, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled
  FROM public.profiles
  WHERE slug = p_slug
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_by_id(p_id uuid)
 RETURNS TABLE(id uuid, email text, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path = public
AS $function$
  SELECT id, email, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled
  FROM public.profiles
  WHERE id = p_id
  LIMIT 1;
$function$;
