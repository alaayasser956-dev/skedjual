-- Skedjual Studios: attendance counts however it is taken, instructor pay keeps its history and stays private,
-- instructors see their own clients and earnings, and four Studio switches per business.

BEGIN;

-- ===== Sessions: one place that takes a session off a package =====
-- Returns the package used, or NULL when the client has none that fits (they pay per class).
CREATE OR REPLACE FUNCTION public.studio_use_session(_booking uuid, _owner uuid, _client uuid, _package uuid, _at timestamptz, _reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_pkg record;
BEGIN
 UPDATE public.session_ledger SET reason = _reason
  WHERE booking_id = _booking AND reason IN ('attendance','no_show') AND reversed_at IS NULL
  RETURNING customer_package_id INTO v_pkg;
 IF FOUND THEN RETURN v_pkg.customer_package_id; END IF;
 IF _client IS NULL OR NOT public.business_feature_on(_owner, 'studio_packages_enabled') THEN RETURN NULL; END IF;
 SELECT * INTO v_pkg FROM public.customer_packages cp
  WHERE cp.user_id = _owner AND cp.client_id = _client AND cp.status = 'active'
    AND (cp.expires_at IS NULL OR cp.expires_at >= _at)
    AND (cp.sessions_total IS NULL OR cp.sessions_remaining > 0)
  ORDER BY (cp.id = _package) DESC NULLS LAST, (cp.sessions_total IS NULL), cp.expires_at NULLS LAST, cp.purchased_at
  LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, booking_id, delta, reason, created_by)
 VALUES (_owner, v_pkg.id, _client, _booking, CASE WHEN v_pkg.sessions_total IS NULL THEN 0 ELSE -1 END, _reason, auth.uid());
 RETURN v_pkg.id;
