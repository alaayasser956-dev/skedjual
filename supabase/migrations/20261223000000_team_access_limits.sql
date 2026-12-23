-- Team accounts: enforce the sections and locations an owner picked, in the database.
-- Until now every policy asked only "is this person on the team?", so hidden menu items were the only limit.

BEGIN;

-- ===== Columns =====
ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS own_bookings_only boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invite_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invited_at timestamptz;
ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_own_only_custom;
ALTER TABLE public.team_members ADD CONSTRAINT team_members_own_only_custom CHECK (NOT own_bookings_only OR access = 'custom');
CREATE UNIQUE INDEX IF NOT EXISTS team_members_employee_id_key ON public.team_members (employee_id);
COMMENT ON COLUMN public.team_members.employee_id IS 'The employee (bookable person) this login belongs to, if any.';
COMMENT ON COLUMN public.team_members.own_bookings_only IS 'Sees only bookings assigned to employee_id.';

-- Link a login to the employee with the same email, when exactly one matches.
UPDATE public.team_members t SET employee_id = m.employee_id
FROM (
  SELECT t2.id AS team_id, (array_agg(e.id))[1] AS employee_id
  FROM public.team_members t2
  JOIN public.employees e ON e.user_id = t2.owner_id AND e.member_id IS NULL AND lower(btrim(e.email)) = lower(btrim(t2.email))
  GROUP BY t2.id HAVING count(*) = 1
) m
WHERE m.team_id = t.id AND t.employee_id IS NULL;

-- Who added a client, so someone limited to one location still sees a client they just added.
ALTER TABLE public.imported_clients ADD COLUMN IF NOT EXISTS created_by uuid;
ALTER TABLE public.imported_clients ALTER COLUMN created_by SET DEFAULT auth.uid();

-- Invitations: only the server reads these.
CREATE TABLE IF NOT EXISTS public.team_invites (
  member_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.team_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_invites FROM anon, authenticated;
GRANT ALL ON public.team_invites TO service_role;

-- ===== Helpers =====
-- The business the caller may work with in any of these sections: their own id for an owner,
-- the owner's id for a team account with one of the sections, otherwise NULL.
CREATE OR REPLACE FUNCTION public.team_section_owner(_sections text[])
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM public.team_members WHERE member_id = auth.uid()) THEN auth.uid()
    ELSE (
      SELECT t.owner_id FROM public.team_members t
      WHERE t.member_id = auth.uid()
        AND (t.access = 'full' OR EXISTS (SELECT 1 FROM unnest(_sections) s WHERE t.permissions ->> s = 'true'))
    )
  END;
$$;

-- Locations the caller is limited to; NULL means every location.
CREATE OR REPLACE FUNCTION public.team_location_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.location_ids FROM public.team_members t
  WHERE t.member_id = auth.uid() AND t.access = 'custom' AND cardinality(t.location_ids) > 0;
$$;

-- For someone who sees only their own bookings: their employee id ('none' when not linked). NULL otherwise.
CREATE OR REPLACE FUNCTION public.team_own_staff_id()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(t.employee_id::text, 'none') FROM public.team_members t
  WHERE t.member_id = auth.uid() AND t.access = 'custom' AND t.own_bookings_only;
$$;

CREATE OR REPLACE FUNCTION public.team_is_unscoped()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.team_location_ids() IS NULL AND public.team_own_staff_id() IS NULL;
$$;

