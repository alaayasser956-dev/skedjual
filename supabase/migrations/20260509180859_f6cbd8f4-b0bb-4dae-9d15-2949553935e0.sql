
-- 1. Profiles: remove broad public SELECT policy. Public booking page uses the SECURITY DEFINER RPC which we tighten below.
DROP POLICY IF EXISTS "Public views business profile" ON public.profiles;

-- 2. Subscriptions: remove client-side UPDATE. Tier changes must come from server-side payment flow.
DROP POLICY IF EXISTS "Users update own subscription" ON public.subscriptions;

-- 3. Tighten public RPCs to exclude email and whatsapp credentials.
DROP FUNCTION IF EXISTS public.get_business_by_id(uuid);
DROP FUNCTION IF EXISTS public.get_business_by_slug(text);

CREATE FUNCTION public.get_business_by_id(p_id uuid)
RETURNS TABLE(
  id uuid, business_name text, logo_url text, currency text, slug text,
  working_hours jsonb, slot_interval_minutes integer, slot_capacity integer,
  brand_color text, show_booking_codes boolean, email_branding_enabled boolean,
  whatsapp_enabled boolean, whatsapp_display_number text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled,
         whatsapp_enabled, whatsapp_display_number
  FROM public.profiles WHERE id = p_id LIMIT 1;
$$;

CREATE FUNCTION public.get_business_by_slug(p_slug text)
RETURNS TABLE(
  id uuid, business_name text, logo_url text, currency text, slug text,
  working_hours jsonb, slot_interval_minutes integer, slot_capacity integer,
  brand_color text, show_booking_codes boolean, email_branding_enabled boolean,
  whatsapp_enabled boolean, whatsapp_display_number text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled,
         whatsapp_enabled, whatsapp_display_number
  FROM public.profiles WHERE slug = p_slug LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_business_by_id(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_business_by_slug(text) TO anon, authenticated;

-- 4. Revoke EXECUTE on internal helpers from anon/authenticated.
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.generate_unique_slug(text) FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.set_booking_code() FROM anon, authenticated, public;
REVOKE EXECUTE ON FUNCTION public.generate_booking_code() FROM anon, authenticated, public;

-- 5. Storage: tighten the bucket — restrict file size and mime types.
UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/gif','image/svg+xml']
WHERE id = 'business-assets';

-- 6. Drop the duplicate public read policy.
DROP POLICY IF EXISTS "Public read business assets" ON storage.objects;
