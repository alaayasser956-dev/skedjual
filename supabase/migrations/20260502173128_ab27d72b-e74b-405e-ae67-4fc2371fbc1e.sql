
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS whatsapp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_phone_number_id text,
  ADD COLUMN IF NOT EXISTS whatsapp_access_token text,
  ADD COLUMN IF NOT EXISTS whatsapp_verify_token text,
  ADD COLUMN IF NOT EXISTS whatsapp_display_number text;

ALTER TABLE public.chat_sessions
  ADD COLUMN IF NOT EXISTS wa_phone text;

CREATE INDEX IF NOT EXISTS idx_chat_sessions_wa_lookup
  ON public.chat_sessions (user_id, channel, wa_phone)
  WHERE channel = 'whatsapp';

CREATE INDEX IF NOT EXISTS idx_profiles_wa_phone_number_id
  ON public.profiles (whatsapp_phone_number_id)
  WHERE whatsapp_phone_number_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.get_business_by_id(uuid);
DROP FUNCTION IF EXISTS public.get_business_by_slug(text);

CREATE FUNCTION public.get_business_by_id(p_id uuid)
 RETURNS TABLE(id uuid, email text, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, whatsapp_enabled boolean, whatsapp_display_number text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, email, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled,
         whatsapp_enabled, whatsapp_display_number
  FROM public.profiles
  WHERE id = p_id
  LIMIT 1;
$function$;

CREATE FUNCTION public.get_business_by_slug(p_slug text)
 RETURNS TABLE(id uuid, email text, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, whatsapp_enabled boolean, whatsapp_display_number text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT id, email, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled,
         whatsapp_enabled, whatsapp_display_number
  FROM public.profiles
  WHERE slug = p_slug
  LIMIT 1;
$function$;
