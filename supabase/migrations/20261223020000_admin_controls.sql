-- Platform admin: the switches set per business become real limits, the last admin can't be removed,
-- and admin actions are recorded. Also stops creating plan rows: Skedjual has no Free or Pro plan.

BEGIN;

-- ===== Per-business switches =====
-- A switch that was never set counts as on, as in the app.
CREATE OR REPLACE FUNCTION public.business_feature_on(_owner uuid, _key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT p.features ->> _key FROM public.profiles p WHERE p.id = _owner), 'true') <> 'false';
$$;
REVOKE ALL ON FUNCTION public.business_feature_on(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.business_feature_on(uuid, text) TO service_role;

-- Whether the business the caller works in has any of these switches on. Platform admins are never limited.
CREATE OR REPLACE FUNCTION public.my_business_has(_keys text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin'::public.app_role) OR EXISTS (
    SELECT 1 FROM unnest(_keys) k
    WHERE public.business_feature_on(
      coalesce(
        (SELECT t.owner_id FROM public.team_members t WHERE t.member_id = auth.uid() LIMIT 1),
        (SELECT e.user_id FROM public.employees e WHERE e.member_id = auth.uid() LIMIT 1),
        auth.uid()),
      k)
  );
$$;

-- With "Multiple locations" off a business keeps the locations it has, and can add one only if it has none.
CREATE OR REPLACE FUNCTION public.can_add_location(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.my_business_has(ARRAY['multi_location_enabled'])
      OR NOT EXISTS (SELECT 1 FROM public.locations l WHERE l.user_id = _owner);
$$;
REVOKE ALL ON FUNCTION public.my_business_has(text[]), public.can_add_location(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_business_has(text[]), public.can_add_location(uuid) TO authenticated, service_role;

-- Bookings off: the business can't add or change bookings by hand. Bookings made on a public page by
-- someone signed in to another business are not affected.
CREATE POLICY "Bookings switch: add" ON public.bookings AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.is_business_member(user_id) OR (SELECT public.my_business_has(ARRAY['bookings_enabled'])));
CREATE POLICY "Bookings switch: edit" ON public.bookings AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['bookings_enabled'])));
CREATE POLICY "Bookings switch: delete" ON public.bookings AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['bookings_enabled'])));

-- Clients off: the client list is closed. The booking form still finds and adds the client it books for.
CREATE POLICY "Clients switch: read" ON public.imported_clients AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['clients_enabled', 'bookings_enabled'])));
CREATE POLICY "Clients switch: add" ON public.imported_clients AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.my_business_has(ARRAY['clients_enabled', 'bookings_enabled'])));
CREATE POLICY "Clients switch: edit" ON public.imported_clients AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['clients_enabled'])));
CREATE POLICY "Clients switch: delete" ON public.imported_clients AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['clients_enabled'])));

-- Services off: services, locations and categories can be read but not changed.
CREATE POLICY "Services switch: add" ON public.services AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: edit" ON public.services AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: delete" ON public.services AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: add" ON public.locations AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.my_business_has(ARRAY['services_enabled'])) AND public.can_add_location(user_id));
CREATE POLICY "Services switch: edit" ON public.locations AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: delete" ON public.locations AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: add" ON public.service_categories AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: edit" ON public.service_categories AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['services_enabled'])));
CREATE POLICY "Services switch: delete" ON public.service_categories AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT public.my_business_has(ARRAY['services_enabled'])));

