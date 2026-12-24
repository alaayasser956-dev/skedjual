-- Checks salon visits: who gets which service, full times, what a visitor can't do, and changing or checking in a visit.
-- Run as the database owner. It makes its own business and rolls everything back; no messages are sent.
BEGIN;
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO ids(k) VALUES ('owner'),('other'),('stylist'),('mona'),('sara'),('nour'),('cut'),('colour'),('nails'),('wax'),('far'),('off'),('loc'),('loc2');
GRANT SELECT ON ids TO anon, authenticated;
CREATE TEMP TABLE made (k text PRIMARY KEY, id uuid, token text, code text, plan jsonb);
GRANT ALL ON made TO anon, authenticated;
CREATE FUNCTION pg_temp.i(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM ids WHERE k = $1 $$;
CREATE FUNCTION pg_temp.act(p text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', coalesce(pg_temp.i(p)::text, ''), true),
         set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p), 'role', CASE WHEN p = 'anon' THEN 'anon' ELSE 'authenticated' END)::text, true) $$;
CREATE FUNCTION pg_temp.eq(what text, got anyelement, want anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAILED %: got %, wanted %', what, got, want; END IF; END $$;
-- 'ok', or the start of the message the database refuses with. The write is undone.
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE q; RAISE EXCEPTION USING ERRCODE = 'ZZ001'; EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN 'ok'; WHEN others THEN RETURN split_part(SQLERRM, '.', 1); END;
END $$;
CREATE FUNCTION pg_temp.items(VARIADIC s text[]) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object('service_id', pg_temp.i(split_part(x, ':', 1)), 'staff_id', pg_temp.i(nullif(split_part(x, ':', 2), ''))) ORDER BY n) FROM unnest(s) WITH ORDINALITY u(x, n) $$;
-- A Wednesday next week at that hour, UTC.
CREATE FUNCTION pg_temp.day() RETURNS date LANGUAGE sql STABLE AS $$ SELECT date_trunc('week', now())::date + 9 $$;
CREATE FUNCTION pg_temp.t(h text) RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT (pg_temp.day() + h::time) AT TIME ZONE 'UTC' $$;
CREATE FUNCTION pg_temp.who(p jsonb) RETURNS text LANGUAGE sql AS $$ SELECT string_agg(coalesce(x ->> 'staff_name', '-') || ' ' || to_char((x ->> 'starts_at')::timestamptz AT TIME ZONE 'UTC', 'HH24:MI'), ', ' ORDER BY n) FROM jsonb_array_elements(p) WITH ORDINALITY e(x, n) $$;

INSERT INTO auth.users(id, email) SELECT id, k || '@salon.test' FROM ids WHERE k IN ('owner','other','stylist');
INSERT INTO public.profiles(id, email) SELECT id, k || '@salon.test' FROM ids WHERE k IN ('owner','other','stylist') ON CONFLICT DO NOTHING;
UPDATE public.profiles SET approval_status = 'approved', is_active = true, timezone = 'UTC' WHERE id IN (SELECT id FROM ids);
UPDATE public.profiles SET business_module = 'salon' WHERE id = pg_temp.i('owner');
INSERT INTO public.locations(id, user_id, name) VALUES (pg_temp.i('loc'), pg_temp.i('owner'), 'Zamalek'), (pg_temp.i('loc2'), pg_temp.i('owner'), 'Maadi');
INSERT INTO public.employees(id, user_id, name, has_own_schedule, working_hours) VALUES
  (pg_temp.i('mona'), pg_temp.i('owner'), 'Mona', false, NULL), (pg_temp.i('sara'), pg_temp.i('owner'), 'Sara', false, NULL),
  (pg_temp.i('nour'), pg_temp.i('owner'), 'Nour', true, '{"3":{"enabled":true,"open":"12:00","close":"16:00"}}');
INSERT INTO public.team_members(owner_id, member_id, email, access, permissions, own_bookings_only, employee_id) VALUES
  (pg_temp.i('owner'), pg_temp.i('stylist'), 's@salon.test', 'custom', '{"overview":true,"bookings":true,"scan":true}', true, pg_temp.i('sara'));
