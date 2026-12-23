-- Checks Studio attendance, instructor pay, what an instructor can reach, and the four Studio switches.
-- Run as the database owner. It makes its own business and rolls everything back; no messages are sent.
BEGIN;
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO ids(k) VALUES ('owner'),('manager'),('desk'),('ins'),('ins2'),('emp'),('emp2'),('room'),('cli'),('cli2'),('pk'),('unl'),('old'),('now'),('next'),('theirs'),('b1'),('b2'),('b3'),('b4'),('b5'),('b6');
GRANT SELECT ON ids TO authenticated;
CREATE FUNCTION pg_temp.i(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM ids WHERE k = $1 $$;
CREATE FUNCTION pg_temp.act(p text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', pg_temp.i(p)::text, true),
         set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p), 'role', 'authenticated')::text, true) $$;
CREATE FUNCTION pg_temp.eq(what text, got anyelement, want anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAILED %: got %, wanted %', what, got, want; END IF; END $$;
-- Runs a statement and returns the number of rows, or -1 when the database refuses it. The write is undone.
CREATE FUNCTION pg_temp.try(q text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN EXECUTE q; GET DIAGNOSTICS n = ROW_COUNT; RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = n::text;
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM::bigint; WHEN insufficient_privilege OR no_data_found OR invalid_parameter_value THEN RETURN -1; END;
END $$;
-- Skips the trigger that keeps everyone but platform admins away from the switches.
CREATE FUNCTION pg_temp.switch(k text, v boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET session_replication_role = replica AS $$
  UPDATE public.profiles SET features = features || jsonb_build_object(k, v) WHERE id = pg_temp.i('owner') $$;
CREATE FUNCTION pg_temp.sessions() RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$ SELECT sessions_remaining FROM public.customer_packages WHERE client_id = pg_temp.i('cli') $$;
CREATE FUNCTION pg_temp.attendance(b text) RETURNS text LANGUAGE sql SECURITY DEFINER AS $$ SELECT attendance FROM public.bookings WHERE id = pg_temp.i(b) $$;
CREATE FUNCTION pg_temp.pay(c text) RETURNS bigint LANGUAGE sql AS $$
  SELECT pay_cents FROM public.studio_class_pay(pg_temp.i('owner'), now() - interval '60 days', now() + interval '60 days') WHERE session_id = pg_temp.i(c) $$;

INSERT INTO auth.users(id, email) SELECT id, k || '@studio-flow.test' FROM ids WHERE k IN ('owner','manager','desk','ins','ins2');
INSERT INTO public.profiles(id, email) SELECT id, k || '@studio-flow.test' FROM ids WHERE k IN ('owner','manager','desk','ins','ins2') ON CONFLICT DO NOTHING;
UPDATE public.profiles SET approval_status = 'approved', is_active = true, timezone = 'UTC' WHERE id IN (SELECT id FROM ids);
UPDATE public.profiles SET business_module = 'studios' WHERE id = pg_temp.i('owner');
INSERT INTO public.team_members(owner_id, member_id, email, access, permissions) VALUES
  (pg_temp.i('owner'), pg_temp.i('manager'), 'm@studio-flow.test', 'full', '{}'),
  (pg_temp.i('owner'), pg_temp.i('desk'), 'd@studio-flow.test', 'custom', '{"overview":true,"bookings":true,"clients":true,"scan":true}');
INSERT INTO public.employees(id, user_id, name, member_id) VALUES (pg_temp.i('emp'), pg_temp.i('owner'), 'Laila', pg_temp.i('ins')), (pg_temp.i('emp2'), pg_temp.i('owner'), 'Omar', pg_temp.i('ins2'));
INSERT INTO public.studio_rooms(id, user_id, name, capacity) VALUES (pg_temp.i('room'), pg_temp.i('owner'), 'Room', 3);
INSERT INTO public.imported_clients(id, user_id, name, email, phone) VALUES
  (pg_temp.i('cli'), pg_temp.i('owner'), 'Farida', 'f@studio-flow.test', '01000000001'), (pg_temp.i('cli2'), pg_temp.i('owner'), 'Adam', 'a@studio-flow.test', '01000000002');
INSERT INTO public.studio_packages(id, user_id, name, sessions_count, price_cents, visit_value_cents) VALUES
  (pg_temp.i('pk'), pg_temp.i('owner'), 'Ten', 10, 100000, NULL), (pg_temp.i('unl'), pg_temp.i('owner'), 'Unlimited', NULL, 300000, 4000);
INSERT INTO public.class_sessions(id, user_id, name, instructor_id, room_id, starts_at, duration_minutes, capacity, price_cents) VALUES
  (pg_temp.i('old'), pg_temp.i('owner'), 'Last month', pg_temp.i('emp'), NULL, date_trunc('month', now()) - interval '5 days', 60, 8, 0),
  (pg_temp.i('now'), pg_temp.i('owner'), 'Now', pg_temp.i('emp'), pg_temp.i('room'), now() - interval '10 minutes', 60, 8, 0),
  (pg_temp.i('next'), pg_temp.i('owner'), 'Next', pg_temp.i('emp'), NULL, now() + interval '2 days', 60, 8, 0),
  (pg_temp.i('theirs'), pg_temp.i('owner'), 'Theirs', pg_temp.i('emp2'), NULL, now() - interval '20 minutes', 60, 8, 0);
SELECT set_config('app.studio_rpc', 'on', true);
INSERT INTO public.bookings(id, user_id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, status, class_session_id, attendance, client_ref, confirmation_token)
SELECT pg_temp.i(b), pg_temp.i('owner'), n, e, '01000000001', s.starts_at, 60, 'confirmed', s.id, 'booked', pg_temp.i(c), 'tok-' || b
FROM (VALUES ('b1','now','cli','Farida','f@studio-flow.test'), ('b2','now','cli2','Adam','a@studio-flow.test'), ('b3','old','cli','Farida','f@studio-flow.test'),
  ('b4','theirs','cli2','Adam','a@studio-flow.test'), ('b5','next','cli','Farida','f@studio-flow.test'), ('b6','old','cli2','Adam','a@studio-flow.test')) v(b, cls, c, n, e)
JOIN public.class_sessions s ON s.id = pg_temp.i(v.cls);
SELECT set_config('app.studio_rpc', '', true);

SET LOCAL ROLE authenticated;
DO $$
DECLARE o uuid := pg_temp.i('owner'); last_month date := (date_trunc('month', now()) - interval '1 month')::date; r record;
BEGIN
  PERFORM pg_temp.act('owner');
  PERFORM public.studio_assign_package(pg_temp.i('cli'), pg_temp.i('pk'), now() - interval '60 days');
  PERFORM public.studio_assign_package(pg_temp.i('cli2'), pg_temp.i('unl'), now() - interval '60 days');
  PERFORM public.studio_set_pay_rate(pg_temp.i('emp'), 'percent', 50);

  -- A ticket scan is attendance: one session, once.
  PERFORM * FROM public.check_in_booking(pg_temp.i('b1'), 'tok-b1');
  PERFORM pg_temp.eq('scan marks attended', pg_temp.attendance('b1'), 'attended'::text);
  PERFORM pg_temp.eq('scan uses a session', pg_temp.sessions(), 9);
  PERFORM * FROM public.check_in_booking(pg_temp.i('b1'), 'tok-b1');
  PERFORM public.studio_set_attendance(pg_temp.i('b1'), 'attended');
  PERFORM pg_temp.eq('a second scan uses nothing', pg_temp.sessions(), 9);
  -- So is "Mark done", also after a no-show that already used the session.
  PERFORM public.studio_set_attendance(pg_temp.i('b3'), 'absent');
  PERFORM pg_temp.eq('no-show uses a session', pg_temp.sessions(), 8);
  UPDATE public.bookings SET status = 'completed' WHERE id = pg_temp.i('b3');
  PERFORM pg_temp.eq('done marks attended', pg_temp.attendance('b3'), 'attended'::text);
  PERFORM pg_temp.eq('done after no-show uses no more', pg_temp.sessions(), 8);
  -- Cancelling gives the session back.
  PERFORM public.studio_set_attendance(pg_temp.i('b1'), 'cancelled');
  PERFORM pg_temp.eq('cancel returns the session', pg_temp.sessions(), 9);
  PERFORM public.studio_set_attendance(pg_temp.i('b1'), 'booked');

  -- "Everyone is here", by the instructor.
  PERFORM pg_temp.act('ins');
  PERFORM pg_temp.eq('everyone is here', public.studio_mark_all_attended(pg_temp.i('now')), 2);
  PERFORM pg_temp.eq('and again', public.studio_mark_all_attended(pg_temp.i('now')), 0);
  PERFORM pg_temp.eq('not in someone else''s class', pg_temp.try(format('SELECT public.studio_mark_all_attended(%L)', pg_temp.i('theirs'))), -1::bigint);
  PERFORM pg_temp.eq('instructor can''t take someone out', pg_temp.try(format('SELECT public.studio_set_attendance(%L, ''cancelled'')', pg_temp.i('b5'))), -1::bigint);

  -- Pay: half of 100 for a ten-session visit plus half of 40 for an unlimited one.
  PERFORM pg_temp.eq('percent pay', pg_temp.pay('now'), 7000::bigint);
  PERFORM pg_temp.eq('last month', pg_temp.pay('old'), 5000::bigint);
  PERFORM pg_temp.eq('no package prices for instructors', (SELECT count(value_cents) FROM public.studio_class_pay(o, now() - interval '60 days', now())), 0::bigint);
  PERFORM pg_temp.act('owner');
  PERFORM pg_temp.eq('paid month amount', public.studio_mark_paid(pg_temp.i('emp'), last_month), 5000::bigint);
  PERFORM pg_temp.eq('this month is still open', pg_temp.try(format('SELECT public.studio_mark_paid(%L, current_date)', pg_temp.i('emp'))), -1::bigint);
  -- A new rate leaves earlier classes and paid months alone.
  PERFORM public.studio_set_pay_rate(pg_temp.i('emp'), 'fixed', 300, date_trunc('month', now())::date);
  PERFORM pg_temp.eq('new rate now', pg_temp.pay('now'), 30000::bigint);
  PERFORM pg_temp.eq('old rate before', pg_temp.pay('old'), 5000::bigint);
  PERFORM public.studio_set_attendance(pg_temp.i('b6'), 'attended');
  PERFORM pg_temp.eq('paid amount stays', (SELECT amount_cents FROM public.studio_payouts WHERE employee_id = pg_temp.i('emp')), 5000::bigint);

  -- Who sees pay.
  FOR r IN SELECT * FROM (VALUES ('owner', 2, 1), ('manager', 2, 1), ('desk', 0, 0), ('ins', 2, 1), ('ins2', 0, 0)) t(who, classes, payouts) LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(r.who || ' sees pay for classes', (SELECT count(*)::integer FROM public.studio_class_pay(o, now() - interval '60 days', now()) WHERE instructor_id = pg_temp.i('emp')), r.classes);
    PERFORM pg_temp.eq(r.who || ' sees payouts', (SELECT count(*)::integer FROM public.studio_payouts), r.payouts);
    PERFORM pg_temp.eq(r.who || ' sees rates', (SELECT count(*) > 0 FROM public.studio_pay_rates), r.payouts > 0);
  END LOOP;
  FOR r IN SELECT unnest(ARRAY['desk','ins']) AS who LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(r.who || ' can''t set pay', pg_temp.try(format('SELECT public.studio_set_pay_rate(%L, ''fixed'', 1)', pg_temp.i('emp'))), -1::bigint);
    PERFORM pg_temp.eq(r.who || ' can''t mark paid', pg_temp.try(format('SELECT public.studio_mark_paid(%L, %L)', pg_temp.i('emp'), last_month)), -1::bigint);
    PERFORM pg_temp.eq(r.who || ' can''t write rates', pg_temp.try(format('INSERT INTO public.studio_pay_rates(user_id, employee_id, starts_on, pay_type) VALUES (%L, %L, current_date, ''none'')', o, pg_temp.i('emp'))), -1::bigint);
  END LOOP;

  -- What an instructor reaches: their own clients, without contact details unless the owner allows it.
  PERFORM pg_temp.act('ins');
  PERFORM pg_temp.eq('own clients', (SELECT count(*) FROM public.studio_my_clients()), 2::bigint);
  PERFORM pg_temp.eq('no contacts', (SELECT count(phone) + count(email) FROM public.studio_my_clients()), 0::bigint);
  PERFORM pg_temp.eq('roster without contacts', (SELECT count(*) FILTER (WHERE customer_phone IS NULL AND customer_email IS NULL) FROM public.studio_class_roster(pg_temp.i('now'))), 2::bigint);
  PERFORM pg_temp.eq('visits', (SELECT visits FROM public.studio_class_roster(pg_temp.i('next'))), 2::bigint);
  PERFORM pg_temp.eq('no roster of others', pg_temp.try(format('SELECT * FROM public.studio_class_roster(%L)', pg_temp.i('theirs'))), -1::bigint);
  PERFORM pg_temp.eq('no booking rows', (SELECT count(*) FROM public.bookings), 0::bigint);
  PERFORM pg_temp.eq('no client rows', (SELECT count(*) FROM public.imported_clients), 0::bigint);
  PERFORM pg_temp.eq('no packages', (SELECT count(*) FROM public.studio_packages), 0::bigint);
  PERFORM pg_temp.act('ins2');
  PERFORM pg_temp.eq('other instructor', (SELECT count(*) FROM public.studio_my_clients()), 1::bigint);
  PERFORM pg_temp.act('desk');
  PERFORM pg_temp.eq('front desk sees contacts', (SELECT count(customer_phone) FROM public.studio_class_roster(pg_temp.i('now'))), 2::bigint);
  PERFORM pg_temp.act('owner');
  UPDATE public.profiles SET studio_rules = '{"instructors_see_contacts": true}' WHERE id = o;
  PERFORM pg_temp.act('ins');
  PERFORM pg_temp.eq('contacts when allowed', (SELECT count(phone) FROM public.studio_my_clients()), 2::bigint);

  -- Switches.
  PERFORM pg_temp.switch('studio_commission_enabled', false);
  PERFORM pg_temp.eq('commission off, instructor', (SELECT count(*) FROM public.studio_class_pay(o, now() - interval '60 days', now())) + (SELECT count(*) FROM public.studio_payouts) + (SELECT count(*) FROM public.studio_pay_rates), 0::bigint);
  PERFORM pg_temp.act('owner');
  PERFORM pg_temp.eq('commission off, owner', (SELECT count(*) FROM public.studio_class_pay(o, now() - interval '60 days', now())) + (SELECT count(*) FROM public.studio_payouts), 0::bigint);
  PERFORM pg_temp.switch('studio_commission_enabled', true);

  PERFORM pg_temp.eq('room limits spots', (SELECT capacity FROM public.studio_session_counts(o, now() - interval '1 hour', now()) WHERE session_id = pg_temp.i('now')), 3);
  PERFORM pg_temp.switch('studio_rooms_enabled', false);
  PERFORM pg_temp.eq('rooms off', (SELECT capacity FROM public.studio_session_counts(o, now() - interval '1 hour', now()) WHERE session_id = pg_temp.i('now')), 8);
  PERFORM pg_temp.eq('rooms hidden', (SELECT count(*) FROM public.studio_rooms), 0::bigint);
  PERFORM pg_temp.eq('no new room', pg_temp.try(format('INSERT INTO public.studio_rooms(user_id, name, capacity) VALUES (%L, ''x'', 1)', o)), -1::bigint);

  PERFORM pg_temp.switch('studio_packages_enabled', false);
  PERFORM pg_temp.eq('packages hidden', (SELECT count(*) FROM public.studio_packages) + (SELECT count(*) FROM public.customer_packages) + (SELECT count(*) FROM public.session_ledger), 0::bigint);
  PERFORM pg_temp.eq('no package sale', pg_temp.try(format('SELECT public.studio_assign_package(%L, %L)', pg_temp.i('cli'), pg_temp.i('pk'))), -1::bigint);
  PERFORM public.studio_set_attendance(pg_temp.i('b5'), 'attended');
  PERFORM pg_temp.eq('packages off uses no session', pg_temp.sessions(), 8);
  PERFORM pg_temp.switch('studio_packages_enabled', true);
  PERFORM pg_temp.eq('packages are kept', (SELECT count(*) FROM public.studio_packages), 2::bigint);

  PERFORM pg_temp.act('ins');
  PERFORM pg_temp.switch('studio_logins_enabled', false);
  PERFORM pg_temp.eq('logins off', (SELECT count(*) FROM public.studio_my_clients()) + (SELECT count(*) FROM public.class_sessions) + (SELECT count(*) FROM public.studio_class_pay(o, now() - interval '60 days', now())), 0::bigint);
  PERFORM pg_temp.eq('logins off, attendance', pg_temp.try(format('SELECT public.studio_mark_all_attended(%L)', pg_temp.i('now'))), -1::bigint);
END $$;
ROLLBACK;
SELECT 'studio flow checks passed' AS result;
