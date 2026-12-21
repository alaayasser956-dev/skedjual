-- Stop double bookings and use each business's own time zone.
--
-- 1. Public bookings are checked by the database when they are saved, under a
--    per-business lock, so two visitors can no longer take the same last place.
--    A booking blocks every slot it overlaps (not just its exact start time),
--    and when a staff member is chosen only that person's bookings count.
-- 2. Each business has a time zone (Africa/Cairo when not set) that the public
--    booking page uses to build its times.

-- ---------------------------------------------------------------------------
-- Time zone
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_valid_timezone(p_tz text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'public'
AS $$
BEGIN
  IF p_tz IS NULL THEN
    RETURN true;
  END IF;
  PERFORM now() AT TIME ZONE p_tz;
  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_timezone_valid;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_timezone_valid CHECK (public.is_valid_timezone(timezone));

CREATE OR REPLACE FUNCTION public.business_timezone(p_business_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(nullif(btrim(p.timezone), ''), 'Africa/Cairo')
  FROM public.profiles p
  WHERE p.id = p_business_id;
$$;

-- Public read used by the booking page; only approved, active businesses.
CREATE OR REPLACE FUNCTION public.get_business_timezone(p_business_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT coalesce(nullif(btrim(p.timezone), ''), 'Africa/Cairo')
  FROM public.profiles p
  WHERE p.id = p_business_id AND p.approval_status = 'approved' AND p.is_active = true;
$$;

REVOKE ALL ON FUNCTION public.business_timezone(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_business_timezone(uuid) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Busy times for the booking page (times only, no customer details)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_busy_blocks(p_business_id uuid, p_from timestamptz, p_to timestamptz)
RETURNS TABLE(starts_at timestamptz, duration_minutes integer, staff_id text, service_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT b.starts_at, greatest(coalesce(b.duration_minutes, 1), 1), b.staff_id, b.service_id
  FROM public.bookings b
  JOIN public.profiles p ON p.id = b.user_id
  WHERE b.user_id = p_business_id
    AND p.approval_status = 'approved' AND p.is_active = true
    AND p_to > p_from AND p_to - p_from <= interval '93 days'
    AND b.status <> 'cancelled'
    AND b.class_session_id IS NULL
    AND b.starts_at < p_to
    AND b.starts_at + make_interval(mins => greatest(coalesce(b.duration_minutes, 1), 1)) > p_from;
$$;

REVOKE ALL ON FUNCTION public.get_busy_blocks(uuid, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_busy_blocks(uuid, timestamptz, timestamptz) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Capacity check
-- ---------------------------------------------------------------------------

-- Most bookings running at the same moment anywhere inside [p_start, p_end).
-- With a staff id only that person's bookings count; without one, all of the
-- business's bookings count (the same rule the booking page shows).
CREATE OR REPLACE FUNCTION public.booking_peak_load(
  p_business_id uuid, p_staff_id text, p_start timestamptz, p_end timestamptz, p_exclude uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH rel AS (
    SELECT b.starts_at AS s,
           b.starts_at + make_interval(mins => greatest(coalesce(b.duration_minutes, 1), 1)) AS e
    FROM public.bookings b
    WHERE b.user_id = p_business_id
      AND b.status <> 'cancelled'
      AND b.class_session_id IS NULL
      AND (p_exclude IS NULL OR b.id <> p_exclude)
      AND (p_staff_id IS NULL OR b.staff_id = p_staff_id)
      AND b.starts_at < p_end
      AND b.starts_at + make_interval(mins => greatest(coalesce(b.duration_minutes, 1), 1)) > p_start
  ), pts AS (
    SELECT p_start AS p
    UNION
    SELECT s FROM rel WHERE s > p_start
  )
  SELECT coalesce(max((SELECT count(*) FROM rel WHERE rel.s <= pts.p AND rel.e > pts.p)), 0)::integer
  FROM pts;
$$;

REVOKE ALL ON FUNCTION public.booking_peak_load(uuid, text, timestamptz, timestamptz, uuid) FROM PUBLIC, anon, authenticated;

-- Runs for bookings made from the public booking page (anon, or a signed-in
-- visitor who is not part of the business). Owners, team members, admins and
-- server jobs keep the freedom to add bookings by hand.
CREATE OR REPLACE FUNCTION public.guard_public_booking_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_role text := coalesce(auth.role(), '');
  v_uid uuid := auth.uid();
  v_svc public.services%ROWTYPE;
  v_cap integer;
  v_tz text;
  v_local_day date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_taken integer;
BEGIN
  IF NEW.class_session_id IS NOT NULL OR NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;
  IF v_role NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF v_uid IS NOT NULL AND (
       v_uid = NEW.user_id
       OR public.is_business_member(NEW.user_id)
       OR public.has_role(v_uid, 'admin'::public.app_role)
     ) THEN
    RETURN NEW;
  END IF;

  IF NEW.service_id IS NULL THEN
    RAISE EXCEPTION 'Please choose a service.' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_svc FROM public.services WHERE id = NEW.service_id AND user_id = NEW.user_id;
  IF NOT FOUND OR NOT v_svc.is_active THEN
    RAISE EXCEPTION 'This service is no longer available.' USING ERRCODE = 'P0001';
  END IF;

  -- The person chosen must be one of the service's staff; services without
  -- staff never carry a staff id (so they cannot dodge the business-wide count).
  IF jsonb_array_length(coalesce(v_svc.staff_members, '[]'::jsonb)) > 0 THEN
    IF NEW.staff_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_svc.staff_members) m WHERE m->>'id' = NEW.staff_id
    ) THEN
      RAISE EXCEPTION 'Please choose who you would like to book with.' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    NEW.staff_id := NULL;
    NEW.staff_name := NULL;
  END IF;

  IF v_svc.has_schedule = false THEN
    RETURN NEW;
  END IF;

  NEW.duration_minutes := v_svc.duration_minutes;
  SELECT coalesce(v_svc.slot_capacity, p.slot_capacity, 1) INTO v_cap
  FROM public.profiles p WHERE p.id = NEW.user_id;
  v_cap := coalesce(v_cap, 1);

  -- One booking at a time per business, so two visitors can't both take the last place.
  PERFORM pg_advisory_xact_lock(hashtextextended('booking-capacity:' || NEW.user_id::text, 0));

  IF v_svc.has_time = false THEN
    v_tz := public.business_timezone(NEW.user_id);
    v_local_day := (NEW.starts_at AT TIME ZONE v_tz)::date;
    v_day_start := v_local_day::timestamp AT TIME ZONE v_tz;
    v_day_end := (v_local_day + 1)::timestamp AT TIME ZONE v_tz;
    SELECT count(*) INTO v_taken
    FROM public.bookings b
    WHERE b.user_id = NEW.user_id
      AND b.service_id = NEW.service_id
      AND b.status <> 'cancelled'
      AND b.starts_at >= v_day_start AND b.starts_at < v_day_end;
    IF v_taken >= v_cap THEN
      RAISE EXCEPTION 'SLOT_FULL: This day is fully booked. Please pick another date.' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF public.booking_peak_load(
         NEW.user_id, NEW.staff_id, NEW.starts_at,
         NEW.starts_at + make_interval(mins => greatest(coalesce(NEW.duration_minutes, 1), 1))
       ) >= v_cap THEN
      RAISE EXCEPTION 'SLOT_FULL: This time was just booked. Please pick another time.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_public_booking_capacity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_capacity_guard ON public.bookings;
CREATE TRIGGER bookings_capacity_guard
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_public_booking_capacity();
