-- Checks that team accounts only reach the sections, locations and bookings their owner picked.
-- Run as the database owner. It makes its own business and rolls everything back; no messages are sent.
BEGIN;
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO ids(k) VALUES ('owner'),('other'),('full'),('branch'),('desk'),('scan'),('own'),('viewer'),('unlinked'),('svc_only'),
  ('locA'),('locB'),('svcA'),('svcB'),('svcAny'),('emp'),('emp2'),('cliA'),('cliB'),('cliNone'),('bA'),('bB'),('bNone'),('bSvc'),('bOther'),('cat'),('clsA'),('clsB');
GRANT SELECT ON ids TO authenticated;
CREATE FUNCTION pg_temp.i(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM ids WHERE k = $1 $$;
CREATE FUNCTION pg_temp.act(p text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', pg_temp.i(p)::text, true),
         set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p), 'role', 'authenticated')::text, true) $$;
CREATE FUNCTION pg_temp.eq(what text, got bigint, want bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAILED %: got %, wanted %', what, got, want; END IF; END $$;
-- Runs a write and returns the number of rows, or -1 when the database refuses it. The write is undone.
CREATE FUNCTION pg_temp.try(q text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
  BEGIN EXECUTE q; GET DIAGNOSTICS n = ROW_COUNT; RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = n::text;
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM::bigint; WHEN insufficient_privilege OR no_data_found OR invalid_parameter_value THEN RETURN -1; END;
END $$;

INSERT INTO auth.users(id, email) SELECT id, k || '@team-access.test' FROM ids WHERE k IN ('owner','other','full','branch','desk','scan','own','viewer','unlinked','svc_only');
INSERT INTO public.profiles(id, email) SELECT id, k || '@team-access.test' FROM ids WHERE k IN ('owner','other','full','branch','desk','scan','own','viewer','unlinked','svc_only') ON CONFLICT DO NOTHING;
UPDATE public.profiles SET approval_status = 'approved', is_active = true, business_module = 'studios' WHERE id IN (SELECT id FROM ids);
INSERT INTO public.locations(id, user_id, name) VALUES (pg_temp.i('locA'), pg_temp.i('owner'), 'A'), (pg_temp.i('locB'), pg_temp.i('owner'), 'B');
INSERT INTO public.employees(id, user_id, name) VALUES (pg_temp.i('emp'), pg_temp.i('owner'), 'Emp'), (pg_temp.i('emp2'), pg_temp.i('owner'), 'Emp 2');
INSERT INTO public.services(id, user_id, name, duration_minutes, price_cents, location_id) VALUES
  (pg_temp.i('svcA'), pg_temp.i('owner'), 'A', 30, 0, pg_temp.i('locA')), (pg_temp.i('svcB'), pg_temp.i('owner'), 'B', 30, 0, pg_temp.i('locB')), (pg_temp.i('svcAny'), pg_temp.i('owner'), 'Any', 30, 0, NULL);
INSERT INTO public.service_categories(id, user_id, name) VALUES (pg_temp.i('cat'), pg_temp.i('owner'), 'Shared');
INSERT INTO public.imported_clients(id, user_id, name, email, phone) VALUES
  (pg_temp.i('cliA'), pg_temp.i('owner'), 'Client A', 'a@x.test', '01000000001'), (pg_temp.i('cliB'), pg_temp.i('owner'), 'Client B', 'b@x.test', '01000000002'), (pg_temp.i('cliNone'), pg_temp.i('owner'), 'Client N', NULL, '01000000003');
INSERT INTO public.bookings(id, user_id, customer_name, customer_email, starts_at, service_id, location_id, client_ref, staff_id, confirmation_token) VALUES
  (pg_temp.i('bA'), pg_temp.i('owner'), 'Client A', 'a@x.test', now() + interval '1 day', pg_temp.i('svcA'), pg_temp.i('locA'), pg_temp.i('cliA'), pg_temp.i('emp')::text, 'tokA'),
  (pg_temp.i('bB'), pg_temp.i('owner'), 'Client B', 'b@x.test', now() + interval '1 day', pg_temp.i('svcB'), pg_temp.i('locB'), pg_temp.i('cliB'), pg_temp.i('emp2')::text, 'tokB'),
  (pg_temp.i('bSvc'), pg_temp.i('owner'), 'Client A', 'a@x.test', now() + interval '2 days', pg_temp.i('svcA'), NULL, pg_temp.i('cliA'), NULL, 'tokS'),
  (pg_temp.i('bNone'), pg_temp.i('owner'), 'Client B', 'b@x.test', now() + interval '2 days', NULL, NULL, pg_temp.i('cliB'), NULL, 'tokN'),
  (pg_temp.i('bOther'), pg_temp.i('other'), 'Elsewhere', 'e@x.test', now() + interval '1 day', NULL, NULL, NULL, NULL, 'tokO');
INSERT INTO public.class_sessions(id, user_id, name, starts_at, duration_minutes, capacity, location_id) VALUES
  (pg_temp.i('clsA'), pg_temp.i('owner'), 'Class A', now() + interval '1 day', 60, 5, pg_temp.i('locA')), (pg_temp.i('clsB'), pg_temp.i('owner'), 'Class B', now() + interval '1 day', 60, 5, pg_temp.i('locB'));
INSERT INTO public.team_members(owner_id, member_id, email, access, permissions, location_ids, own_bookings_only, employee_id)
SELECT pg_temp.i('owner'), pg_temp.i(k), k || '@team-access.test', a, p::jsonb, l, o, e FROM (VALUES
  ('full', 'full', '{}', '{}'::uuid[], false, NULL::uuid),
  ('branch', 'custom', '{"overview":true,"bookings":true,"clients":true,"services":true,"scan":true}', ARRAY[pg_temp.i('locA')], false, NULL),
  ('desk', 'custom', '{"bookings":true,"services":false}', '{}', false, NULL),
  ('scan', 'custom', '{"scan":true}', ARRAY[pg_temp.i('locA')], false, NULL),
  ('own', 'custom', '{"overview":true,"bookings":true,"clients":true}', '{}', true, pg_temp.i('emp')),
  ('viewer', 'custom', '{"overview":true}', '{}', false, NULL),
  ('unlinked', 'custom', '{"bookings":true,"clients":true}', '{}', true, NULL),
  ('svc_only', 'custom', '{"services":true}', '{}', false, NULL)) v(k, a, p, l, o, e);

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  o text := quote_literal(pg_temp.i('owner'));
  r record;
  add_booking text := 'INSERT INTO public.bookings(user_id, customer_name, customer_email, starts_at, location_id, staff_id) VALUES (%L, ''T'', '''', now() - interval ''1 hour'', %L, %L) RETURNING id';
BEGIN
  -- Rows each account can read.
  FOR r IN SELECT * FROM (VALUES
    --            bookings clients locations services classes
    ('owner',      4, 3, 2, 3, 2), ('full',     4, 3, 2, 3, 2), ('branch', 2, 1, 1, 2, 1), ('desk', 4, 2, 2, 3, 2),
    ('scan',       0, 0, 1, 2, 0), ('own',      1, 1, 2, 3, 0), ('viewer', 4, 0, 2, 3, 0), ('unlinked', 0, 0, 2, 3, 0),
    ('svc_only',   0, 0, 2, 3, 0), ('other',    1, 0, 0, 0, 0)) t(who, b, c, l, s, cl)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(r.who || ' bookings', (SELECT count(*) FROM public.bookings WHERE id IN (SELECT id FROM ids)), r.b);
    PERFORM pg_temp.eq(r.who || ' clients', (SELECT count(*) FROM public.imported_clients WHERE id IN (SELECT id FROM ids)), r.c);
    PERFORM pg_temp.eq(r.who || ' locations', (SELECT count(*) FROM public.locations WHERE id IN (SELECT id FROM ids)), r.l);
    PERFORM pg_temp.eq(r.who || ' services', (SELECT count(*) FROM public.services WHERE id IN (SELECT id FROM ids)), r.s);
    PERFORM pg_temp.eq(r.who || ' classes', (SELECT count(*) FROM public.class_sessions WHERE id IN (SELECT id FROM ids)), r.cl);
  END LOOP;

  -- Changing and deleting bookings.
  FOR r IN SELECT * FROM (VALUES ('owner', 4), ('full', 4), ('branch', 2), ('desk', 4), ('scan', 0), ('own', 1), ('viewer', 0), ('svc_only', 0), ('other', 0)) t(who, n)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(r.who || ' booking update', pg_temp.try('UPDATE public.bookings SET notes = ''x'' WHERE user_id = ' || o), r.n);
    PERFORM pg_temp.eq(r.who || ' booking delete', pg_temp.try('DELETE FROM public.bookings WHERE user_id = ' || o), r.n);
  END LOOP;

  -- Adding bookings (past start, so the public booking rule cannot allow it).
  FOR r IN SELECT * FROM (VALUES
    ('owner', NULL, NULL, 1), ('full', NULL, NULL, 1), ('desk', 'locB', NULL, 1), ('branch', 'locA', NULL, 1), ('branch', 'locB', NULL, -1), ('branch', NULL, NULL, -1),
    ('own', 'locB', 'emp', 1), ('own', 'locB', 'emp2', -1), ('own', NULL, NULL, -1), ('viewer', 'locA', NULL, -1), ('scan', 'locA', NULL, -1)) t(who, loc, staff, n)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(format('%s adds booking at %s with %s', r.who, r.loc, r.staff), pg_temp.try(format(add_booking, pg_temp.i('owner'), pg_temp.i(r.loc), pg_temp.i(r.staff))), r.n);
  END LOOP;
  PERFORM pg_temp.act('branch');
  PERFORM pg_temp.eq('branch moves booking away', pg_temp.try(format('UPDATE public.bookings SET location_id = %L WHERE id = %L', pg_temp.i('locB'), pg_temp.i('bA'))), -1);

  -- Clients: a new one is visible to whoever added it, and edits need the Clients section.
  FOR r IN SELECT * FROM (VALUES ('branch', 1, 1), ('desk', 1, 0), ('own', 1, 1), ('full', 1, 3), ('viewer', -1, 0), ('scan', -1, 0)) t(who, ins, upd)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(r.who || ' adds client', pg_temp.try(format('INSERT INTO public.imported_clients(user_id, name) VALUES (%L, ''New'') RETURNING id', pg_temp.i('owner'))), r.ins);
    PERFORM pg_temp.eq(r.who || ' edits clients', pg_temp.try('UPDATE public.imported_clients SET notes = ''x'' WHERE user_id = ' || o), r.upd);
  END LOOP;
  PERFORM pg_temp.act('branch');
  IF public.find_client_by_phone(pg_temp.i('owner'), '010 0000 0002') IS DISTINCT FROM pg_temp.i('cliB') THEN RAISE EXCEPTION 'FAILED find by phone'; END IF;
  PERFORM pg_temp.act('other');
  IF public.find_client_by_phone(pg_temp.i('owner'), '01000000002') IS NOT NULL THEN RAISE EXCEPTION 'FAILED find by phone across businesses'; END IF;

  -- Services, locations, categories, employees.
  FOR r IN SELECT * FROM (VALUES ('owner', 3, 2, 1, 2, 2), ('full', 3, 2, 1, 2, 2), ('svc_only', 3, 2, 1, 2, 2), ('branch', 1, 1, 0, 0, 0), ('desk', 0, 0, 0, 0, 0), ('own', 0, 0, 0, 0, 0)) t(who, s, l, c, e, ld)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(r.who || ' edits services', pg_temp.try('UPDATE public.services SET description = ''x'' WHERE user_id = ' || o), r.s);
    PERFORM pg_temp.eq(r.who || ' edits locations', pg_temp.try('UPDATE public.locations SET address = ''x'' WHERE user_id = ' || o), r.l);
    PERFORM pg_temp.eq(r.who || ' edits categories', pg_temp.try('UPDATE public.service_categories SET description = ''x'' WHERE user_id = ' || o), r.c);
    PERFORM pg_temp.eq(r.who || ' edits employees', pg_temp.try('UPDATE public.employees SET email = ''x@x.test'' WHERE user_id = ' || o), r.e);
    PERFORM pg_temp.eq(r.who || ' deletes locations', pg_temp.try('DELETE FROM public.locations WHERE user_id = ' || o), r.ld);
  END LOOP;

  -- Nobody can widen their own access or read invitations.
  PERFORM pg_temp.act('branch');
  PERFORM pg_temp.eq('widen own access', pg_temp.try('UPDATE public.team_members SET access = ''full'''), -1);
  PERFORM pg_temp.eq('read invites', pg_temp.try('SELECT * FROM public.team_invites'), -1);

  -- QR check-in.
  FOR r IN SELECT * FROM (VALUES ('scan', 'bA', 'tokA', 1), ('scan', 'bA', 'wrong', -1), ('scan', 'bB', 'tokB', -1), ('scan', 'bOther', 'tokO', -1), ('desk', 'bB', 'tokB', 1),
    ('viewer', 'bA', 'tokA', -1), ('own', 'bA', 'tokA', 1), ('own', 'bB', 'tokB', -1), ('owner', 'bNone', 'tokN', 1), ('other', 'bA', 'tokA', -1)) t(who, bk, tok, n)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(format('%s checks in %s', r.who, r.bk), pg_temp.try(format('SELECT * FROM public.check_in_booking(%L, %L)', pg_temp.i(r.bk), r.tok)), r.n);
  END LOOP;

  -- Studio functions follow the same limits.
  FOR r IN SELECT * FROM (VALUES ('owner', 'clsB', 1), ('branch', 'clsA', 1), ('branch', 'clsB', -1), ('own', 'clsA', -1), ('viewer', 'clsA', -1)) t(who, cls, n)
  LOOP
    PERFORM pg_temp.act(r.who);
    PERFORM pg_temp.eq(format('%s cancels %s', r.who, r.cls), pg_temp.try(format('SELECT public.studio_cancel_session(%L)', pg_temp.i(r.cls))), r.n);
  END LOOP;
END $$;
ROLLBACK;
SELECT 'team access checks passed' AS result;