-- QR check-in off: same function as in team_access_limits, plus the switch.
CREATE OR REPLACE FUNCTION public.check_in_booking(p_booking_id uuid, p_token text)
RETURNS TABLE(id uuid, customer_name text, customer_email text, starts_at timestamptz, duration_minutes integer, booking_code text, already_completed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE b public.bookings%ROWTYPE;
BEGIN
  SELECT * INTO b FROM public.bookings bk WHERE bk.id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.user_id IS DISTINCT FROM public.team_section_owner(ARRAY['scan','bookings'])
     OR NOT public.is_active_account(b.user_id) OR NOT public.is_active_account(auth.uid()) THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.my_business_has(ARRAY['qr_enabled']) THEN
    RAISE EXCEPTION 'QR check-in is turned off for this business' USING ERRCODE = '42501';
  END IF;
  IF b.confirmation_token IS DISTINCT FROM p_token THEN
    RAISE EXCEPTION 'Invalid QR code' USING ERRCODE = '22023';
  END IF;
  IF NOT public.team_booking_in_scope(b.location_id, b.service_id, b.staff_id) THEN
    RAISE EXCEPTION 'This booking is outside your access' USING ERRCODE = '42501';
  END IF;
  IF b.status <> 'completed' THEN
    UPDATE public.bookings bk SET status = 'completed' WHERE bk.id = b.id;
  END IF;
  RETURN QUERY SELECT b.id, b.customer_name, b.customer_email, b.starts_at, b.duration_minutes, b.booking_code, b.status = 'completed';
END;
$$;

-- The owner's own choice about automatic reminders gets its own key, so it can't undo the admin's switch.
UPDATE public.profiles
SET features = (features - 'email_reminders_enabled') || '{"reminders_off_by_owner": true}'::jsonb
WHERE features ->> 'email_reminders_enabled' = 'false';

CREATE OR REPLACE FUNCTION public.protect_profile_account_status()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
 defaults constant jsonb := '{"qr_enabled": true, "clients_enabled": true, "bookings_enabled": true, "services_enabled": true}';
BEGIN
 IF current_setting('role', true) IN ('anon', 'authenticated') AND NOT public.has_role(auth.uid(), 'admin') THEN
  -- A Settings page opened before this change still saves its reminder choice under the admin's key.
  IF TG_OP = 'UPDATE' AND NEW.features -> 'email_reminders_enabled' IS DISTINCT FROM OLD.features -> 'email_reminders_enabled' THEN
   NEW.features := (NEW.features - 'email_reminders_enabled')
     || CASE WHEN OLD.features ? 'email_reminders_enabled' THEN jsonb_build_object('email_reminders_enabled', OLD.features -> 'email_reminders_enabled') ELSE '{}'::jsonb END
     || CASE WHEN NEW.features ? 'email_reminders_enabled' THEN jsonb_build_object('reminders_off_by_owner', NEW.features ->> 'email_reminders_enabled' = 'false') ELSE '{}'::jsonb END;
  END IF;
  IF TG_OP = 'INSERT' THEN
   IF NEW.approval_status IS DISTINCT FROM 'pending' OR NEW.is_active IS DISTINCT FROM true
      OR NEW.business_module IS DISTINCT FROM 'standard' OR NEW.lead_form_enabled IS DISTINCT FROM false
      OR (NEW.features - 'reminders_off_by_owner') IS DISTINCT FROM defaults THEN
    RAISE EXCEPTION 'Only platform administrators can set account approval, activation, module, lead form or features' USING ERRCODE = '42501';
   END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.business_module IS DISTINCT FROM OLD.business_module OR NEW.lead_form_enabled IS DISTINCT FROM OLD.lead_form_enabled
     OR (NEW.features - 'reminders_off_by_owner') IS DISTINCT FROM (OLD.features - 'reminders_off_by_owner') THEN
   RAISE EXCEPTION 'Only platform administrators can change account approval, activation, module, lead form or features' USING ERRCODE = '42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$function$;

-- ===== Admins =====
CREATE OR REPLACE FUNCTION public.keep_one_admin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.role = 'admin' AND (TG_OP = 'DELETE' OR NEW.role <> 'admin' OR NEW.user_id <> OLD.user_id) THEN
    PERFORM pg_advisory_xact_lock(hashtext('skedjual_keep_one_admin'));
    IF NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.role = 'admin' AND r.id <> OLD.id) THEN
      RAISE EXCEPTION 'There must always be at least one admin.' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.keep_one_admin() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS keep_one_admin ON public.user_roles;
