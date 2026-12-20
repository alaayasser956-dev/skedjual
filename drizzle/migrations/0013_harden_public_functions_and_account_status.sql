
CREATE OR REPLACE FUNCTION public.resolve_booking_client()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_digits text;
  v_name text;
BEGIN
  IF NEW.client_ref IS NOT NULL THEN RETURN NEW; END IF;

  v_digits := nullif(regexp_replace(coalesce(NEW.customer_phone,''), '[^0-9]', '', 'g'), '');
  v_name := lower(btrim(coalesce(NEW.customer_name,'')));

  SELECT id INTO v_id FROM public.imported_clients
  WHERE user_id = NEW.user_id AND lower(email) = lower(btrim(NEW.customer_email))
  ORDER BY created_at LIMIT 1;

  IF v_id IS NULL AND v_digits IS NOT NULL AND length(v_digits) >= 7 THEN
    SELECT id INTO v_id FROM public.imported_clients
    WHERE user_id = NEW.user_id AND phone_digits = v_digits
    ORDER BY created_at LIMIT 1;
  END IF;

  IF v_id IS NULL AND v_name <> '' THEN
    SELECT id INTO v_id FROM public.imported_clients
    WHERE user_id = NEW.user_id AND name_key = v_name
    ORDER BY created_at LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.imported_clients (user_id, name, email, phone)
    VALUES (
      NEW.user_id,
      coalesce(nullif(btrim(NEW.customer_name), ''), split_part(NEW.customer_email, '@', 1)),
      lower(btrim(NEW.customer_email)),
      nullif(btrim(coalesce(NEW.customer_phone,'')), '')
    )
    RETURNING id INTO v_id;
  ELSIF auth.uid() IS NOT NULL AND (auth.uid() = NEW.user_id OR public.is_business_member(NEW.user_id)) THEN
    -- Only the business itself (or its team) may enrich a saved client record.
    UPDATE public.imported_clients
    SET phone = coalesce(phone, nullif(btrim(coalesce(NEW.customer_phone,'')), '')),
        updated_at = now()
    WHERE id = v_id;
  END IF;

  NEW.client_ref := v_id;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_by_id(p_id uuid)
RETURNS TABLE(id uuid, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, google_review_url text, location_address text, google_maps_url text, booking_theme text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled, google_review_url,
         location_address, google_maps_url, booking_theme
  FROM public.profiles
  WHERE id = p_id AND approval_status = 'approved' AND is_active = true
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_business_by_slug(p_slug text)
RETURNS TABLE(id uuid, business_name text, logo_url text, currency text, slug text, working_hours jsonb, slot_interval_minutes integer, slot_capacity integer, brand_color text, show_booking_codes boolean, email_branding_enabled boolean, google_review_url text, location_address text, google_maps_url text, booking_theme text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT id, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity,
         brand_color, show_booking_codes, email_branding_enabled, google_review_url,
         location_address, google_maps_url, booking_theme
  FROM public.profiles
  WHERE slug = p_slug AND approval_status = 'approved' AND is_active = true
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.get_locations_for_business(p_business_id uuid)
RETURNS TABLE(id uuid, name text, address text, maps_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT l.id, l.name, l.address, l.maps_url
  FROM public.locations l
  JOIN public.profiles p ON p.id = l.user_id
  WHERE l.user_id = p_business_id AND p.approval_status = 'approved' AND p.is_active = true
  ORDER BY l.created_at ASC
$function$;

CREATE OR REPLACE FUNCTION public.get_service_day_count(p_business_id uuid, p_service_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT count(*)::bigint FROM public.bookings b
  JOIN public.profiles p ON p.id = b.user_id
  WHERE b.user_id = p_business_id AND b.service_id = p_service_id
    AND p.approval_status = 'approved' AND p.is_active = true
    AND p_to > p_from AND p_to - p_from <= interval '93 days'
    AND b.status <> 'cancelled' AND b.starts_at >= p_from AND b.starts_at < p_to;
$function$;

CREATE OR REPLACE FUNCTION public.get_slot_counts(p_business_id uuid, p_from timestamp with time zone, p_to timestamp with time zone)
RETURNS TABLE(starts_at timestamp with time zone, taken_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT date_trunc('minute', b.starts_at) AS starts_at, count(*)::bigint AS taken_count
  FROM public.bookings b
  JOIN public.profiles p ON p.id = b.user_id
  WHERE b.user_id = p_business_id
    AND p.approval_status = 'approved' AND p.is_active = true
    AND p_to > p_from AND p_to - p_from <= interval '93 days'
    AND b.status <> 'cancelled'
    AND b.starts_at >= p_from
    AND b.starts_at < p_to
  GROUP BY 1;
$function$;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_active_account(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT coalesce((SELECT is_active FROM public.profiles WHERE id = _uid), false)
$function$;
REVOKE EXECUTE ON FUNCTION public.is_active_account(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_account(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users view own bookings" ON public.bookings;
CREATE POLICY "Users view own bookings" ON public.bookings FOR SELECT TO authenticated
  USING (auth.uid() = user_id AND public.is_active_account(auth.uid()));

DROP POLICY IF EXISTS "Users update own bookings" ON public.bookings;
CREATE POLICY "Users update own bookings" ON public.bookings FOR UPDATE TO authenticated
  USING (auth.uid() = user_id AND public.is_active_account(auth.uid()));

DROP POLICY IF EXISTS "Users delete own bookings" ON public.bookings;
CREATE POLICY "Users delete own bookings" ON public.bookings FOR DELETE TO authenticated
  USING (auth.uid() = user_id AND public.is_active_account(auth.uid()));
