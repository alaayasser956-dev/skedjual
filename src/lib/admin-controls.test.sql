-- Checks the per-business switches, the last-admin rule and who can read the admin data.
-- Run as the database owner. It makes its own accounts and rolls everything back; no messages are sent.
BEGIN;
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO ids(k) VALUES ('admin'),('admin2'),('owner'),('team'),('other'),('loc'),('svc'),('cat'),('cli'),('bk'),('osvc');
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
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM::bigint; WHEN insufficient_privilege OR raise_exception THEN RETURN -1; END;
END $$;
-- Sets one switch as the platform admin, then goes back to whoever was signed in.
CREATE FUNCTION pg_temp.sw(k text, v boolean) RETURNS void LANGUAGE plpgsql AS $$
DECLARE who text;
BEGIN
  SELECT ids.k INTO who FROM ids WHERE id = auth.uid();
  PERFORM pg_temp.act('admin');
  UPDATE public.profiles SET features = features || jsonb_build_object(k, v) WHERE id = pg_temp.i('owner');
  PERFORM pg_temp.act(who);
END $$;

INSERT INTO auth.users(id, email) SELECT id, k || '@admin-controls.test' FROM ids WHERE k IN ('admin','admin2','owner','team','other');
INSERT INTO public.profiles(id, email) SELECT id, k || '@admin-controls.test' FROM ids WHERE k IN ('admin','admin2','owner','team','other') ON CONFLICT DO NOTHING;
UPDATE public.profiles SET approval_status = 'approved' WHERE id IN (SELECT id FROM ids);
INSERT INTO public.team_members(owner_id, member_id, email, access, permissions) VALUES (pg_temp.i('owner'), pg_temp.i('team'), 't@x.test', 'full', '{}');
INSERT INTO public.locations(id, user_id, name) VALUES (pg_temp.i('loc'), pg_temp.i('owner'), 'A');
INSERT INTO public.service_categories(id, user_id, name) VALUES (pg_temp.i('cat'), pg_temp.i('owner'), 'C');
INSERT INTO public.services(id, user_id, name, duration_minutes, price_cents) VALUES (pg_temp.i('svc'), pg_temp.i('owner'), 'S', 30, 0), (pg_temp.i('osvc'), pg_temp.i('other'), 'O', 30, 0);
INSERT INTO public.imported_clients(id, user_id, name, email) VALUES (pg_temp.i('cli'), pg_temp.i('owner'), 'Client', 'c@x.test');
INSERT INTO public.bookings(id, user_id, customer_name, customer_email, starts_at, service_id, client_ref, confirmation_token)
  VALUES (pg_temp.i('bk'), pg_temp.i('owner'), 'Client', 'c@x.test', now() + interval '1 day', pg_temp.i('svc'), pg_temp.i('cli'), 'tok');

-- The last-admin rule, starting from a single admin.
INSERT INTO public.user_roles(user_id, role) VALUES (pg_temp.i('admin'), 'admin'), (pg_temp.i('admin2'), 'admin');
DELETE FROM public.user_roles WHERE user_id NOT IN (pg_temp.i('admin'), pg_temp.i('admin2'));
SELECT pg_temp.eq('one of two admins can go', pg_temp.try(format('DELETE FROM public.user_roles WHERE user_id = %L', pg_temp.i('admin2'))), 1);
DELETE FROM public.user_roles WHERE user_id = pg_temp.i('admin2');
SELECT pg_temp.eq('the last admin stays', pg_temp.try(format('DELETE FROM public.user_roles WHERE user_id = %L', pg_temp.i('admin'))), -1);
SELECT pg_temp.eq('deleting the last admin''s login is refused', pg_temp.try(format('DELETE FROM auth.users WHERE id = %L', pg_temp.i('admin'))), -1);

INSERT INTO public.admin_activity(admin_id, admin_email, action) VALUES (pg_temp.i('admin'), 'a@x.test', 'test');

SET LOCAL ROLE authenticated;
CREATE TEMP TABLE w (name text, k text, q text) ON COMMIT DROP;
INSERT INTO w VALUES
  ('add booking', 'bookings_enabled', format('INSERT INTO public.bookings(user_id, customer_name, customer_email, starts_at, service_id, confirmation_token) VALUES (%L, ''N'', ''n@x.test'', now() + interval ''2 days'', %L, ''t2'')', pg_temp.i('owner'), pg_temp.i('svc'))),
  ('edit booking', 'bookings_enabled', format('UPDATE public.bookings SET notes = ''x'' WHERE id = %L', pg_temp.i('bk'))),
  ('delete booking', 'bookings_enabled', format('DELETE FROM public.bookings WHERE id = %L', pg_temp.i('bk'))),
  ('edit client', 'clients_enabled', format('UPDATE public.imported_clients SET name = ''x'' WHERE id = %L', pg_temp.i('cli'))),
  ('delete client', 'clients_enabled', format('DELETE FROM public.imported_clients WHERE id = %L', pg_temp.i('cli'))),
  ('add service', 'services_enabled', format('INSERT INTO public.services(user_id, name, duration_minutes, price_cents) VALUES (%L, ''N'', 30, 0)', pg_temp.i('owner'))),
  ('edit service', 'services_enabled', format('UPDATE public.services SET name = ''x'' WHERE id = %L', pg_temp.i('svc'))),
  ('delete service', 'services_enabled', format('DELETE FROM public.services WHERE id = %L', pg_temp.i('svc'))),
  ('edit location', 'services_enabled', format('UPDATE public.locations SET name = ''x'' WHERE id = %L', pg_temp.i('loc'))),
  ('edit category', 'services_enabled', format('UPDATE public.service_categories SET name = ''x'' WHERE id = %L', pg_temp.i('cat'))),
  ('add location', 'multi_location_enabled', format('INSERT INTO public.locations(user_id, name) VALUES (%L, ''B'')', pg_temp.i('owner'))),
  ('check in', 'qr_enabled', format('SELECT * FROM public.check_in_booking(%L, ''tok'')', pg_temp.i('bk')));