CREATE FUNCTION pg_temp.staff(VARIADIC s text[]) RETURNS jsonb LANGUAGE sql AS $$ SELECT coalesce(jsonb_agg(jsonb_build_object('id', pg_temp.i(x), 'name', x)), '[]') FROM unnest(s) x $$;
INSERT INTO public.services(id, user_id, name, duration_minutes, price_cents, slot_interval_minutes, slot_capacity, location_id, is_active, staff_members, working_hours)
SELECT pg_temp.i(k), pg_temp.i('owner'), k, d, 10000, 30, 1, pg_temp.i(l), a, st, '{"3":{"enabled":true,"open":"10:00","close":"18:00"}}' FROM (VALUES
  ('cut', 60, 'loc', true, pg_temp.staff('mona','sara')), ('colour', 90, 'loc', true, pg_temp.staff('sara')), ('nails', 30, 'loc', true, pg_temp.staff('nour')),
  ('wax', 30, 'loc', true, '[]'::jsonb), ('far', 30, 'loc2', true, pg_temp.staff('mona')), ('off', 30, 'loc', false, pg_temp.staff('mona'))) v(k, d, l, a, st);

SELECT pg_temp.act('anon'); SET LOCAL ROLE anon;
DO $$
DECLARE o uuid := pg_temp.i('owner'); r record;
BEGIN
  -- Sara can do both, so she keeps the client; a person can also be picked per service.
  SELECT * INTO r FROM public.salon_visit_times(o, pg_temp.items('cut','colour'), pg_temp.day()) LIMIT 1;
  PERFORM pg_temp.eq('anyone', pg_temp.who(r.plan), 'Sara 10:00, Sara 11:00');
  PERFORM pg_temp.eq('ends', r.ends_at, pg_temp.t('12:30'));
  SELECT * INTO r FROM public.salon_visit_times(o, pg_temp.items('cut:mona','colour'), pg_temp.day()) LIMIT 1;
  PERFORM pg_temp.eq('picked', pg_temp.who(r.plan), 'Mona 10:00, Sara 11:00');
  -- Nour has her own hours, 12 to 4, so a visit with nails has to start in time for them.
  PERFORM pg_temp.eq('own hours', (SELECT string_agg(to_char(starts_at AT TIME ZONE 'UTC', 'HH24:MI'), ' ' ORDER BY starts_at) FROM public.salon_visit_times(o, pg_temp.items('cut','nails'), pg_temp.day())), '11:00 11:30 12:00 12:30 13:00 13:30 14:00 14:30');
  PERFORM pg_temp.eq('last start', (SELECT max(starts_at) FROM public.salon_visit_times(o, pg_temp.items('cut','colour'), pg_temp.day())), pg_temp.t('15:30'));
  PERFORM pg_temp.eq('closed day', (SELECT count(*) FROM public.salon_visit_times(o, pg_temp.items('cut'), pg_temp.day() + 1)), 0::bigint);
  PERFORM pg_temp.eq('next open day', (SELECT min(starts_at) FROM public.salon_visit_times(o, pg_temp.items('cut'), pg_temp.day() + 1, 13)), pg_temp.t('10:00') + interval '7 days');
  PERFORM pg_temp.eq('two locations', pg_temp.try(format('SELECT * FROM public.salon_visit_times(%L, %L, %L)', o, pg_temp.items('cut','far'), pg_temp.day())), 'Please choose services at one location');
  PERFORM pg_temp.eq('inactive', pg_temp.try(format('SELECT * FROM public.salon_visit_times(%L, %L, %L)', o, pg_temp.items('off'), pg_temp.day())), 'One of these services is no longer available');
  PERFORM pg_temp.eq('twice', pg_temp.try(format('SELECT * FROM public.salon_visit_times(%L, %L, %L)', o, pg_temp.items('cut','cut'), pg_temp.day())), 'One of these services is no longer available');
  PERFORM pg_temp.eq('not a salon', pg_temp.try(format('SELECT * FROM public.salon_visit_times(%L, %L, %L)', pg_temp.i('other'), pg_temp.items('cut'), pg_temp.day())), 'Please choose your services again');
  -- A length sent by a visitor is ignored.
  PERFORM pg_temp.eq('length', (SELECT (plan -> 0 ->> 'minutes')::int FROM public.salon_visit_times(o, jsonb_build_array(jsonb_build_object('service_id', pg_temp.i('cut'), 'minutes', 5)), pg_temp.day()) LIMIT 1), 60);

  INSERT INTO made SELECT 'v1', * FROM public.salon_book_visit(o, pg_temp.items('cut','colour'), pg_temp.t('10:00'), 'Farida', 'f@salon.test', '+20100', 'Short');
  PERFORM pg_temp.eq('same time again', pg_temp.try(format('SELECT * FROM public.salon_book_visit(%L, %L, %L, ''B'', ''b@salon.test'')', o, pg_temp.items('cut','colour'), pg_temp.t('10:00'))), 'SLOT_FULL: This time was just booked');
  PERFORM pg_temp.eq('Mona is still free', (SELECT pg_temp.who(plan) FROM public.salon_visit_times(o, pg_temp.items('cut'), pg_temp.day()) LIMIT 1), 'Mona 10:00');
  PERFORM pg_temp.eq('Sara is not', (SELECT min(starts_at) FROM public.salon_visit_times(o, pg_temp.items('cut:sara'), pg_temp.day())), pg_temp.t('12:30'));
  -- Nobody is set for waxing: only its own bookings fill it.
  INSERT INTO made SELECT 'v2', * FROM public.salon_book_visit(o, pg_temp.items('wax'), pg_temp.t('10:00'), 'Adam', 'a@salon.test');
  PERFORM pg_temp.eq('wax full', (SELECT min(starts_at) FROM public.salon_visit_times(o, pg_temp.items('wax'), pg_temp.day())), pg_temp.t('10:30'));
  PERFORM pg_temp.eq('past', pg_temp.try(format('SELECT * FROM public.salon_book_visit(%L, %L, now() - interval ''1 day'', ''B'', ''b@salon.test'')', o, pg_temp.items('cut'))), 'SLOT_FULL: Please pick another time');
  PERFORM pg_temp.eq('bad email', pg_temp.try(format('SELECT * FROM public.salon_book_visit(%L, %L, %L, ''B'', ''nope'')', o, pg_temp.items('cut:mona'), pg_temp.t('14:00'))), 'Please check your name, email and phone');
  -- A visitor can't write a visit directly, plan someone else's, or reach the salon's own functions.
  PERFORM pg_temp.eq('direct visit', pg_temp.try(format('INSERT INTO public.bookings(user_id, service_id, customer_name, customer_email, starts_at, visit_id) VALUES (%L, %L, ''B'', ''b@salon.test'', %L, gen_random_uuid())', o, pg_temp.i('cut'), pg_temp.t('15:00'))) LIKE 'new row violates row-level security%', true);
  PERFORM pg_temp.eq('save', pg_temp.try('SELECT public.salon_save_visit(NULL, NULL, now(), ''[]'', ''{}'')') LIKE 'permission denied%', true);
  PERFORM pg_temp.eq('plan', pg_temp.try('SELECT public.salon_plan(NULL, ''[]'', now(), NULL)') LIKE 'permission denied%', true);
