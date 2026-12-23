-- Skedjual Salon: one visit with several services, each with its own person, one after the other.
-- A visit is one `bookings` row per service sharing `visit_id`, so calendars, access limits and staff
-- load keep working per person. Only adds things: nothing existing is removed or rewritten.

BEGIN;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_business_module_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_business_module_check CHECK (business_module IN ('standard', 'studios', 'salon'));

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS visit_id uuid;
COMMENT ON COLUMN public.bookings.visit_id IS 'Salon visit this service belongs to. Rows sharing it are one visit; the earliest is the one emailed and shown on the ticket.';
CREATE INDEX IF NOT EXISTS bookings_visit_idx ON public.bookings (visit_id) WHERE visit_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_salon_business(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _owner AND p.business_module = 'salon' AND p.approval_status = 'approved' AND p.is_active);
$$;

-- ===== Planning =====
-- Fits the services in the given order from p_start. p_items: [{"service_id", "staff_id"?, "minutes"?}].
-- Returns one entry per service, or NULL when someone is missing, closed or busy. "Anyone" prefers the person
-- already with the client, then whoever can do most of the visit, then whoever has the emptiest day.
CREATE OR REPLACE FUNCTION public.salon_plan(p_owner uuid, p_items jsonb, p_start timestamptz, p_exclude uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tz text := public.business_timezone(p_owner);
  v_day date := (p_start AT TIME ZONE v_tz)::date;
  v_day_start timestamptz := v_day::timestamp AT TIME ZONE v_tz;
  v_day_end timestamptz := (v_day + 1)::timestamp AT TIME ZONE v_tz;
  v_dow text := extract(dow FROM v_day)::int::text;
  v_at timestamptz := p_start;
  v_end timestamptz;
  v_minutes integer;
  v_cap integer;
  v_item jsonb;
  v_svc public.services%ROWTYPE;
  v_ids uuid[];
  v_prev text;
  v_pick record;
  v_out jsonb := '[]'::jsonb;
BEGIN
  SELECT array_agg((i ->> 'service_id')::uuid) INTO v_ids FROM jsonb_array_elements(p_items) i;
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_svc FROM public.services s WHERE s.id = (v_item ->> 'service_id')::uuid AND s.user_id = p_owner;
    IF NOT FOUND THEN RETURN NULL; END IF;
    v_minutes := greatest(5, least(480, coalesce((v_item ->> 'minutes')::integer, v_svc.duration_minutes, 30)));
    v_end := v_at + make_interval(mins => v_minutes);
    SELECT greatest(coalesce(v_svc.slot_capacity, p.slot_capacity, 1), 1) INTO v_cap FROM public.profiles p WHERE p.id = p_owner;

    IF jsonb_array_length(coalesce(v_svc.staff_members, '[]'::jsonb)) = 0 THEN
      -- Nobody is assigned to this service, so only its own bookings limit it.
      IF NOT public.salon_open(v_svc.working_hours, v_dow, v_day_start, v_at, v_end, v_tz) OR (
        SELECT count(*) FROM public.bookings b
        WHERE b.user_id = p_owner AND b.service_id = v_svc.id AND b.status <> 'cancelled' AND (p_exclude IS NULL OR b.visit_id IS DISTINCT FROM p_exclude)
          AND b.starts_at < v_end AND b.starts_at + make_interval(mins => greatest(b.duration_minutes, 1)) > v_at
      ) >= v_cap THEN RETURN NULL; END IF;
      v_out := v_out || jsonb_build_object('service_id', v_svc.id, 'name', v_svc.name, 'staff_id', NULL, 'staff_name', NULL,
        'starts_at', v_at, 'minutes', v_minutes);
    ELSE
      SELECT e.id::text AS id, e.name INTO v_pick
      FROM public.employees e
      WHERE e.user_id = p_owner AND e.is_active
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_svc.staff_members) m WHERE m ->> 'id' = e.id::text)
        AND (nullif(v_item ->> 'staff_id', '') IS NULL OR e.id::text = v_item ->> 'staff_id')
        AND public.salon_open(CASE WHEN e.has_own_schedule AND e.working_hours IS NOT NULL THEN e.working_hours ELSE v_svc.working_hours END,
          v_dow, v_day_start, v_at, v_end, v_tz)
        AND public.salon_staff_load(p_owner, e.id::text, v_at, v_end, p_exclude) < v_cap
      ORDER BY (e.id::text IS NOT DISTINCT FROM v_prev) DESC,
        (SELECT count(*) FROM public.services o WHERE o.id = ANY (v_ids)
           AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(o.staff_members, '[]'::jsonb)) m WHERE m ->> 'id' = e.id::text)) DESC,
        (SELECT count(*) FROM public.bookings b WHERE b.user_id = p_owner AND b.staff_id = e.id::text AND b.status <> 'cancelled'
           AND b.starts_at >= v_day_start AND b.starts_at < v_day_end),
        e.name, e.id
      LIMIT 1;
      IF NOT FOUND THEN RETURN NULL; END IF;
      v_prev := v_pick.id;
      v_out := v_out || jsonb_build_object('service_id', v_svc.id, 'name', v_svc.name, 'staff_id', v_pick.id, 'staff_name', v_pick.name,
        'starts_at', v_at, 'minutes', v_minutes);
    END IF;
    v_at := v_end;
  END LOOP;
  RETURN v_out;