-- Each switch: allowed when on, refused (or no rows) when off, for the owner and a full-access team login.
DO $$
DECLARE r record; who text; n bigint;
BEGIN
  FOREACH who IN ARRAY ARRAY['owner','team'] LOOP
    PERFORM pg_temp.act(who);
    FOR r IN SELECT * FROM w LOOP
      n := pg_temp.try(r.q);
      IF n <> 1 THEN RAISE EXCEPTION 'FAILED % by % with the switch on: %', r.name, who, n; END IF;
      PERFORM pg_temp.sw(r.k, false);
      n := pg_temp.try(r.q);
      IF n > 0 THEN RAISE EXCEPTION 'FAILED % by % with the switch off: %', r.name, who, n; END IF;
      PERFORM pg_temp.sw(r.k, true);
    END LOOP;
  END LOOP;
END $$;

-- Clients stay findable for the booking form while Bookings is on, and closed when both are off.
SELECT pg_temp.act('owner'), pg_temp.sw('clients_enabled', false);
SELECT pg_temp.eq('booking form finds clients', (SELECT count(*) FROM public.imported_clients WHERE user_id = pg_temp.i('owner')), 1);
SELECT pg_temp.sw('bookings_enabled', false);
SELECT pg_temp.eq('client list closed', (SELECT count(*) FROM public.imported_clients WHERE user_id = pg_temp.i('owner')), 0);
-- Someone from this business booking on another business's public page is a customer there.
SELECT pg_temp.eq('books elsewhere', pg_temp.try(format('INSERT INTO public.bookings(user_id, customer_name, customer_email, starts_at, service_id, confirmation_token) VALUES (%L, ''N'', ''n@x.test'', now() + interval ''2 days'', %L, ''t3'')', pg_temp.i('other'), pg_temp.i('osvc'))), 1);

-- Owners can't turn switches back on, but keep their own reminder choice.
SELECT pg_temp.eq('owner can''t turn a switch on', pg_temp.try(format('UPDATE public.profiles SET features = features || ''{"bookings_enabled": true}'' WHERE id = %L', pg_temp.i('owner'))), -1);
SELECT pg_temp.eq('owner reminder choice', pg_temp.try(format('UPDATE public.profiles SET features = features || ''{"reminders_off_by_owner": true}'' WHERE id = %L', pg_temp.i('owner'))), 1);
SELECT pg_temp.sw('email_reminders_enabled', false);
UPDATE public.profiles SET features = features || '{"email_reminders_enabled": true}' WHERE id = pg_temp.i('owner');
SELECT pg_temp.eq('an old Settings page can''t turn reminders back on', (SELECT count(*) FROM public.profiles WHERE id = pg_temp.i('owner') AND features ->> 'email_reminders_enabled' = 'false'), 1);

-- Admin data is for admins.
SELECT pg_temp.eq('owner reads no activity', (SELECT count(*) FROM public.admin_activity), 0);
SELECT pg_temp.eq('owner gets no summary', pg_temp.try('SELECT * FROM public.admin_account_summary()'), -1);
SELECT pg_temp.act('admin');
SELECT pg_temp.eq('admin reads activity', (SELECT count(*) FROM public.admin_activity WHERE action = 'test'), 1);
SELECT pg_temp.eq('admin can''t edit activity', pg_temp.try('DELETE FROM public.admin_activity'), -1);
SELECT pg_temp.eq('team login belongs to its business', (SELECT count(*) FROM public.admin_account_summary() WHERE id = pg_temp.i('team') AND business_id = pg_temp.i('owner')), 1);
RESET ROLE;
UPDATE public.team_members SET invite_pending = true WHERE member_id = pg_temp.i('team');
SET LOCAL ROLE authenticated;
SELECT pg_temp.eq('an invited person who has not joined yet too', (SELECT count(*) FROM public.admin_account_summary() WHERE id = pg_temp.i('team') AND business_id = pg_temp.i('owner')), 1);
SELECT pg_temp.eq('business numbers', (SELECT count(*) FROM public.admin_account_summary() WHERE id = pg_temp.i('owner') AND business_id IS NULL AND team_count = 1 AND service_count = 1 AND client_count = 1 AND booking_count = 1 AND upcoming_count = 1), 1);
RESET ROLE;
SELECT 'admin control checks passed' AS result;
ROLLBACK;