-- A booking without a location counts as its service's location; with neither, only people without a location limit see it.
CREATE OR REPLACE FUNCTION public.team_booking_in_scope(_location uuid, _service uuid, _staff text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (public.team_own_staff_id() IS NULL OR coalesce(_staff = public.team_own_staff_id(), false))
     AND (public.team_location_ids() IS NULL
       OR coalesce(coalesce(_location, (SELECT s.location_id FROM public.services s WHERE s.id = _service)) = ANY (public.team_location_ids()), false));
$$;

CREATE OR REPLACE FUNCTION public.team_sees_all_clients()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.team_is_unscoped() AND public.team_section_owner(ARRAY['clients']) IS NOT NULL;
$$;

-- Clients with at least one booking the caller may see.
CREATE OR REPLACE FUNCTION public.team_client_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT b.client_ref FROM public.bookings b
  WHERE b.user_id = public.team_section_owner(ARRAY['clients','bookings']) AND b.client_ref IS NOT NULL
    AND (public.team_is_unscoped() OR public.team_booking_in_scope(b.location_id, b.service_id, b.staff_id));
$$;

-- Finds an existing client by phone for a new booking, so a limited account does not add a duplicate.
CREATE OR REPLACE FUNCTION public.find_client_by_phone(p_owner uuid, p_phone text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id FROM public.imported_clients c
  WHERE c.user_id = p_owner AND p_owner = public.team_section_owner(ARRAY['clients','bookings'])
    AND length(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g')) >= 7
    AND c.phone_digits = regexp_replace(p_phone, '[^0-9]', '', 'g')
  ORDER BY c.created_at LIMIT 1;
$$;

-- Check-in by QR code. Someone with only "Scan QR" can complete the booking in front of them and read nothing else.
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

REVOKE ALL ON FUNCTION public.team_section_owner(text[]), public.team_location_ids(), public.team_own_staff_id(), public.team_is_unscoped(),
  public.team_booking_in_scope(uuid, uuid, text), public.team_sees_all_clients(), public.team_client_ids(),
  public.find_client_by_phone(uuid, text), public.check_in_booking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.team_section_owner(text[]), public.team_location_ids(), public.team_own_staff_id(), public.team_is_unscoped(),
  public.team_booking_in_scope(uuid, uuid, text), public.team_sees_all_clients(), public.team_client_ids(),
  public.find_client_by_phone(uuid, text), public.check_in_booking(uuid, text) TO authenticated, service_role;

-- ===== Bookings =====
DROP POLICY IF EXISTS "Team works with business bookings" ON public.bookings;
CREATE POLICY "Team reads bookings in scope" ON public.bookings FOR SELECT TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['overview','bookings','clients']))
    AND (SELECT public.is_active_account(auth.uid())) AND public.is_active_account(user_id)
    AND ((SELECT public.team_is_unscoped()) OR public.team_booking_in_scope(location_id, service_id, staff_id)));
CREATE POLICY "Team adds bookings in scope" ON public.bookings FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['bookings']))
    AND (SELECT public.is_active_account(auth.uid())) AND public.is_active_account(user_id)
    AND ((SELECT public.team_is_unscoped()) OR public.team_booking_in_scope(location_id, service_id, staff_id)));
CREATE POLICY "Team edits bookings in scope" ON public.bookings FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['bookings']))
    AND (SELECT public.is_active_account(auth.uid())) AND public.is_active_account(user_id)
    AND ((SELECT public.team_is_unscoped()) OR public.team_booking_in_scope(location_id, service_id, staff_id)))
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['bookings']))
    AND ((SELECT public.team_is_unscoped()) OR public.team_booking_in_scope(location_id, service_id, staff_id)));
CREATE POLICY "Team deletes bookings in scope" ON public.bookings FOR DELETE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['bookings']))
    AND (SELECT public.is_active_account(auth.uid())) AND public.is_active_account(user_id)
    AND ((SELECT public.team_is_unscoped()) OR public.team_booking_in_scope(location_id, service_id, staff_id)));

-- ===== Clients =====
DROP POLICY IF EXISTS "Team works with business clients" ON public.imported_clients;
CREATE POLICY "Team reads clients in scope" ON public.imported_clients FOR SELECT TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['clients','bookings']))
    AND ((SELECT public.team_sees_all_clients()) OR created_by = (SELECT auth.uid()) OR id IN (SELECT public.team_client_ids())));
CREATE POLICY "Team adds clients" ON public.imported_clients FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['clients','bookings'])));
CREATE POLICY "Team edits clients in scope" ON public.imported_clients FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['clients']))
    AND ((SELECT public.team_sees_all_clients()) OR created_by = (SELECT auth.uid()) OR id IN (SELECT public.team_client_ids())))
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['clients'])));
CREATE POLICY "Team deletes clients in scope" ON public.imported_clients FOR DELETE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['clients']))
    AND ((SELECT public.team_sees_all_clients()) OR created_by = (SELECT auth.uid()) OR id IN (SELECT public.team_client_ids())));

-- ===== Services, locations, categories, employees =====
-- Every page needs to read these; only people with "Locations & services" change them.
DROP POLICY IF EXISTS "Team works with business services" ON public.services;
CREATE POLICY "Team reads services" ON public.services FOR SELECT TO authenticated
  USING (public.is_business_member(user_id)
    AND ((SELECT public.team_location_ids()) IS NULL OR location_id IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[])));
