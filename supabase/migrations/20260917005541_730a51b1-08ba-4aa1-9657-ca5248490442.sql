ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS booking_theme text NOT NULL DEFAULT 'system';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_booking_theme_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_booking_theme_check CHECK (booking_theme IN ('light','dark','system'));

DROP FUNCTION IF EXISTS public.get_business_by_id(uuid);
DROP FUNCTION IF EXISTS public.get_business_by_slug(text);

CREATE OR REPLACE FUNCTION public.get_business_by_id(p_id uuid)
 RETURNS TABLE(id uuid, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, google_review_url text, location_address text, google_maps_url text, booking_theme text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled, google_review_url,
         location_address, google_maps_url, booking_theme
  FROM public.profiles WHERE id = p_id LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_by_slug(p_slug text)
 RETURNS TABLE(id uuid, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, google_review_url text, location_address text, google_maps_url text, booking_theme text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled, google_review_url,
         location_address, google_maps_url, booking_theme
  FROM public.profiles WHERE slug = p_slug LIMIT 1;
$function$;