END $$;
RESET ROLE;
DO $$ BEGIN
  PERFORM pg_temp.eq('rows', (SELECT count(*) || ' ' || count(DISTINCT visit_id) || ' ' || count(DISTINCT client_ref) || ' ' || min(location_name) FROM public.bookings WHERE customer_name = 'Farida'), '2 1 1 Zamalek');
  PERFORM pg_temp.eq('ticket is the first', (SELECT starts_at FROM public.bookings WHERE id = (SELECT id FROM made WHERE k = 'v1')), pg_temp.t('10:00'));
END $$;

SELECT pg_temp.act('owner'); SET LOCAL ROLE authenticated;
DO $$
DECLARE o uuid := pg_temp.i('owner'); v uuid := (SELECT visit_id FROM public.bookings WHERE id = (SELECT id FROM made WHERE k = 'v1')); c jsonb := '{"name":"Farida","email":"f@salon.test"}'; lead uuid := (SELECT id FROM made WHERE k = 'v1'); n uuid;
BEGIN
  PERFORM pg_temp.eq('own visit does not block itself', pg_temp.who(public.salon_check_visit(pg_temp.items('cut:sara','colour'), pg_temp.t('10:30'), v)), 'Sara 10:30, Sara 11:30');
  PERFORM pg_temp.eq('busy', public.salon_check_visit(pg_temp.items('cut:sara'), pg_temp.t('10:30')), NULL::jsonb);
  -- Three services now, an hour later: the first row stays, so the ticket does too.
  PERFORM pg_temp.eq('lead kept', public.salon_save_visit(o, v, pg_temp.t('11:00'), pg_temp.items('cut:mona','colour:sara','nails:nour'), c), lead);
  PERFORM pg_temp.eq('three', (SELECT string_agg(staff_name || ' ' || to_char(starts_at AT TIME ZONE 'UTC', 'HH24:MI') || ' ' || status, ', ' ORDER BY starts_at) FROM public.bookings WHERE visit_id = v), 'Mona 11:00 pending, Sara 12:00 pending, Nour 13:30 pending');
  PERFORM public.salon_save_visit(o, v, pg_temp.t('11:00'), pg_temp.items('colour:sara','cut:sara'), c, 'confirmed');
  PERFORM pg_temp.eq('two', (SELECT count(*) || ' ' || min(status::text) FROM public.bookings WHERE visit_id = v), '2 confirmed');
  -- By hand: no email, a busy time and a past time are the salon's call.
  n := public.salon_save_visit(o, NULL, now() - interval '5 minutes', '[]'::jsonb || jsonb_build_object('service_id', pg_temp.i('cut'), 'staff_id', pg_temp.i('mona'), 'minutes', 45), jsonb_build_object('name', 'Walk in', 'client_ref', (SELECT client_ref FROM public.bookings WHERE id = lead)));
  PERFORM pg_temp.eq('walk in', (SELECT duration_minutes || ' ' || status || ' ' || (visit_id IS NOT NULL) FROM public.bookings WHERE id = n), '45 confirmed true');
  PERFORM pg_temp.eq('not mine', pg_temp.try(format('SELECT public.salon_save_visit(%L, NULL, now(), %L, %L)', pg_temp.i('other'), pg_temp.items('cut'), c)), 'Skedjual Salon is not on for this business');
  PERFORM public.salon_save_visit(o, v, pg_temp.t('11:00'), pg_temp.items('cut:mona','colour:sara'), c);