CREATE POLICY "Team adds services" ON public.services FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[])));
CREATE POLICY "Team edits services" ON public.services FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[])))
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[])));
CREATE POLICY "Team deletes services" ON public.services FOR DELETE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[])));

DROP POLICY IF EXISTS "Team works with business locations" ON public.locations;
CREATE POLICY "Team reads locations" ON public.locations FOR SELECT TO authenticated
  USING (public.is_business_member(user_id)
    AND ((SELECT public.team_location_ids()) IS NULL OR id = ANY ((SELECT public.team_location_ids())::uuid[])));
CREATE POLICY "Team adds locations" ON public.locations FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services'])) AND (SELECT public.team_location_ids()) IS NULL);
CREATE POLICY "Team edits locations" ON public.locations FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR id = ANY ((SELECT public.team_location_ids())::uuid[])))
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services'])));
CREATE POLICY "Team deletes locations" ON public.locations FOR DELETE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services'])) AND (SELECT public.team_location_ids()) IS NULL);

DROP POLICY IF EXISTS "Team manages service categories" ON public.service_categories;
CREATE POLICY "Team reads service categories" ON public.service_categories FOR SELECT TO authenticated
  USING (public.is_business_member(user_id));
CREATE POLICY "Team adds service categories" ON public.service_categories FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR (cardinality(location_ids) > 0 AND location_ids <@ (SELECT public.team_location_ids())::uuid[])));
CREATE POLICY "Team edits service categories" ON public.service_categories FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR (cardinality(location_ids) > 0 AND location_ids <@ (SELECT public.team_location_ids())::uuid[])))
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR (cardinality(location_ids) > 0 AND location_ids <@ (SELECT public.team_location_ids())::uuid[])));
CREATE POLICY "Team deletes service categories" ON public.service_categories FOR DELETE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services']))
    AND ((SELECT public.team_location_ids()) IS NULL OR (cardinality(location_ids) > 0 AND location_ids <@ (SELECT public.team_location_ids())::uuid[])));

-- Employees work across locations, so a location-limited account may add one but not change or remove others.
DROP POLICY IF EXISTS "Team manages employees" ON public.employees;
CREATE POLICY "Team reads employees" ON public.employees FOR SELECT TO authenticated
  USING (public.is_business_member(user_id));
CREATE POLICY "Team adds employees" ON public.employees FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services'])));
CREATE POLICY "Team edits employees" ON public.employees FOR UPDATE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services'])) AND (SELECT public.team_location_ids()) IS NULL)
  WITH CHECK (user_id = (SELECT public.team_section_owner(ARRAY['services'])));
CREATE POLICY "Team deletes employees" ON public.employees FOR DELETE TO authenticated
  USING (user_id = (SELECT public.team_section_owner(ARRAY['services'])) AND (SELECT public.team_location_ids()) IS NULL);

-- ===== Skedjual Studios: classes are bookings, so they follow the Bookings section and the location limit =====
CREATE OR REPLACE FUNCTION public.is_studio_staff(_owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT public.is_studio_business(_owner) AND public.is_active_account(auth.uid())
   AND coalesce(_owner = public.team_section_owner(ARRAY['bookings']), false) AND public.team_own_staff_id() IS NULL
$$;

CREATE OR REPLACE FUNCTION public.can_manage_studio_session(_owner uuid, _instructor uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT public.is_studio_business(_owner) AND public.is_active_account(auth.uid()) AND (
   public.is_studio_staff(_owner)
   OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = _instructor AND e.user_id = _owner AND e.member_id = auth.uid() AND e.is_active = true)
 )
$$;

DROP POLICY IF EXISTS "Team location limit on classes" ON public.class_sessions;
CREATE POLICY "Team location limit on classes" ON public.class_sessions AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[]))
  WITH CHECK ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[]));
DROP POLICY IF EXISTS "Team location limit on rooms" ON public.studio_rooms;
CREATE POLICY "Team location limit on rooms" ON public.studio_rooms AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[]))
  WITH CHECK ((SELECT public.team_location_ids()) IS NULL OR location_id = ANY ((SELECT public.team_location_ids())::uuid[]));