END;
$$;

-- Whether [p_from, p_to) falls inside that weekday's hours. Closing at 00:00 means the end of the day.
CREATE OR REPLACE FUNCTION public.salon_open(p_hours jsonb, p_dow text, p_day_start timestamptz, p_from timestamptz, p_to timestamptz, p_tz text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce((d ->> 'enabled')::boolean, false)
    AND p_from >= ((p_day_start AT TIME ZONE p_tz) + (d ->> 'open')::time) AT TIME ZONE p_tz
    AND p_to <= ((p_day_start AT TIME ZONE p_tz) + CASE WHEN (d ->> 'close')::time = '00:00' THEN interval '1 day' ELSE ((d ->> 'close')::time)::interval END) AT TIME ZONE p_tz
  FROM (SELECT p_hours -> p_dow AS d) x;
$$;

-- Most clients that person has at once during [p_from, p_to), leaving out the visit being changed.
CREATE OR REPLACE FUNCTION public.salon_staff_load(p_owner uuid, p_staff text, p_from timestamptz, p_to timestamptz, p_exclude uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH rel AS (
    SELECT b.starts_at AS s, b.starts_at + make_interval(mins => greatest(b.duration_minutes, 1)) AS e
    FROM public.bookings b
    WHERE b.user_id = p_owner AND b.staff_id = p_staff AND b.status <> 'cancelled' AND (p_exclude IS NULL OR b.visit_id IS DISTINCT FROM p_exclude)
      AND b.starts_at < p_to AND b.starts_at + make_interval(mins => greatest(b.duration_minutes, 1)) > p_from
  )
  SELECT coalesce(max((SELECT count(*) FROM rel r WHERE r.s <= p.at AND r.e > p.at)), 0)::integer
  FROM (SELECT p_from AS at UNION SELECT s FROM rel WHERE s > p_from) p;
$$;

-- What a visitor sent, checked: 1 to 8 different services that can be booked, all at one location. Lengths are never taken from a visitor.
CREATE OR REPLACE FUNCTION public.salon_public_items(p_owner uuid, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count integer; v_found integer; v_places integer; v_items jsonb;
BEGIN
  IF NOT public.is_salon_business(p_owner) OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 8 THEN
    RAISE EXCEPTION 'Please choose your services again.' USING ERRCODE = 'P0001';
  END IF;
  SELECT count(DISTINCT i ->> 'service_id'), jsonb_agg(jsonb_build_object('service_id', i ->> 'service_id', 'staff_id', i ->> 'staff_id') ORDER BY n)
    INTO v_count, v_items FROM jsonb_array_elements(p_items) WITH ORDINALITY x(i, n);
  SELECT count(*), count(DISTINCT s.location_id) INTO v_found, v_places FROM public.services s
    WHERE s.user_id = p_owner AND s.is_active AND s.id::text IN (SELECT i ->> 'service_id' FROM jsonb_array_elements(v_items) i);
  IF v_count <> jsonb_array_length(v_items) OR v_found <> v_count THEN
    RAISE EXCEPTION 'One of these services is no longer available. Please choose again.' USING ERRCODE = 'P0001';
  END IF;
  IF v_places > 1 THEN RAISE EXCEPTION 'Please choose services at one location.' USING ERRCODE = 'P0001'; END IF;
  RETURN v_items;
END;
$$;

-- Start times on a day when the whole visit fits, with who does what. With p_search > 0 it moves on to the first
-- later day that has a time, up to that many days, so a visitor never lands on an empty day.
CREATE OR REPLACE FUNCTION public.salon_visit_times(p_business_id uuid, p_items jsonb, p_day date, p_search integer DEFAULT 0)
RETURNS TABLE(starts_at timestamptz, ends_at timestamptz, plan jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_items jsonb := public.salon_public_items(p_business_id, p_items);
  v_tz text := public.business_timezone(p_business_id);
  v_step integer;
  v_open time;
  v_at timestamptz;
  v_last timestamptz;
  v_day date;
  v_plan jsonb;
  v_found boolean := false;
  v_today date := (now() AT TIME ZONE v_tz)::date;
BEGIN
  IF p_day < v_today OR p_day > v_today + 92 THEN RETURN; END IF;
  SELECT greatest(5, min(coalesce(s.slot_interval_minutes, p.slot_interval_minutes, 30))) INTO v_step
  FROM public.services s JOIN public.profiles p ON p.id = s.user_id
  WHERE s.id::text IN (SELECT i ->> 'service_id' FROM jsonb_array_elements(v_items) i);

  FOR v_day IN SELECT p_day + n FROM generate_series(0, least(greatest(coalesce(p_search, 0), 0), 13)) n LOOP
    -- Count start times from when the first service can first be done that day.
    SELECT min((h.d ->> 'open')::time) INTO v_open FROM (
      SELECT CASE WHEN e.has_own_schedule AND e.working_hours IS NOT NULL THEN e.working_hours ELSE s.working_hours END -> (extract(dow FROM v_day)::int::text) AS d
      FROM public.services s
      LEFT JOIN public.employees e ON e.user_id = s.user_id AND e.is_active
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(s.staff_members, '[]'::jsonb)) m WHERE m ->> 'id' = e.id::text)
      WHERE s.id::text = v_items -> 0 ->> 'service_id'
    ) h WHERE (h.d ->> 'enabled')::boolean;
    CONTINUE WHEN v_open IS NULL;
    v_at := (v_day + v_open) AT TIME ZONE v_tz;
    v_last := (v_day + 1)::timestamp AT TIME ZONE v_tz;
    WHILE v_at < v_last LOOP
      IF v_at > now() THEN
        v_plan := public.salon_plan(p_business_id, v_items, v_at, NULL);
        IF v_plan IS NOT NULL THEN
          v_found := true;
          starts_at := v_at;
          ends_at := (v_plan -> -1 ->> 'starts_at')::timestamptz + make_interval(mins => (v_plan -> -1 ->> 'minutes')::integer);
          plan := v_plan;
          RETURN NEXT;
        END IF;
      END IF;
      v_at := v_at + make_interval(mins => v_step);
    END LOOP;
    EXIT WHEN v_found;
  END LOOP;
END;
$$;

-- ===== Booking from the public page =====
CREATE OR REPLACE FUNCTION public.salon_book_visit(p_business_id uuid, p_items jsonb, p_starts_at timestamptz, p_name text, p_email text, p_phone text DEFAULT NULL, p_notes text DEFAULT NULL)
RETURNS TABLE(booking_id uuid, confirmation_token text, booking_code text, plan jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  v_items jsonb := public.salon_public_items(p_business_id, p_items);
  v_plan jsonb;
  v_line jsonb;
  v_visit uuid := gen_random_uuid();
  v_loc public.locations%ROWTYPE;
  v_first public.bookings%ROWTYPE;
  v_row public.bookings%ROWTYPE;
BEGIN
  IF p_starts_at IS NULL OR p_starts_at <= now() OR p_starts_at > now() + interval '93 days' THEN
    RAISE EXCEPTION 'SLOT_FULL: Please pick another time.' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(btrim(coalesce(p_name, ''))) NOT BETWEEN 1 AND 200 OR coalesce(p_email, '') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
     OR char_length(p_email) > 320 OR char_length(coalesce(p_phone, '')) > 40 OR char_length(coalesce(p_notes, '')) > 2000 THEN
    RAISE EXCEPTION 'Please check your name, email and phone.' USING ERRCODE = 'P0001';
  END IF;
  -- The same lock as single bookings, so two visitors can't both take the last place.
  PERFORM pg_advisory_xact_lock(hashtextextended('booking-capacity:' || p_business_id::text, 0));
  v_plan := public.salon_plan(p_business_id, v_items, p_starts_at, NULL);
  IF v_plan IS NULL THEN
    RAISE EXCEPTION 'SLOT_FULL: This time was just booked. Please pick another time.' USING ERRCODE = 'P0001';
  END IF;
  SELECT l.* INTO v_loc FROM public.locations l JOIN public.services s ON s.location_id = l.id
    WHERE s.id::text IN (SELECT i ->> 'service_id' FROM jsonb_array_elements(v_items) i) LIMIT 1;
  FOR v_line IN SELECT * FROM jsonb_array_elements(v_plan) LOOP
    INSERT INTO public.bookings (user_id, visit_id, service_id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, notes, status,
      staff_id, staff_name, location_id, location_name, location_address)
    VALUES (p_business_id, v_visit, (v_line ->> 'service_id')::uuid, btrim(p_name), btrim(p_email), nullif(btrim(p_phone), ''), (v_line ->> 'starts_at')::timestamptz,
      (v_line ->> 'minutes')::integer, nullif(btrim(p_notes), ''), 'pending', v_line ->> 'staff_id', v_line ->> 'staff_name',
      v_loc.id, v_loc.name, coalesce(v_loc.address, v_loc.maps_url))
    RETURNING * INTO v_row;
    IF v_first.id IS NULL THEN v_first := v_row; END IF;
  END LOOP;
  RETURN QUERY SELECT v_first.id, v_first.confirmation_token, v_first.booking_code, v_plan;
END;
$$;

-- ===== The salon's own bookings =====
-- Who is free for a visit the salon is entering by hand; NULL when it does not fit.
CREATE OR REPLACE FUNCTION public.salon_check_visit(p_items jsonb, p_starts_at timestamptz, p_visit_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.team_section_owner(ARRAY['bookings']);
BEGIN
  IF v_owner IS NULL OR NOT public.is_salon_business(v_owner) OR NOT public.is_active_account(auth.uid()) THEN
    RAISE EXCEPTION 'You don''t have access to bookings' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 12 THEN RETURN NULL; END IF;
  RETURN public.salon_plan(v_owner, p_items, p_starts_at, p_visit_id);
END;
$$;

-- Rows of a visit whatever the caller may see, to refuse changing a visit they only see part of.
CREATE OR REPLACE FUNCTION public.salon_visit_size(p_owner uuid, p_visit_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::integer FROM public.bookings b WHERE b.visit_id = p_visit_id AND b.user_id = p_owner AND p_owner = public.team_section_owner(ARRAY['bookings']);
$$;

-- Adds or changes a whole visit at once. Runs as the caller, so the access policies decide what they may write.
-- The salon may double book on purpose, so this does not refuse a busy time. Rows are reused in order, so the
-- client's ticket keeps working after services change.
CREATE OR REPLACE FUNCTION public.salon_save_visit(p_owner uuid, p_visit_id uuid, p_starts_at timestamptz, p_items jsonb, p_customer jsonb, p_status text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_visit uuid := coalesce(p_visit_id, gen_random_uuid());
  v_ids uuid[];
  v_moved boolean := false;
  v_item jsonb;
  v_n integer := 0;
  v_at timestamptz := p_starts_at;
  v_minutes integer;
  v_status public.booking_status;
  v_svc record;
  v_staff text;
  v_id uuid;
  v_first uuid;
BEGIN
  IF NOT public.is_salon_business(p_owner) THEN RAISE EXCEPTION 'Skedjual Salon is not on for this business' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 12 OR p_starts_at IS NULL THEN
    RAISE EXCEPTION 'Add at least one service and a time' USING ERRCODE = 'P0001';
  END IF;
  IF char_length(btrim(coalesce(p_customer ->> 'name', ''))) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Add the client''s name' USING ERRCODE = 'P0001'; END IF;
  IF p_visit_id IS NOT NULL THEN
    SELECT array_agg(b.id ORDER BY b.starts_at, b.created_at, b.id), min(b.starts_at) IS DISTINCT FROM p_starts_at INTO v_ids, v_moved
      FROM public.bookings b WHERE b.visit_id = p_visit_id AND b.user_id = p_owner;
    IF coalesce(cardinality(v_ids), 0) = 0 THEN RAISE EXCEPTION 'This visit is no longer here' USING ERRCODE = 'P0002'; END IF;
    IF cardinality(v_ids) <> public.salon_visit_size(p_owner, p_visit_id) THEN
      RAISE EXCEPTION 'Part of this visit is with someone else, so ask the front desk to change it' USING ERRCODE = '42501';
    END IF;
    SELECT b.status INTO v_status FROM public.bookings b WHERE b.id = v_ids[1];
  END IF;
  v_status := coalesce(nullif(p_status, '')::public.booking_status, v_status, 'confirmed');

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_n := v_n + 1;
    SELECT s.id, s.duration_minutes, l.id AS location_id, l.name AS location_name, coalesce(l.address, l.maps_url) AS location_address INTO v_svc
      FROM public.services s LEFT JOIN public.locations l ON l.id = s.location_id WHERE s.id = (v_item ->> 'service_id')::uuid AND s.user_id = p_owner;
    IF NOT FOUND THEN RAISE EXCEPTION 'One of these services is no longer available' USING ERRCODE = 'P0001'; END IF;
    v_staff := NULL;
    IF nullif(v_item ->> 'staff_id', '') IS NOT NULL THEN
      SELECT e.name INTO v_staff FROM public.employees e WHERE e.id::text = v_item ->> 'staff_id' AND e.user_id = p_owner;
      IF NOT FOUND THEN RAISE EXCEPTION 'That person is no longer on the team' USING ERRCODE = 'P0001'; END IF;
    END IF;
    v_minutes := greatest(5, least(480, coalesce((v_item ->> 'minutes')::integer, v_svc.duration_minutes, 30)));
    IF v_n <= coalesce(cardinality(v_ids), 0) THEN
      UPDATE public.bookings b SET service_id = v_svc.id, starts_at = v_at, duration_minutes = v_minutes, staff_id = nullif(v_item ->> 'staff_id', ''), staff_name = v_staff,
        customer_name = btrim(p_customer ->> 'name'), customer_email = coalesce(btrim(p_customer ->> 'email'), ''), customer_phone = nullif(btrim(p_customer ->> 'phone'), ''),
        client_ref = coalesce(nullif(p_customer ->> 'client_ref', '')::uuid, b.client_ref), notes = nullif(btrim(p_customer ->> 'notes'), ''), status = v_status,
        location_id = v_svc.location_id, location_name = v_svc.location_name, location_address = v_svc.location_address,
        reminder_sent_at = CASE WHEN v_moved THEN NULL ELSE b.reminder_sent_at END, reminder_confirmed_at = CASE WHEN v_moved THEN NULL ELSE b.reminder_confirmed_at END
      WHERE b.id = v_ids[v_n] RETURNING b.id INTO v_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'You can''t change this visit' USING ERRCODE = '42501'; END IF;
    ELSE
      INSERT INTO public.bookings (user_id, visit_id, service_id, starts_at, duration_minutes, staff_id, staff_name, customer_name, customer_email, customer_phone, client_ref, notes, status,
        location_id, location_name, location_address)
      VALUES (p_owner, v_visit, v_svc.id, v_at, v_minutes, nullif(v_item ->> 'staff_id', ''), v_staff, btrim(p_customer ->> 'name'), coalesce(btrim(p_customer ->> 'email'), ''),
        nullif(btrim(p_customer ->> 'phone'), ''), nullif(p_customer ->> 'client_ref', '')::uuid, nullif(btrim(p_customer ->> 'notes'), ''), v_status,
        v_svc.location_id, v_svc.location_name, v_svc.location_address)
      RETURNING id INTO v_id;
    END IF;
    v_first := coalesce(v_first, v_id);
    v_at := v_at + make_interval(mins => v_minutes);
  END LOOP;
  IF coalesce(cardinality(v_ids), 0) > v_n THEN
    DELETE FROM public.bookings b WHERE b.id = ANY (v_ids[v_n + 1 :]);
  END IF;
  RETURN v_first;
END;
$$;

-- Only the functions above, or the salon itself, may put rows into a visit.
CREATE POLICY "Visits come from the salon: visitors" ON public.bookings AS RESTRICTIVE FOR INSERT TO anon
  WITH CHECK (visit_id IS NULL);
CREATE POLICY "Visits come from the salon: signed in" ON public.bookings AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (visit_id IS NULL OR public.is_business_member(user_id));

-- A visit has already been checked as a whole, under the same lock.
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
  IF NEW.class_session_id IS NOT NULL OR NEW.visit_id IS NOT NULL OR NEW.status = 'cancelled' THEN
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

-- Checking in one ticket checks in the whole visit.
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
    UPDATE public.bookings bk SET status = 'completed'
      WHERE bk.id = b.id OR (b.visit_id IS NOT NULL AND bk.visit_id = b.visit_id AND bk.user_id = b.user_id AND bk.status IN ('pending', 'confirmed'));
  END IF;
  RETURN QUERY SELECT b.id, b.customer_name, b.customer_email, b.starts_at, b.duration_minutes, b.booking_code, b.status = 'completed';
END;
$$;

CREATE OR REPLACE FUNCTION public.get_salon_public_info(p_business_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT public.is_salon_business(p_business_id) $$;

REVOKE ALL ON FUNCTION public.salon_plan(uuid, jsonb, timestamptz, uuid), public.salon_open(jsonb, text, timestamptz, timestamptz, timestamptz, text),
  public.salon_staff_load(uuid, text, timestamptz, timestamptz, uuid), public.salon_public_items(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.salon_check_visit(jsonb, timestamptz, uuid), public.salon_visit_size(uuid, uuid),
  public.salon_save_visit(uuid, uuid, timestamptz, jsonb, jsonb, text), public.salon_visit_times(uuid, jsonb, date, integer),
  public.salon_book_visit(uuid, jsonb, timestamptz, text, text, text, text), public.get_salon_public_info(uuid), public.is_salon_business(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salon_check_visit(jsonb, timestamptz, uuid), public.salon_visit_size(uuid, uuid),
  public.salon_save_visit(uuid, uuid, timestamptz, jsonb, jsonb, text), public.is_salon_business(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.salon_visit_times(uuid, jsonb, date, integer), public.salon_book_visit(uuid, jsonb, timestamptz, text, text, text, text),
  public.get_salon_public_info(uuid) TO anon, authenticated, service_role;

COMMIT;