END $$;

-- Sara sees only her part, can't change the whole visit, and scanning her client's ticket finishes it all.
SELECT pg_temp.act('stylist');
DO $$
DECLARE o uuid := pg_temp.i('owner'); v uuid := (SELECT DISTINCT visit_id FROM public.bookings WHERE customer_name = 'Farida'); r record;
BEGIN
  PERFORM pg_temp.eq('her part', (SELECT string_agg(staff_name, ',') FROM public.bookings WHERE visit_id = v), 'Sara');
  PERFORM pg_temp.eq('part only', pg_temp.try(format('SELECT public.salon_save_visit(%L, %L, now(), %L, ''{"name":"x"}'')', o, v, pg_temp.items('colour:sara'))) LIKE 'Part of this visit%', true);
  PERFORM pg_temp.eq('for a colleague', pg_temp.try(format('SELECT public.salon_save_visit(%L, NULL, now(), %L, ''{"name":"x"}'')', o, pg_temp.items('cut:mona'))) LIKE 'new row violates row-level security%', true);
  SELECT * INTO r FROM public.check_in_booking((SELECT id FROM public.bookings WHERE visit_id = v), (SELECT confirmation_token FROM public.bookings WHERE visit_id = v));
END $$;
RESET ROLE;
DO $$ BEGIN PERFORM pg_temp.eq('checked in', (SELECT string_agg(DISTINCT status::text, ',') FROM public.bookings WHERE customer_name = 'Farida'), 'completed'); END $$;
ROLLBACK;
SELECT 'salon checks passed' AS result;
