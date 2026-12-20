
-- Fix empty currencies
UPDATE public.profiles SET currency = 'USD' WHERE currency IS NULL OR currency = '';

-- Drop and recreate the RPCs so we can change return columns
DROP FUNCTION IF EXISTS public.get_business_by_slug(text);
DROP FUNCTION IF EXISTS public.get_business_by_id(uuid);

CREATE OR REPLACE FUNCTION public.get_business_by_slug(p_slug text)
 RETURNS TABLE(id uuid, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, google_review_url text, location_address text, google_maps_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled, google_review_url,
         location_address, google_maps_url
  FROM public.profiles WHERE slug = p_slug LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_by_id(p_id uuid)
 RETURNS TABLE(id uuid, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, google_review_url text, location_address text, google_maps_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled, google_review_url,
         location_address, google_maps_url
  FROM public.profiles WHERE id = p_id LIMIT 1;
$function$;