DROP POLICY IF EXISTS "Team client limit on customer packages" ON public.customer_packages;
CREATE POLICY "Team client limit on customer packages" ON public.customer_packages AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.team_is_unscoped()) OR client_id IN (SELECT public.team_client_ids()));
DROP POLICY IF EXISTS "Team client limit on session ledger" ON public.session_ledger;
CREATE POLICY "Team client limit on session ledger" ON public.session_ledger AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.team_is_unscoped()) OR client_id IN (SELECT public.team_client_ids()));

-- The studio functions run with elevated rights, so the location limit is checked on the rows they write.
CREATE OR REPLACE FUNCTION public.guard_team_class_location()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_locations uuid[];
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'bookings' AND (to_jsonb(NEW) ->> 'class_session_id') IS NULL THEN RETURN NEW; END IF;
  v_locations := public.team_location_ids();
  IF v_locations IS NULL OR NEW.user_id IS DISTINCT FROM public.business_owner_id(auth.uid()) THEN RETURN NEW; END IF;
  IF NOT coalesce(NEW.location_id = ANY (v_locations), false)
     OR (TG_OP = 'UPDATE' AND NOT coalesce(OLD.location_id = ANY (v_locations), false)) THEN
    RAISE EXCEPTION 'This class is at a location outside your access' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_team_class_location() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bookings_team_class_location ON public.bookings;
CREATE TRIGGER bookings_team_class_location BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_team_class_location();
DROP TRIGGER IF EXISTS class_sessions_team_location ON public.class_sessions;
CREATE TRIGGER class_sessions_team_location BEFORE INSERT OR UPDATE ON public.class_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_team_class_location();

-- Commission totals cover every location, so only people without a location limit see them.
CREATE OR REPLACE FUNCTION public.studio_commission_report(p_owner uuid, p_from timestamp with time zone, p_to timestamp with time zone) RETURNS TABLE(month date, instructor_id uuid, instructor_name text, commission_type text, commission_value numeric, classes_taught bigint, attended_sessions bigint, paid_sessions bigint, session_value_cents bigint, commission_cents bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 WITH tz AS (SELECT coalesce(nullif(timezone, ''), 'UTC') AS z FROM public.profiles WHERE id = p_owner),
 allowed AS (
   SELECT e.* FROM public.employees e
   WHERE e.user_id = p_owner AND public.is_studio_business(p_owner) AND p_to > p_from AND p_to - p_from <= interval '400 days'
     AND ((public.is_studio_staff(p_owner) AND public.team_location_ids() IS NULL) OR e.member_id = auth.uid())
 ),
 rows AS (
   SELECT e.id AS instructor_id, e.name, e.commission_type, e.commission_value, cs.id AS session_id,
     date_trunc('month', cs.starts_at AT TIME ZONE (SELECT z FROM tz))::date AS month,
     b.id AS booking_id,
     (EXISTS (SELECT 1 FROM public.session_ledger l WHERE l.booking_id = b.id AND l.reason = 'attendance' AND l.reversed_at IS NULL) OR b.drop_in_paid) AS paid,
     CASE WHEN cp.sessions_total IS NOT NULL AND cp.sessions_total > 0 AND b.customer_package_id IS NOT NULL
          THEN (cp.price_cents / cp.sessions_total) ELSE cs.price_cents END AS value_cents
   FROM allowed e
   JOIN public.class_sessions cs ON cs.instructor_id = e.id AND cs.status = 'scheduled' AND cs.starts_at >= p_from AND cs.starts_at < p_to
   JOIN public.bookings b ON b.class_session_id = cs.id AND b.attendance = 'attended'
   LEFT JOIN public.customer_packages cp ON cp.id = b.customer_package_id
 )
 SELECT month, instructor_id, name, commission_type, commission_value,
   count(DISTINCT session_id) FILTER (WHERE paid),
   count(*), count(*) FILTER (WHERE paid),
   coalesce(sum(value_cents) FILTER (WHERE paid), 0)::bigint,
   CASE commission_type
     WHEN 'fixed' THEN round(count(DISTINCT session_id) FILTER (WHERE paid) * commission_value * 100)::bigint
     WHEN 'percent' THEN round(coalesce(sum(value_cents) FILTER (WHERE paid), 0) * commission_value / 100)::bigint
     ELSE 0::bigint END
 FROM rows GROUP BY month, instructor_id, name, commission_type, commission_value
 ORDER BY month, name
$$;

COMMIT;