CREATE TRIGGER keep_one_admin BEFORE UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.keep_one_admin();

-- What admins did, and to which account. No foreign keys: the record outlives the accounts it names.
CREATE TABLE IF NOT EXISTS public.admin_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  admin_id uuid NOT NULL,
  admin_email text NOT NULL,
  action text NOT NULL,
  target_id uuid,
  target_name text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS admin_activity_created_idx ON public.admin_activity (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_activity_target_idx ON public.admin_activity (target_id, created_at DESC);
ALTER TABLE public.admin_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_activity FROM anon, authenticated;
GRANT SELECT ON public.admin_activity TO authenticated;
GRANT SELECT, INSERT ON public.admin_activity TO service_role;
CREATE POLICY "Admins read admin activity" ON public.admin_activity FOR SELECT TO authenticated
  USING ((SELECT public.has_role(auth.uid(), 'admin'::public.app_role)));

-- Which business an email was sent for, so a failed one can be traced.
ALTER TABLE public.email_send_log ADD COLUMN IF NOT EXISTS business_id uuid;
CREATE INDEX IF NOT EXISTS email_send_log_status_created_idx ON public.email_send_log (status, created_at DESC);

-- One row per account with the numbers the admin pages show. business_id is set for a team or instructor login.
CREATE OR REPLACE FUNCTION public.admin_account_summary()
RETURNS TABLE(id uuid, email text, business_name text, full_name text, slug text, logo_url text, approval_status text,
  is_active boolean, business_module text, lead_form_enabled boolean, features jsonb, created_at timestamptz,
  is_admin boolean, business_id uuid, team_count bigint, service_count bigint, client_count bigint,
  booking_count bigint, bookings_30d bigint, upcoming_count bigint, last_booking_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH logins AS (
    SELECT t.member_id AS login, t.owner_id AS owner FROM public.team_members t
    UNION
    SELECT e.member_id, e.user_id FROM public.employees e WHERE e.member_id IS NOT NULL
  ), bk AS (
    SELECT b.user_id, count(*) AS total, count(*) FILTER (WHERE b.created_at > now() - interval '30 days') AS recent,
      count(*) FILTER (WHERE b.starts_at > now() AND b.status IN ('pending', 'confirmed')) AS upcoming, max(b.created_at) AS latest
    FROM public.bookings b GROUP BY b.user_id
  )
  SELECT p.id, p.email::text, p.business_name::text, p.full_name::text, p.slug::text, p.logo_url::text, p.approval_status::text,
    p.is_active, p.business_module::text, p.lead_form_enabled, p.features, p.created_at,
    EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'admin'),
    (SELECT l.owner FROM logins l WHERE l.login = p.id LIMIT 1),
    (SELECT count(*) FROM logins l WHERE l.owner = p.id),
    (SELECT count(*) FROM public.services s WHERE s.user_id = p.id AND s.is_active),
    (SELECT count(*) FROM public.imported_clients c WHERE c.user_id = p.id),
    coalesce(bk.total, 0), coalesce(bk.recent, 0), coalesce(bk.upcoming, 0), bk.latest
  FROM public.profiles p LEFT JOIN bk ON bk.user_id = p.id
  ORDER BY p.created_at DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_account_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_account_summary() TO authenticated;

-- ===== No more plans =====
-- The subscriptions table is no longer read or written; it stays until its old rows are not needed.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  biz text;
BEGIN
  biz := COALESCE(NEW.raw_user_meta_data->>'business_name', '');
  INSERT INTO public.profiles (id, email, business_name, full_name, slug)
  VALUES (
    NEW.id,
    NEW.email,
    biz,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    public.generate_unique_slug(COALESCE(NULLIF(biz, ''), split_part(NEW.email, '@', 1)))
  );
  RETURN NEW;
END;
$$;

COMMIT;