END;
$$;
REVOKE ALL ON FUNCTION public.studio_use_session(uuid, uuid, uuid, uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.studio_set_attendance(p_booking_id uuid, p_status text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE b record; s record; v_rules jsonb; v_need boolean; v_pkg uuid; v_cap integer; v_taken integer; v_new_status booking_status;
BEGIN
 IF p_status NOT IN ('booked','attended','absent','cancelled') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
 IF NOT FOUND OR b.class_session_id IS NULL THEN RAISE EXCEPTION 'booking_not_found' USING ERRCODE = 'P0002'; END IF;
 SELECT * INTO s FROM public.class_sessions WHERE id = b.class_session_id FOR UPDATE;
 IF NOT public.can_manage_studio_session(s.user_id, s.instructor_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;

 -- Instructors take attendance; taking someone out of a class, or putting them back, is for the studio.
 IF (p_status = 'cancelled' OR b.status = 'cancelled') AND NOT public.is_studio_staff(s.user_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;

 IF b.status = 'cancelled' AND p_status <> 'cancelled' THEN
  v_cap := public.studio_effective_capacity(s.id);
  SELECT count(*) INTO v_taken FROM public.bookings x WHERE x.class_session_id = s.id AND x.status <> 'cancelled';
  IF v_taken >= v_cap THEN RAISE EXCEPTION 'class_full' USING ERRCODE = '22023'; END IF;
 END IF;

 SELECT studio_rules INTO v_rules FROM public.profiles WHERE id = s.user_id;
 v_need := p_status = 'attended' OR (p_status = 'absent' AND coalesce((v_rules->>'no_show_deducts')::boolean, true));

 PERFORM set_config('app.studio_rpc', 'on', true);
 IF v_need THEN
  v_pkg := public.studio_use_session(b.id, s.user_id, b.client_ref, b.customer_package_id, s.starts_at, CASE WHEN p_status = 'attended' THEN 'attendance' ELSE 'no_show' END);
  IF v_pkg IS NOT NULL THEN UPDATE public.bookings SET customer_package_id = v_pkg WHERE id = b.id; END IF;
 ELSE
  PERFORM public.studio_reverse_deduction(b.id, auth.uid());
 END IF;

 v_new_status := CASE p_status
   WHEN 'cancelled' THEN 'cancelled'::booking_status
   WHEN 'attended' THEN 'completed'::booking_status
   ELSE CASE WHEN b.status IN ('cancelled','completed') THEN 'confirmed'::booking_status ELSE b.status END END;
 UPDATE public.bookings SET attendance = p_status, status = v_new_status WHERE id = b.id;
 PERFORM set_config('app.studio_rpc', '', true);
 RETURN p_status;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_guard_booking() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
 IF current_setting('role', true) IN ('anon','authenticated') AND coalesce(current_setting('app.studio_rpc', true), '') <> 'on' THEN
  IF TG_OP = 'INSERT' THEN
   IF NEW.class_session_id IS NOT NULL OR NEW.attendance IS NOT NULL OR NEW.customer_package_id IS NOT NULL THEN
    RAISE EXCEPTION 'Class bookings must be made through the studio timetable' USING ERRCODE = '42501';
   END IF;
  ELSIF NEW.class_session_id IS DISTINCT FROM OLD.class_session_id OR NEW.attendance IS DISTINCT FROM OLD.attendance
     OR NEW.customer_package_id IS DISTINCT FROM OLD.customer_package_id THEN
   RAISE EXCEPTION 'Use attendance controls to change class bookings' USING ERRCODE = '42501';
  END IF;
 END IF;
 -- Finishing a class booking any other way (ticket scan, "Mark done") is attendance too.
 IF TG_OP = 'UPDATE' AND NEW.class_session_id IS NOT NULL AND NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed'
    AND NEW.attendance IS DISTINCT FROM 'attended' THEN
  NEW.attendance := 'attended';
  NEW.customer_package_id := coalesce(public.studio_use_session(NEW.id, NEW.user_id, NEW.client_ref, NEW.customer_package_id, NEW.starts_at, 'attendance'), NEW.customer_package_id);
 END IF;
 IF TG_OP = 'UPDATE' AND NEW.class_session_id IS NOT NULL AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
  NEW.attendance := 'cancelled';
  PERFORM public.studio_reverse_deduction(NEW.id, auth.uid());
 END IF;
 RETURN NEW;
END;
$$;

-- "Everyone is here": marks whoever is still unmarked. Returns how many.
CREATE OR REPLACE FUNCTION public.studio_mark_all_attended(p_session_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record; r record; n integer := 0;
BEGIN
 SELECT * INTO s FROM public.class_sessions WHERE id = p_session_id;
 IF NOT FOUND OR NOT public.can_manage_studio_session(s.user_id, s.instructor_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 FOR r IN SELECT id FROM public.bookings WHERE class_session_id = s.id AND status <> 'cancelled' AND coalesce(attendance, 'booked') = 'booked' ORDER BY created_at LOOP
  PERFORM public.studio_set_attendance(r.id, 'attended');
  n := n + 1;
 END LOOP;
 RETURN n;
END;
$$;

-- ===== Packages =====
ALTER TABLE public.studio_packages ADD COLUMN IF NOT EXISTS visit_value_cents integer CHECK (visit_value_cents >= 0);
ALTER TABLE public.customer_packages ADD COLUMN IF NOT EXISTS visit_value_cents integer CHECK (visit_value_cents >= 0);
COMMENT ON COLUMN public.studio_packages.visit_value_cents IS 'Unlimited packages: what one visit is worth when an instructor earns a percentage.';

CREATE OR REPLACE FUNCTION public.studio_assign_package(p_client_id uuid, p_package_id uuid, p_purchased_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE p record; c record; v_id uuid; v_purchased timestamptz := coalesce(p_purchased_at, now());
BEGIN
 SELECT * INTO p FROM public.studio_packages WHERE id = p_package_id;
 IF NOT FOUND OR NOT public.is_studio_staff(p.user_id) OR NOT public.business_feature_on(p.user_id, 'studio_packages_enabled') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 SELECT * INTO c FROM public.imported_clients WHERE id = p_client_id AND user_id = p.user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'client_not_found' USING ERRCODE = 'P0002'; END IF;
 INSERT INTO public.customer_packages(user_id, client_id, package_id, name, sessions_total, sessions_remaining, price_cents, visit_value_cents, purchased_at, expires_at, created_by)
 VALUES (p.user_id, c.id, p.id, p.name, p.sessions_count, CASE WHEN p.sessions_count IS NULL THEN NULL ELSE 0 END, p.price_cents, p.visit_value_cents, v_purchased,
   coalesce(p_expires_at, CASE WHEN p.validity_days IS NULL THEN NULL ELSE v_purchased + make_interval(days => p.validity_days) END), auth.uid())
 RETURNING id INTO v_id;
 INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, delta, reason, note, created_by)
 VALUES (p.user_id, v_id, c.id, coalesce(p.sessions_count, 0), 'purchase', p.name, auth.uid());
 RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_adjust_sessions(p_customer_package_id uuid, p_delta integer, p_note text) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE cp record;
BEGIN
 SELECT * INTO cp FROM public.customer_packages WHERE id = p_customer_package_id FOR UPDATE;
 IF NOT FOUND OR NOT public.is_studio_staff(cp.user_id) OR NOT public.business_feature_on(cp.user_id, 'studio_packages_enabled') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 IF cp.sessions_total IS NULL THEN RAISE EXCEPTION 'unlimited_package' USING ERRCODE = '22023'; END IF;
 IF p_delta = 0 OR abs(p_delta) > 1000 THEN RAISE EXCEPTION 'invalid_amount' USING ERRCODE = '22023'; END IF;
 IF char_length(btrim(coalesce(p_note, ''))) < 2 OR char_length(p_note) > 500 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
 IF coalesce(cp.sessions_remaining, 0) + p_delta < 0 THEN RAISE EXCEPTION 'balance_negative' USING ERRCODE = '22023'; END IF;
 INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, delta, reason, note, created_by)
 VALUES (cp.user_id, cp.id, cp.client_id, p_delta, 'manual', btrim(p_note), auth.uid());
 RETURN coalesce(cp.sessions_remaining, 0) + p_delta;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_book_class(p_session_id uuid, p_name text, p_email text, p_phone text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_client_id uuid DEFAULT NULL::uuid) RETURNS TABLE(booking_id uuid, confirmation_token text, booking_code text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
 s record; v_cap integer; v_taken integer; v_staff boolean := false; v_rules jsonb;
 v_name text; v_email text; v_phone text; v_instr text; v_loc record; v_row record;
BEGIN
 SELECT * INTO s FROM public.class_sessions WHERE id = p_session_id FOR UPDATE;
 IF NOT FOUND OR s.status <> 'scheduled' OR NOT public.is_studio_business(s.user_id) THEN
  RAISE EXCEPTION 'class_not_found' USING ERRCODE = 'P0002';
 END IF;
 IF auth.uid() IS NOT NULL THEN v_staff := public.is_studio_staff(s.user_id); END IF;
 IF s.starts_at <= now() AND NOT v_staff THEN RAISE EXCEPTION 'class_started' USING ERRCODE = '22023'; END IF;

 IF p_client_id IS NOT NULL THEN
  IF NOT v_staff THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  SELECT name, email, phone INTO v_name, v_email, v_phone FROM public.imported_clients WHERE id = p_client_id AND user_id = s.user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'client_not_found' USING ERRCODE = 'P0002'; END IF;
  v_email := coalesce(nullif(btrim(v_email), ''), 'no-email@skedjual.local');
 ELSE
  v_name := btrim(coalesce(p_name, '')); v_email := lower(btrim(coalesce(p_email, ''))); v_phone := nullif(btrim(coalesce(p_phone, '')), '');
 END IF;
 IF char_length(v_name) < 1 OR char_length(v_name) > 200 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = '22023'; END IF;
 IF char_length(v_email) > 320 OR v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'invalid_email' USING ERRCODE = '22023'; END IF;
 IF v_phone IS NOT NULL AND char_length(v_phone) > 40 THEN RAISE EXCEPTION 'invalid_phone' USING ERRCODE = '22023'; END IF;
 IF p_notes IS NOT NULL AND char_length(p_notes) > 2000 THEN RAISE EXCEPTION 'invalid_notes' USING ERRCODE = '22023'; END IF;

 IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.class_session_id = s.id AND b.status <> 'cancelled'
            AND ((p_client_id IS NOT NULL AND b.client_ref = p_client_id) OR lower(b.customer_email) = lower(v_email))
            AND v_email <> 'no-email@skedjual.local') THEN
  RAISE EXCEPTION 'already_booked' USING ERRCODE = '23505';
 END IF;

 v_cap := public.studio_effective_capacity(s.id);
 SELECT count(*) INTO v_taken FROM public.bookings b WHERE b.class_session_id = s.id AND b.status <> 'cancelled';
 IF v_taken >= v_cap THEN RAISE EXCEPTION 'class_full' USING ERRCODE = '22023'; END IF;

 SELECT studio_rules INTO v_rules FROM public.profiles WHERE id = s.user_id;
 IF NOT v_staff AND coalesce((v_rules->>'require_package')::boolean, false) AND public.business_feature_on(s.user_id, 'studio_packages_enabled') THEN
  IF NOT EXISTS (
   SELECT 1 FROM public.customer_packages cp JOIN public.imported_clients c ON c.id = cp.client_id
   WHERE cp.user_id = s.user_id AND cp.status = 'active' AND lower(c.email) = v_email
     AND (cp.expires_at IS NULL OR cp.expires_at >= s.starts_at)
     AND (cp.sessions_total IS NULL OR cp.sessions_remaining > 0)
  ) THEN RAISE EXCEPTION 'package_required' USING ERRCODE = '22023'; END IF;
 END IF;

 SELECT name INTO v_instr FROM public.employees WHERE id = s.instructor_id;
 SELECT name, address INTO v_loc FROM public.locations WHERE id = s.location_id;

 PERFORM set_config('app.studio_rpc', 'on', true);
 INSERT INTO public.bookings (user_id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, notes, status,
   class_session_id, attendance, client_ref, staff_id, staff_name, location_id, location_name, location_address)
 VALUES (s.user_id, v_name, v_email, v_phone, s.starts_at, s.duration_minutes, nullif(btrim(coalesce(p_notes,'')), ''), 'confirmed',
   s.id, 'booked', p_client_id, s.instructor_id::text, v_instr, s.location_id, v_loc.name, v_loc.address)
 RETURNING id, bookings.confirmation_token, bookings.booking_code INTO v_row;
 PERFORM set_config('app.studio_rpc', '', true);

 booking_id := v_row.id; confirmation_token := v_row.confirmation_token; booking_code := v_row.booking_code;
 RETURN NEXT;
END;
$_$;

CREATE OR REPLACE FUNCTION public.get_studio_public_info(p_business_id uuid) RETURNS TABLE(is_studio boolean, cancel_cutoff_hours integer, require_package boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 SELECT p.business_module = 'studios',
   coalesce((p.studio_rules->>'cancel_cutoff_hours')::integer, 0),
   coalesce((p.studio_rules->>'require_package')::boolean, false) AND public.business_feature_on(p.id, 'studio_packages_enabled')
 FROM public.profiles p WHERE p.id = p_business_id AND p.approval_status = 'approved' AND p.is_active = true
$$;

-- ===== Instructor pay =====
CREATE TABLE IF NOT EXISTS public.studio_pay_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  starts_on date NOT NULL,
  pay_type text NOT NULL CHECK (pay_type IN ('none','percent','fixed')),
  pay_value numeric(10,2) NOT NULL DEFAULT 0 CHECK (pay_value >= 0 AND pay_value <= 1000000 AND (pay_type <> 'percent' OR pay_value <= 100)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, starts_on)
);
COMMENT ON TABLE public.studio_pay_rates IS 'What an instructor earns from a date on. A class is paid at the rate in force on its day.';
CREATE TABLE IF NOT EXISTS public.studio_payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month date NOT NULL,
  amount_cents bigint NOT NULL,
  classes integer NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  UNIQUE (employee_id, month)
);
COMMENT ON TABLE public.studio_payouts IS 'Months marked as paid, with the amount as it was then.';
CREATE INDEX IF NOT EXISTS studio_pay_rates_user_idx ON public.studio_pay_rates (user_id);
CREATE INDEX IF NOT EXISTS studio_payouts_user_idx ON public.studio_payouts (user_id);

-- Pay used to sit on the employee row, which the whole team can read.
INSERT INTO public.studio_pay_rates(user_id, employee_id, starts_on, pay_type, pay_value)
SELECT user_id, id, '2000-01-01', commission_type, CASE WHEN commission_type = 'percent' THEN least(commission_value, 100) ELSE commission_value END
FROM public.employees WHERE commission_type <> 'none' ON CONFLICT DO NOTHING;
DROP FUNCTION IF EXISTS public.studio_commission_report(uuid, timestamptz, timestamptz);
ALTER TABLE public.employees DROP COLUMN commission_type, DROP COLUMN commission_value;

-- ===== Instructors =====
CREATE OR REPLACE FUNCTION public.studio_instructor_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.id FROM public.employees e
  WHERE e.member_id = auth.uid() AND e.is_active AND public.is_studio_business(e.user_id) AND public.business_feature_on(e.user_id, 'studio_logins_enabled')
$$;
CREATE OR REPLACE FUNCTION public.studio_instructor_owner()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.user_id FROM public.employees e WHERE e.id IN (SELECT public.studio_instructor_ids()) LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.can_manage_studio_session(_owner uuid, _instructor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_studio_business(_owner) AND public.is_active_account(auth.uid())
    AND (public.is_studio_staff(_owner) OR coalesce(_instructor IN (SELECT public.studio_instructor_ids()), false))
$$;

-- Owner and managers see and set pay; nobody else on the team.
CREATE OR REPLACE FUNCTION public.can_manage_studio_pay(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_full_business_access(_owner) AND public.is_studio_business(_owner) AND public.is_active_account(auth.uid())
    AND public.business_feature_on(_owner, 'studio_commission_enabled')
$$;

ALTER TABLE public.studio_pay_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_pay_rates, public.studio_payouts FROM anon, authenticated;
GRANT SELECT ON public.studio_pay_rates TO authenticated;
GRANT SELECT, DELETE ON public.studio_payouts TO authenticated;
GRANT ALL ON public.studio_pay_rates, public.studio_payouts TO service_role;
CREATE POLICY "Pay rates: managers and the instructor" ON public.studio_pay_rates FOR SELECT TO authenticated
  USING (public.can_manage_studio_pay(user_id) OR (employee_id IN (SELECT public.studio_instructor_ids()) AND (SELECT public.my_business_has(ARRAY['studio_commission_enabled']))));
CREATE POLICY "Payouts: managers and the instructor" ON public.studio_payouts FOR SELECT TO authenticated
  USING (public.can_manage_studio_pay(user_id) OR (employee_id IN (SELECT public.studio_instructor_ids()) AND (SELECT public.my_business_has(ARRAY['studio_commission_enabled']))));
CREATE POLICY "Payouts: managers undo" ON public.studio_payouts FOR DELETE TO authenticated USING (public.can_manage_studio_pay(user_id));

-- A new rate counts from p_from on and replaces any later one. Classes before that day keep the old rate.
CREATE OR REPLACE FUNCTION public.studio_set_pay_rate(p_employee_id uuid, p_type text, p_value numeric, p_from date DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_from date;
BEGIN
 SELECT user_id INTO v_owner FROM public.employees WHERE id = p_employee_id FOR UPDATE;
 IF NOT FOUND OR NOT public.can_manage_studio_pay(v_owner) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 -- The first rate covers every class so far.
 v_from := CASE WHEN EXISTS (SELECT 1 FROM public.studio_pay_rates WHERE employee_id = p_employee_id) THEN coalesce(p_from, current_date) ELSE '2000-01-01' END;
 DELETE FROM public.studio_pay_rates WHERE employee_id = p_employee_id AND starts_on >= v_from;
 INSERT INTO public.studio_pay_rates(user_id, employee_id, starts_on, pay_type, pay_value)
 VALUES (v_owner, p_employee_id, v_from, p_type, CASE WHEN p_type = 'none' THEN 0 ELSE p_value END);
END;
$$;

-- One row per class with somebody present, for managers (every instructor) or an instructor (their own).
-- A class pays when at least one person there used a package session or paid for the class.
CREATE OR REPLACE FUNCTION public.studio_class_pay(p_owner uuid, p_from timestamptz, p_to timestamptz)
RETURNS TABLE(session_id uuid, class_name text, starts_at timestamptz, month date, instructor_id uuid, instructor_name text,
  pay_type text, pay_value numeric, attended bigint, paid bigint, value_cents bigint, pay_cents bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH who AS (
   SELECT public.can_manage_studio_pay(p_owner) AS manager,
     coalesce((SELECT nullif(timezone, '') FROM public.profiles WHERE id = p_owner), 'Africa/Cairo') AS tz
 ), classes AS (
   SELECT cs.id, cs.name, cs.starts_at, (cs.starts_at AT TIME ZONE who.tz)::date AS day, e.id AS employee_id, e.name AS employee_name, who.manager,
     count(*) AS attended, count(*) FILTER (WHERE p.paid) AS paid,
     coalesce(sum(CASE
       WHEN cp.sessions_total > 0 THEN cp.price_cents::numeric / cp.sessions_total
       WHEN cp.id IS NOT NULL THEN coalesce(cp.visit_value_cents, cs.price_cents)
       ELSE cs.price_cents END) FILTER (WHERE p.paid), 0) AS value
   FROM who
   JOIN public.employees e ON e.user_id = p_owner AND (who.manager OR e.id IN (SELECT public.studio_instructor_ids()))
   JOIN public.class_sessions cs ON cs.instructor_id = e.id AND cs.status = 'scheduled' AND cs.starts_at >= p_from AND cs.starts_at < p_to
   JOIN public.bookings b ON b.class_session_id = cs.id AND b.attendance = 'attended'
   LEFT JOIN LATERAL (SELECT l.customer_package_id FROM public.session_ledger l WHERE l.booking_id = b.id AND l.reason = 'attendance' AND l.reversed_at IS NULL LIMIT 1) l ON true
   LEFT JOIN public.customer_packages cp ON cp.id = l.customer_package_id
   CROSS JOIN LATERAL (SELECT l.customer_package_id IS NOT NULL OR b.drop_in_paid AS paid) p
   WHERE public.is_studio_business(p_owner) AND public.business_feature_on(p_owner, 'studio_commission_enabled')
     AND p_to > p_from AND p_to - p_from <= interval '400 days'
   GROUP BY cs.id, cs.name, cs.starts_at, who.tz, e.id, e.name, who.manager
 )
 SELECT c.id, c.name, c.starts_at, date_trunc('month', c.day)::date, c.employee_id, c.employee_name,
   coalesce(r.pay_type, 'none'), coalesce(r.pay_value, 0), c.attended, c.paid,
   CASE WHEN c.manager THEN round(c.value)::bigint END,
   CASE WHEN c.paid = 0 THEN 0 WHEN r.pay_type = 'fixed' THEN round(r.pay_value * 100) WHEN r.pay_type = 'percent' THEN round(c.value * r.pay_value / 100) ELSE 0 END::bigint
 FROM classes c
 LEFT JOIN LATERAL (SELECT x.pay_type, x.pay_value FROM public.studio_pay_rates x WHERE x.employee_id = c.employee_id AND x.starts_on <= c.day ORDER BY x.starts_on DESC LIMIT 1) r ON true
 ORDER BY c.starts_at DESC
$$;

-- Records a finished month as paid and keeps the amount, whatever changes later.
CREATE OR REPLACE FUNCTION public.studio_mark_paid(p_employee_id uuid, p_month date)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_tz text; v_month date := date_trunc('month', p_month)::date; v_amount bigint; v_classes integer;
BEGIN
 SELECT user_id INTO v_owner FROM public.employees WHERE id = p_employee_id;
 IF NOT FOUND OR NOT public.can_manage_studio_pay(v_owner) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 SELECT coalesce(nullif(timezone, ''), 'Africa/Cairo') INTO v_tz FROM public.profiles WHERE id = v_owner;
 IF (now() AT TIME ZONE v_tz)::date < (v_month + interval '1 month')::date THEN RAISE EXCEPTION 'month_open' USING ERRCODE = '22023'; END IF;
 SELECT coalesce(sum(pay_cents), 0), count(*) FILTER (WHERE paid > 0) INTO v_amount, v_classes
 FROM public.studio_class_pay(v_owner, v_month::timestamp AT TIME ZONE v_tz, (v_month + interval '1 month') AT TIME ZONE v_tz) WHERE instructor_id = p_employee_id;
 INSERT INTO public.studio_payouts(user_id, employee_id, month, amount_cents, classes, created_by)
 VALUES (v_owner, p_employee_id, v_month, v_amount, v_classes, auth.uid()) ON CONFLICT (employee_id, month) DO NOTHING;
 RETURN v_amount;
END;
$$;

-- Whether instructors see phone numbers and emails: the owner's choice in Settings, off unless turned on.
CREATE OR REPLACE FUNCTION public.studio_shows_contacts(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT p.studio_rules ->> 'instructors_see_contacts' = 'true' FROM public.profiles p WHERE p.id = _owner), false)
$$;

-- Sessions a client can still use at a moment: NULL when they have no package, -1 when unlimited.
CREATE OR REPLACE FUNCTION public.studio_sessions_left(_owner uuid, _client uuid, _at timestamptz)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN bool_or(cp.sessions_total IS NULL) THEN -1 ELSE sum(cp.sessions_remaining)::integer END
  FROM public.customer_packages cp
  WHERE cp.user_id = _owner AND cp.client_id = _client AND cp.status = 'active' AND public.business_feature_on(_owner, 'studio_packages_enabled')
    AND (cp.expires_at IS NULL OR cp.expires_at >= _at) AND (cp.sessions_total IS NULL OR cp.sessions_remaining > 0)
$$;
REVOKE ALL ON FUNCTION public.studio_shows_contacts(uuid), public.studio_sessions_left(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- Who is in a class. Instructors no longer read booking rows, which hold contact details and ticket secrets.
DROP POLICY IF EXISTS "Instructors view their class participants" ON public.bookings;
CREATE OR REPLACE FUNCTION public.studio_class_roster(p_session_id uuid)
RETURNS TABLE(id uuid, customer_name text, customer_email text, customer_phone text, status text, attendance text, client_id uuid,
  used_package boolean, drop_in_paid boolean, sessions_left integer, visits bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE s record; v_contacts boolean;
BEGIN
 SELECT * INTO s FROM public.class_sessions cs WHERE cs.id = p_session_id;
 IF NOT FOUND OR NOT public.can_manage_studio_session(s.user_id, s.instructor_id)
    OR NOT (public.team_location_ids() IS NULL OR coalesce(s.location_id = ANY (public.team_location_ids()), false)) THEN
  RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
 END IF;
 v_contacts := public.is_studio_staff(s.user_id) OR public.studio_shows_contacts(s.user_id);
 RETURN QUERY
 SELECT b.id, b.customer_name::text, CASE WHEN v_contacts THEN b.customer_email::text END, CASE WHEN v_contacts THEN b.customer_phone::text END,
   b.status::text, b.attendance::text, b.client_ref, b.customer_package_id IS NOT NULL, b.drop_in_paid,
   public.studio_sessions_left(s.user_id, b.client_ref, s.starts_at),
   (SELECT count(*) FROM public.bookings p JOIN public.class_sessions c ON c.id = p.class_session_id
     WHERE p.client_ref = b.client_ref AND p.attendance = 'attended' AND c.instructor_id = s.instructor_id AND c.starts_at < s.starts_at)
 FROM public.bookings b WHERE b.class_session_id = s.id ORDER BY b.created_at;
END;
$$;

-- An instructor's own clients: everyone booked into a class they teach.
CREATE OR REPLACE FUNCTION public.studio_my_clients()
RETURNS TABLE(client_id uuid, name text, email text, phone text, visits bigint, last_visit timestamptz, next_class timestamptz, sessions_left integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH mine AS (
   SELECT b.client_ref, cs.user_id, b.attendance, cs.starts_at
   FROM public.class_sessions cs JOIN public.bookings b ON b.class_session_id = cs.id AND b.status <> 'cancelled' AND b.client_ref IS NOT NULL
   WHERE cs.instructor_id IN (SELECT public.studio_instructor_ids()) AND cs.status = 'scheduled'
 )
 SELECT c.id, c.name::text, CASE WHEN public.studio_shows_contacts(c.user_id) THEN c.email::text END, CASE WHEN public.studio_shows_contacts(c.user_id) THEN c.phone::text END,
   count(*) FILTER (WHERE m.attendance = 'attended'), max(m.starts_at) FILTER (WHERE m.attendance = 'attended'), min(m.starts_at) FILTER (WHERE m.starts_at > now()),
   public.studio_sessions_left(c.user_id, c.id, now())
 FROM mine m JOIN public.imported_clients c ON c.id = m.client_ref AND c.user_id = m.user_id
 GROUP BY c.id ORDER BY c.name
$$;

REVOKE ALL ON FUNCTION public.studio_mark_all_attended(uuid), public.can_manage_studio_pay(uuid), public.studio_set_pay_rate(uuid, text, numeric, date),
  public.studio_class_pay(uuid, timestamptz, timestamptz), public.studio_mark_paid(uuid, date), public.studio_class_roster(uuid), public.studio_my_clients() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.studio_mark_all_attended(uuid), public.can_manage_studio_pay(uuid), public.studio_set_pay_rate(uuid, text, numeric, date),
  public.studio_class_pay(uuid, timestamptz, timestamptz), public.studio_mark_paid(uuid, date), public.studio_class_roster(uuid), public.studio_my_clients() TO authenticated, service_role;

-- Instructor invitations, as for the rest of the team.
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS invite_pending boolean NOT NULL DEFAULT false;

-- ===== Studio switches (platform admin) =====
-- Packages off: hidden, not deleted.
CREATE POLICY "Packages switch" ON public.studio_packages AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.my_business_has(ARRAY['studio_packages_enabled'])));
CREATE POLICY "Packages switch" ON public.customer_packages AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.my_business_has(ARRAY['studio_packages_enabled'])));
CREATE POLICY "Packages switch" ON public.session_ledger AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.my_business_has(ARRAY['studio_packages_enabled'])));
-- Rooms off: a class has the number of spots written on it.
CREATE POLICY "Rooms switch" ON public.studio_rooms AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.my_business_has(ARRAY['studio_rooms_enabled'])));
CREATE OR REPLACE FUNCTION public.studio_effective_capacity(p_session_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT LEAST(cs.capacity, CASE WHEN public.business_feature_on(cs.user_id, 'studio_rooms_enabled') THEN r.capacity END)
  FROM public.class_sessions cs LEFT JOIN public.studio_rooms r ON r.id = cs.room_id WHERE cs.id = p_session_id
$$;

CREATE OR REPLACE FUNCTION public.get_studio_timetable(p_business_id uuid, p_from timestamp with time zone, p_to timestamp with time zone) RETURNS TABLE(id uuid, name text, description text, class_type text, kind text, instructor_id uuid, instructor_name text, instructor_image text, room_name text, location_id uuid, location_name text, starts_at timestamp with time zone, duration_minutes integer, capacity integer, spots_left integer, price_cents integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 SELECT cs.id, cs.name, cs.description, cs.class_type, cs.kind, cs.instructor_id, e.name, e.image_url, r.name, cs.location_id, l.name,
   cs.starts_at, cs.duration_minutes, public.studio_effective_capacity(cs.id),
   GREATEST(0, public.studio_effective_capacity(cs.id) - (SELECT count(*) FROM public.bookings b WHERE b.class_session_id = cs.id AND b.status <> 'cancelled'))::integer,
   cs.price_cents
 FROM public.class_sessions cs
 LEFT JOIN public.employees e ON e.id = cs.instructor_id
 LEFT JOIN public.studio_rooms r ON r.id = cs.room_id AND public.business_feature_on(cs.user_id, 'studio_rooms_enabled')
 LEFT JOIN public.locations l ON l.id = cs.location_id
 WHERE cs.user_id = p_business_id AND cs.status = 'scheduled' AND public.is_studio_business(p_business_id)
   AND p_to > p_from AND p_to - p_from <= interval '93 days'
   AND cs.starts_at >= GREATEST(p_from, now()) AND cs.starts_at < p_to
 ORDER BY cs.starts_at
 LIMIT 1000
$$;

COMMIT;
