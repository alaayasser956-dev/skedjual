
-- ===== Module + rules on profiles =====
ALTER TABLE public.profiles ADD COLUMN business_module text NOT NULL DEFAULT 'standard';
ALTER TABLE public.profiles ADD CONSTRAINT profiles_business_module_check CHECK (business_module IN ('standard','studios'));
ALTER TABLE public.profiles ADD COLUMN studio_rules jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.protect_profile_account_status()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF current_setting('role', true) IN ('anon', 'authenticated') AND NOT public.has_role(auth.uid(), 'admin') THEN
  IF TG_OP = 'INSERT' THEN
   IF NEW.approval_status IS DISTINCT FROM 'pending' OR NEW.is_active IS DISTINCT FROM true
      OR NEW.business_module IS DISTINCT FROM 'standard' THEN
    RAISE EXCEPTION 'Only platform administrators can set account approval, activation or module' USING ERRCODE = '42501';
   END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.business_module IS DISTINCT FROM OLD.business_module THEN
   RAISE EXCEPTION 'Only platform administrators can change account approval, activation or module' USING ERRCODE = '42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$function$;

-- ===== Employees as instructors =====
ALTER TABLE public.employees ADD COLUMN member_id uuid UNIQUE;
ALTER TABLE public.employees ADD COLUMN commission_type text NOT NULL DEFAULT 'none';
ALTER TABLE public.employees ADD CONSTRAINT employees_commission_type_check CHECK (commission_type IN ('none','percent','fixed'));
ALTER TABLE public.employees ADD COLUMN commission_value numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.employees ADD CONSTRAINT employees_commission_value_check CHECK (commission_value >= 0 AND commission_value <= 1000000);

CREATE OR REPLACE FUNCTION public.protect_employee_member_id()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $$
BEGIN
 IF current_setting('role', true) IN ('anon','authenticated') THEN
  IF (TG_OP = 'INSERT' AND NEW.member_id IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND NEW.member_id IS DISTINCT FROM OLD.member_id) THEN
   RAISE EXCEPTION 'Instructor logins are managed by the server' USING ERRCODE = '42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER employees_protect_member_id BEFORE INSERT OR UPDATE ON public.employees
 FOR EACH ROW EXECUTE FUNCTION public.protect_employee_member_id();

-- ===== Helpers =====
CREATE OR REPLACE FUNCTION public.is_studio_business(_owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _owner AND business_module = 'studios' AND approval_status = 'approved' AND is_active = true) $$;

CREATE OR REPLACE FUNCTION public.studio_instructor_ids()
 RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT e.id FROM public.employees e WHERE e.member_id = auth.uid() AND e.is_active = true AND public.is_studio_business(e.user_id) $$;

CREATE OR REPLACE FUNCTION public.studio_instructor_owner()
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT e.user_id FROM public.employees e WHERE e.member_id = auth.uid() AND e.is_active = true LIMIT 1 $$;

CREATE OR REPLACE FUNCTION public.is_studio_staff(_owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.is_studio_business(_owner) AND public.is_business_member(_owner) AND public.is_active_account(auth.uid()) $$;

CREATE OR REPLACE FUNCTION public.can_manage_studio_session(_owner uuid, _instructor uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT public.is_studio_business(_owner) AND public.is_active_account(auth.uid()) AND (
   public.is_business_member(_owner)
   OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = _instructor AND e.user_id = _owner AND e.member_id = auth.uid() AND e.is_active = true)
 )
$$;

-- Instructors are not business owners.
CREATE OR REPLACE FUNCTION public.is_approved_business_owner(_uid uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _uid AND p.approval_status = 'approved' AND p.is_active = true)
 AND NOT EXISTS (SELECT 1 FROM public.team_members t WHERE t.member_id = _uid)
 AND NOT EXISTS (SELECT 1 FROM public.employees e WHERE e.member_id = _uid);
$function$;

REVOKE EXECUTE ON FUNCTION public.is_studio_business(uuid), public.studio_instructor_ids(), public.studio_instructor_owner(), public.is_studio_staff(uuid), public.can_manage_studio_session(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_studio_business(uuid), public.studio_instructor_ids(), public.studio_instructor_owner(), public.is_studio_staff(uuid), public.can_manage_studio_session(uuid, uuid) TO authenticated, service_role;

CREATE POLICY "Instructors view own employee record" ON public.employees FOR SELECT TO authenticated
 USING (member_id = (select auth.uid()));
CREATE POLICY "Instructors view their studio profile" ON public.profiles FOR SELECT TO authenticated
 USING (id = (select public.studio_instructor_owner()));

-- ===== Rooms =====
CREATE TABLE public.studio_rooms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
 name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
 capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 1000),
 equipment text CHECK (equipment IS NULL OR char_length(equipment) <= 200),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX studio_rooms_user_idx ON public.studio_rooms(user_id);
CREATE INDEX studio_rooms_location_idx ON public.studio_rooms(location_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_rooms TO authenticated;
GRANT ALL ON public.studio_rooms TO service_role;
ALTER TABLE public.studio_rooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Studio staff or instructors read rooms" ON public.studio_rooms FOR SELECT TO authenticated
 USING (public.is_studio_staff(user_id) OR user_id = (select public.studio_instructor_owner()));
CREATE POLICY "Studio staff add rooms" ON public.studio_rooms FOR INSERT TO authenticated WITH CHECK (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff edit rooms" ON public.studio_rooms FOR UPDATE TO authenticated USING (public.is_studio_staff(user_id)) WITH CHECK (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff delete rooms" ON public.studio_rooms FOR DELETE TO authenticated USING (public.is_studio_staff(user_id));
CREATE TRIGGER studio_rooms_updated BEFORE UPDATE ON public.studio_rooms FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===== Class sessions =====
CREATE TABLE public.class_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 recurrence_group uuid,
 name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
 description text CHECK (description IS NULL OR char_length(description) <= 2000),
 class_type text CHECK (class_type IS NULL OR char_length(class_type) <= 80),
 kind text NOT NULL DEFAULT 'group' CHECK (kind IN ('group','private')),
 instructor_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
 room_id uuid REFERENCES public.studio_rooms(id) ON DELETE SET NULL,
 location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
 starts_at timestamptz NOT NULL,
 duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 600),
 capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 1000),
 price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
 status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX class_sessions_user_start_idx ON public.class_sessions(user_id, starts_at);
CREATE INDEX class_sessions_instructor_start_idx ON public.class_sessions(instructor_id, starts_at);
CREATE INDEX class_sessions_group_idx ON public.class_sessions(recurrence_group);
CREATE INDEX class_sessions_room_idx ON public.class_sessions(room_id);
CREATE INDEX class_sessions_location_idx ON public.class_sessions(location_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.class_sessions TO authenticated;
GRANT ALL ON public.class_sessions TO service_role;
ALTER TABLE public.class_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Studio staff or assigned instructor read classes" ON public.class_sessions FOR SELECT TO authenticated
 USING (public.is_studio_staff(user_id) OR instructor_id IN (select public.studio_instructor_ids()));
CREATE POLICY "Studio staff add classes" ON public.class_sessions FOR INSERT TO authenticated WITH CHECK (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff edit classes" ON public.class_sessions FOR UPDATE TO authenticated USING (public.is_studio_staff(user_id)) WITH CHECK (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff delete classes" ON public.class_sessions FOR DELETE TO authenticated USING (public.is_studio_staff(user_id));
CREATE TRIGGER class_sessions_updated BEFORE UPDATE ON public.class_sessions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===== Packages =====
CREATE TABLE public.studio_packages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
 description text CHECK (description IS NULL OR char_length(description) <= 1000),
 sessions_count integer CHECK (sessions_count IS NULL OR sessions_count BETWEEN 1 AND 1000),
 validity_days integer CHECK (validity_days IS NULL OR validity_days BETWEEN 1 AND 3650),
 price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
 is_active boolean NOT NULL DEFAULT true,
 sort_order integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX studio_packages_user_idx ON public.studio_packages(user_id, sort_order);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_packages TO authenticated;
GRANT ALL ON public.studio_packages TO service_role;
ALTER TABLE public.studio_packages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Studio staff read packages" ON public.studio_packages FOR SELECT TO authenticated USING (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff add packages" ON public.studio_packages FOR INSERT TO authenticated WITH CHECK (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff edit packages" ON public.studio_packages FOR UPDATE TO authenticated USING (public.is_studio_staff(user_id)) WITH CHECK (public.is_studio_staff(user_id));
CREATE POLICY "Studio staff delete packages" ON public.studio_packages FOR DELETE TO authenticated USING (public.is_studio_staff(user_id));
CREATE TRIGGER studio_packages_updated BEFORE UPDATE ON public.studio_packages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.customer_packages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 client_id uuid NOT NULL REFERENCES public.imported_clients(id) ON DELETE CASCADE,
 package_id uuid REFERENCES public.studio_packages(id) ON DELETE SET NULL,
 name text NOT NULL,
 sessions_total integer,
 sessions_remaining integer,
 price_cents integer NOT NULL DEFAULT 0,
 purchased_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz,
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_packages_user_idx ON public.customer_packages(user_id, status);
CREATE INDEX customer_packages_client_idx ON public.customer_packages(client_id);
CREATE INDEX customer_packages_package_idx ON public.customer_packages(package_id);
GRANT SELECT ON public.customer_packages TO authenticated;
GRANT ALL ON public.customer_packages TO service_role;
ALTER TABLE public.customer_packages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Studio staff read customer packages" ON public.customer_packages FOR SELECT TO authenticated USING (public.is_studio_staff(user_id));
CREATE TRIGGER customer_packages_updated BEFORE UPDATE ON public.customer_packages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ===== Booking additions =====
ALTER TABLE public.bookings ADD COLUMN class_session_id uuid REFERENCES public.class_sessions(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN attendance text CHECK (attendance IS NULL OR attendance IN ('booked','attended','absent','cancelled'));
ALTER TABLE public.bookings ADD COLUMN customer_package_id uuid REFERENCES public.customer_packages(id) ON DELETE SET NULL;
ALTER TABLE public.bookings ADD COLUMN drop_in_paid boolean NOT NULL DEFAULT false;
CREATE INDEX bookings_class_session_idx ON public.bookings(class_session_id);
CREATE INDEX bookings_customer_package_idx ON public.bookings(customer_package_id);

CREATE POLICY "Instructors view their class participants" ON public.bookings FOR SELECT TO authenticated
 USING (class_session_id IN (SELECT cs.id FROM public.class_sessions cs WHERE cs.instructor_id IN (select public.studio_instructor_ids())));

-- ===== Ledger =====
CREATE TABLE public.session_ledger (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 customer_package_id uuid NOT NULL REFERENCES public.customer_packages(id) ON DELETE CASCADE,
 client_id uuid,
 booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
 delta integer NOT NULL,
 reason text NOT NULL CHECK (reason IN ('purchase','attendance','no_show','reversal','manual')),
 note text CHECK (note IS NULL OR char_length(note) <= 500),
 reversed_at timestamptz,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX session_ledger_one_active_deduction ON public.session_ledger(booking_id)
 WHERE reason IN ('attendance','no_show') AND reversed_at IS NULL;
CREATE INDEX session_ledger_package_idx ON public.session_ledger(customer_package_id, created_at DESC);
CREATE INDEX session_ledger_user_idx ON public.session_ledger(user_id);
CREATE INDEX session_ledger_client_idx ON public.session_ledger(client_id);
GRANT SELECT ON public.session_ledger TO authenticated;
GRANT ALL ON public.session_ledger TO service_role;
ALTER TABLE public.session_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Studio staff read ledger" ON public.session_ledger FOR SELECT TO authenticated USING (public.is_studio_staff(user_id));

CREATE OR REPLACE FUNCTION public.apply_session_ledger()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
 UPDATE public.customer_packages
   SET sessions_remaining = GREATEST(0, coalesce(sessions_remaining, 0) + NEW.delta)
 WHERE id = NEW.customer_package_id AND sessions_total IS NOT NULL;
 RETURN NEW;
END;
$$;
CREATE TRIGGER session_ledger_apply AFTER INSERT ON public.session_ledger FOR EACH ROW EXECUTE FUNCTION public.apply_session_ledger();

CREATE OR REPLACE FUNCTION public.studio_reverse_deduction(p_booking_id uuid, p_actor uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT * FROM public.session_ledger WHERE booking_id = p_booking_id AND reason IN ('attendance','no_show') AND reversed_at IS NULL FOR UPDATE LOOP
  UPDATE public.session_ledger SET reversed_at = now() WHERE id = r.id;
  INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, booking_id, delta, reason, note, created_by)
  VALUES (r.user_id, r.customer_package_id, r.client_id, p_booking_id, -r.delta, 'reversal', 'Attendance changed', p_actor);
 END LOOP;
END;
$$;

-- Guard class fields on bookings; cancellations from any path release sessions.
CREATE OR REPLACE FUNCTION public.studio_guard_booking()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
 IF TG_OP = 'UPDATE' AND NEW.class_session_id IS NOT NULL AND NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
  NEW.attendance := 'cancelled';
  PERFORM public.studio_reverse_deduction(NEW.id, auth.uid());
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER bookings_studio_guard BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.studio_guard_booking();

-- ===== Customer link tokens (service-only) =====
CREATE TABLE public.studio_customer_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 email text NOT NULL,
 token_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX studio_customer_links_user_idx ON public.studio_customer_links(user_id, email);
GRANT ALL ON public.studio_customer_links TO service_role;
ALTER TABLE public.studio_customer_links ENABLE ROW LEVEL SECURITY;

-- ===== RPCs =====
CREATE OR REPLACE FUNCTION public.studio_effective_capacity(p_session_id uuid)
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT LEAST(cs.capacity, coalesce(r.capacity, cs.capacity), CASE WHEN cs.kind = 'private' THEN cs.capacity ELSE cs.capacity END)
 FROM public.class_sessions cs LEFT JOIN public.studio_rooms r ON r.id = cs.room_id WHERE cs.id = p_session_id
$$;

CREATE OR REPLACE FUNCTION public.studio_book_class(
 p_session_id uuid, p_name text, p_email text, p_phone text DEFAULT NULL, p_notes text DEFAULT NULL, p_client_id uuid DEFAULT NULL
) RETURNS TABLE(booking_id uuid, confirmation_token text, booking_code text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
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
 IF NOT v_staff AND coalesce((v_rules->>'require_package')::boolean, false) THEN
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
$$;

CREATE OR REPLACE FUNCTION public.studio_set_attendance(p_booking_id uuid, p_status text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE b record; s record; v_rules jsonb; v_need boolean; v_pkg record; v_cap integer; v_taken integer; v_new_status booking_status;
BEGIN
 IF p_status NOT IN ('booked','attended','absent','cancelled') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
 IF NOT FOUND OR b.class_session_id IS NULL THEN RAISE EXCEPTION 'booking_not_found' USING ERRCODE = 'P0002'; END IF;
 SELECT * INTO s FROM public.class_sessions WHERE id = b.class_session_id FOR UPDATE;
 IF NOT public.can_manage_studio_session(s.user_id, s.instructor_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;

 IF b.status = 'cancelled' AND p_status <> 'cancelled' THEN
  v_cap := public.studio_effective_capacity(s.id);
  SELECT count(*) INTO v_taken FROM public.bookings x WHERE x.class_session_id = s.id AND x.status <> 'cancelled';
  IF v_taken >= v_cap THEN RAISE EXCEPTION 'class_full' USING ERRCODE = '22023'; END IF;
 END IF;

 SELECT studio_rules INTO v_rules FROM public.profiles WHERE id = s.user_id;
 v_need := p_status = 'attended' OR (p_status = 'absent' AND coalesce((v_rules->>'no_show_deducts')::boolean, true));

 PERFORM set_config('app.studio_rpc', 'on', true);
 IF v_need THEN
  IF EXISTS (SELECT 1 FROM public.session_ledger WHERE booking_id = b.id AND reason IN ('attendance','no_show') AND reversed_at IS NULL) THEN
   UPDATE public.session_ledger SET reason = CASE WHEN p_status = 'attended' THEN 'attendance' ELSE 'no_show' END
    WHERE booking_id = b.id AND reason IN ('attendance','no_show') AND reversed_at IS NULL;
  ELSIF b.client_ref IS NOT NULL THEN
   SELECT * INTO v_pkg FROM public.customer_packages cp
    WHERE cp.user_id = s.user_id AND cp.client_id = b.client_ref AND cp.status = 'active'
      AND (cp.expires_at IS NULL OR cp.expires_at >= s.starts_at)
      AND (cp.sessions_total IS NULL OR cp.sessions_remaining > 0)
    ORDER BY (cp.id = b.customer_package_id) DESC NULLS LAST, (cp.sessions_total IS NULL), cp.expires_at NULLS LAST, cp.purchased_at
    LIMIT 1 FOR UPDATE;
   IF FOUND THEN
    INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, booking_id, delta, reason, created_by)
    VALUES (s.user_id, v_pkg.id, b.client_ref, b.id, CASE WHEN v_pkg.sessions_total IS NULL THEN 0 ELSE -1 END,
            CASE WHEN p_status = 'attended' THEN 'attendance' ELSE 'no_show' END, auth.uid());
    UPDATE public.bookings SET customer_package_id = v_pkg.id WHERE id = b.id;
   END IF;
  END IF;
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

CREATE OR REPLACE FUNCTION public.studio_reschedule_class(p_booking_id uuid, p_new_session_id uuid, p_token text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE b record; old_s record; s record; v_staff boolean := false; v_rules jsonb; v_cut integer; v_cap integer; v_taken integer; v_instr text; v_loc record;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
 IF NOT FOUND OR b.class_session_id IS NULL OR b.status = 'cancelled' THEN RAISE EXCEPTION 'booking_not_found' USING ERRCODE = 'P0002'; END IF;
 IF auth.uid() IS NOT NULL THEN v_staff := public.is_studio_staff(b.user_id); END IF;
 IF NOT v_staff AND (p_token IS NULL OR p_token <> b.confirmation_token) THEN RAISE EXCEPTION 'booking_not_found' USING ERRCODE = 'P0002'; END IF;
 IF b.attendance IN ('attended','absent') THEN RAISE EXCEPTION 'already_marked' USING ERRCODE = '22023'; END IF;
 SELECT * INTO old_s FROM public.class_sessions WHERE id = b.class_session_id;
 SELECT * INTO s FROM public.class_sessions WHERE id = p_new_session_id FOR UPDATE;
 IF NOT FOUND OR s.user_id <> b.user_id OR s.status <> 'scheduled' THEN RAISE EXCEPTION 'class_not_found' USING ERRCODE = 'P0002'; END IF;
 IF s.id = old_s.id THEN RETURN; END IF;
 IF NOT v_staff THEN
  SELECT studio_rules INTO v_rules FROM public.profiles WHERE id = b.user_id;
  v_cut := coalesce((v_rules->>'cancel_cutoff_hours')::integer, 0);
  IF old_s.starts_at - make_interval(hours => v_cut) <= now() THEN RAISE EXCEPTION 'too_late' USING ERRCODE = '22023'; END IF;
  IF s.starts_at <= now() THEN RAISE EXCEPTION 'class_started' USING ERRCODE = '22023'; END IF;
 END IF;
 IF EXISTS (SELECT 1 FROM public.bookings x WHERE x.class_session_id = s.id AND x.status <> 'cancelled' AND lower(x.customer_email) = lower(b.customer_email) AND x.id <> b.id) THEN
  RAISE EXCEPTION 'already_booked' USING ERRCODE = '23505';
 END IF;
 v_cap := public.studio_effective_capacity(s.id);
 SELECT count(*) INTO v_taken FROM public.bookings x WHERE x.class_session_id = s.id AND x.status <> 'cancelled';
 IF v_taken >= v_cap THEN RAISE EXCEPTION 'class_full' USING ERRCODE = '22023'; END IF;
 SELECT name INTO v_instr FROM public.employees WHERE id = s.instructor_id;
 SELECT name, address INTO v_loc FROM public.locations WHERE id = s.location_id;
 PERFORM set_config('app.studio_rpc', 'on', true);
 UPDATE public.bookings SET class_session_id = s.id, starts_at = s.starts_at, duration_minutes = s.duration_minutes,
   staff_id = s.instructor_id::text, staff_name = v_instr, location_id = s.location_id, location_name = v_loc.name, location_address = v_loc.address,
   attendance = 'booked', reminder_sent_at = NULL, reminder_confirmed_at = NULL
 WHERE id = b.id;
 PERFORM set_config('app.studio_rpc', '', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_cancel_session(p_session_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE s record; n integer;
BEGIN
 SELECT * INTO s FROM public.class_sessions WHERE id = p_session_id FOR UPDATE;
 IF NOT FOUND OR NOT public.is_studio_staff(s.user_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 UPDATE public.class_sessions SET status = 'cancelled' WHERE id = s.id;
 UPDATE public.bookings SET status = 'cancelled' WHERE class_session_id = s.id AND status <> 'cancelled';
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_assign_package(p_client_id uuid, p_package_id uuid, p_purchased_at timestamptz DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE p record; c record; v_id uuid; v_purchased timestamptz := coalesce(p_purchased_at, now());
BEGIN
 SELECT * INTO p FROM public.studio_packages WHERE id = p_package_id;
 IF NOT FOUND OR NOT public.is_studio_staff(p.user_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 SELECT * INTO c FROM public.imported_clients WHERE id = p_client_id AND user_id = p.user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'client_not_found' USING ERRCODE = 'P0002'; END IF;
 INSERT INTO public.customer_packages(user_id, client_id, package_id, name, sessions_total, sessions_remaining, price_cents, purchased_at, expires_at, created_by)
 VALUES (p.user_id, c.id, p.id, p.name, p.sessions_count, CASE WHEN p.sessions_count IS NULL THEN NULL ELSE 0 END, p.price_cents, v_purchased,
   coalesce(p_expires_at, CASE WHEN p.validity_days IS NULL THEN NULL ELSE v_purchased + make_interval(days => p.validity_days) END), auth.uid())
 RETURNING id INTO v_id;
 INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, delta, reason, note, created_by)
 VALUES (p.user_id, v_id, c.id, coalesce(p.sessions_count, 0), 'purchase', p.name, auth.uid());
 RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_adjust_sessions(p_customer_package_id uuid, p_delta integer, p_note text)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE cp record;
BEGIN
 SELECT * INTO cp FROM public.customer_packages WHERE id = p_customer_package_id FOR UPDATE;
 IF NOT FOUND OR NOT public.is_studio_staff(cp.user_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 IF cp.sessions_total IS NULL THEN RAISE EXCEPTION 'unlimited_package' USING ERRCODE = '22023'; END IF;
 IF p_delta = 0 OR abs(p_delta) > 1000 THEN RAISE EXCEPTION 'invalid_amount' USING ERRCODE = '22023'; END IF;
 IF char_length(btrim(coalesce(p_note, ''))) < 2 OR char_length(p_note) > 500 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
 IF coalesce(cp.sessions_remaining, 0) + p_delta < 0 THEN RAISE EXCEPTION 'balance_negative' USING ERRCODE = '22023'; END IF;
 INSERT INTO public.session_ledger(user_id, customer_package_id, client_id, delta, reason, note, created_by)
 VALUES (cp.user_id, cp.id, cp.client_id, p_delta, 'manual', btrim(p_note), auth.uid());
 RETURN coalesce(cp.sessions_remaining, 0) + p_delta;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_update_customer_package(p_id uuid, p_expires_at timestamptz, p_status text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE cp record;
BEGIN
 SELECT * INTO cp FROM public.customer_packages WHERE id = p_id FOR UPDATE;
 IF NOT FOUND OR NOT public.is_studio_staff(cp.user_id) THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
 IF p_status NOT IN ('active','cancelled') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023'; END IF;
 UPDATE public.customer_packages SET expires_at = p_expires_at, status = p_status WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_session_counts(p_owner uuid, p_from timestamptz, p_to timestamptz)
 RETURNS TABLE(session_id uuid, booked bigint, attended bigint, absent bigint, capacity integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT cs.id,
   count(b.id) FILTER (WHERE b.status <> 'cancelled'),
   count(b.id) FILTER (WHERE b.attendance = 'attended'),
   count(b.id) FILTER (WHERE b.attendance = 'absent'),
   public.studio_effective_capacity(cs.id)
 FROM public.class_sessions cs
 LEFT JOIN public.bookings b ON b.class_session_id = cs.id
 WHERE cs.user_id = p_owner AND cs.starts_at >= p_from AND cs.starts_at < p_to
   AND p_to > p_from AND p_to - p_from <= interval '400 days'
   AND (public.is_studio_staff(p_owner) OR cs.instructor_id IN (SELECT public.studio_instructor_ids()))
 GROUP BY cs.id
$$;

CREATE OR REPLACE FUNCTION public.studio_commission_report(p_owner uuid, p_from timestamptz, p_to timestamptz)
 RETURNS TABLE(month date, instructor_id uuid, instructor_name text, commission_type text, commission_value numeric,
               classes_taught bigint, attended_sessions bigint, paid_sessions bigint, session_value_cents bigint, commission_cents bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 WITH tz AS (SELECT coalesce(nullif(timezone, ''), 'UTC') AS z FROM public.profiles WHERE id = p_owner),
 allowed AS (
   SELECT e.* FROM public.employees e
   WHERE e.user_id = p_owner AND public.is_studio_business(p_owner) AND p_to > p_from AND p_to - p_from <= interval '400 days'
     AND (public.is_studio_staff(p_owner) OR e.member_id = auth.uid())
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
     WHEN 'fixed' THEN round(count(*) FILTER (WHERE paid) * commission_value * 100)::bigint
     WHEN 'percent' THEN round(coalesce(sum(value_cents) FILTER (WHERE paid), 0) * commission_value / 100)::bigint
     ELSE 0::bigint END
 FROM rows GROUP BY month, instructor_id, name, commission_type, commission_value
 ORDER BY month, name
$$;

CREATE OR REPLACE FUNCTION public.get_studio_public_info(p_business_id uuid)
 RETURNS TABLE(is_studio boolean, cancel_cutoff_hours integer, require_package boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT p.business_module = 'studios',
   coalesce((p.studio_rules->>'cancel_cutoff_hours')::integer, 0),
   coalesce((p.studio_rules->>'require_package')::boolean, false)
 FROM public.profiles p WHERE p.id = p_business_id AND p.approval_status = 'approved' AND p.is_active = true
$$;

CREATE OR REPLACE FUNCTION public.get_studio_timetable(p_business_id uuid, p_from timestamptz, p_to timestamptz)
 RETURNS TABLE(id uuid, name text, description text, class_type text, kind text, instructor_id uuid, instructor_name text, instructor_image text,
   room_name text, location_id uuid, location_name text, starts_at timestamptz, duration_minutes integer, capacity integer, spots_left integer, price_cents integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT cs.id, cs.name, cs.description, cs.class_type, cs.kind, cs.instructor_id, e.name, e.image_url, r.name, cs.location_id, l.name,
   cs.starts_at, cs.duration_minutes, public.studio_effective_capacity(cs.id),
   GREATEST(0, public.studio_effective_capacity(cs.id) - (SELECT count(*) FROM public.bookings b WHERE b.class_session_id = cs.id AND b.status <> 'cancelled'))::integer,
   cs.price_cents
 FROM public.class_sessions cs
 LEFT JOIN public.employees e ON e.id = cs.instructor_id
 LEFT JOIN public.studio_rooms r ON r.id = cs.room_id
 LEFT JOIN public.locations l ON l.id = cs.location_id
 WHERE cs.user_id = p_business_id AND cs.status = 'scheduled' AND public.is_studio_business(p_business_id)
   AND p_to > p_from AND p_to - p_from <= interval '93 days'
   AND cs.starts_at >= GREATEST(p_from, now()) AND cs.starts_at < p_to
 ORDER BY cs.starts_at
 LIMIT 1000
$$;

REVOKE EXECUTE ON FUNCTION public.studio_reverse_deduction(uuid, uuid), public.apply_session_ledger(), public.studio_guard_booking(), public.protect_employee_member_id(), public.studio_effective_capacity(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.studio_set_attendance(uuid, text), public.studio_cancel_session(uuid), public.studio_assign_package(uuid, uuid, timestamptz, timestamptz),
  public.studio_adjust_sessions(uuid, integer, text), public.studio_update_customer_package(uuid, timestamptz, text),
  public.studio_session_counts(uuid, timestamptz, timestamptz), public.studio_commission_report(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.studio_set_attendance(uuid, text), public.studio_cancel_session(uuid), public.studio_assign_package(uuid, uuid, timestamptz, timestamptz),
  public.studio_adjust_sessions(uuid, integer, text), public.studio_update_customer_package(uuid, timestamptz, text),
  public.studio_session_counts(uuid, timestamptz, timestamptz), public.studio_commission_report(uuid, timestamptz, timestamptz) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.studio_book_class(uuid, text, text, text, text, uuid), public.studio_reschedule_class(uuid, uuid, text),
  public.get_studio_public_info(uuid), public.get_studio_timetable(uuid, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.studio_book_class(uuid, text, text, text, text, uuid), public.studio_reschedule_class(uuid, uuid, text),
  public.get_studio_public_info(uuid), public.get_studio_timetable(uuid, timestamptz, timestamptz) TO anon, authenticated, service_role;
