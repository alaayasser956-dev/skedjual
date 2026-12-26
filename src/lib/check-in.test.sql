-- Checks scanning a ticket: open, already done and cancelled bookings, and a salon visit with one service cancelled.
-- Run as the database owner. It makes its own business and rolls everything back; no messages are sent.
BEGIN;
CREATE TEMP TABLE ids (k text PRIMARY KEY, id uuid NOT NULL DEFAULT gen_random_uuid());
INSERT INTO ids(k) VALUES ('owner'),('open'),('gone'),('visit'),('part1'),('part2'),('dead'),('dead1'),('dead2');
GRANT SELECT ON ids TO authenticated;
CREATE FUNCTION pg_temp.i(text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM ids WHERE k = $1 $$;
CREATE FUNCTION pg_temp.eq(what text, got anyelement, want anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION 'FAILED %: got %, wanted %', what, got, want; END IF; END $$;
-- 'first' or 'again' when the check-in worked, otherwise the database's message.
CREATE FUNCTION pg_temp.scan(k text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE done boolean;
BEGIN
  SELECT already_completed INTO done FROM public.check_in_booking(pg_temp.i(k), 'tok-' || k);
  RETURN CASE WHEN done THEN 'again' ELSE 'first' END;
EXCEPTION WHEN others THEN RETURN SQLERRM;
END $$;

INSERT INTO auth.users(id, email) VALUES (pg_temp.i('owner'), 'owner@checkin.test');
INSERT INTO public.profiles(id, email) VALUES (pg_temp.i('owner'), 'owner@checkin.test') ON CONFLICT DO NOTHING;
UPDATE public.profiles SET approval_status = 'approved', is_active = true WHERE id = pg_temp.i('owner');
INSERT INTO public.bookings(id, user_id, customer_name, customer_email, starts_at, duration_minutes, status, confirmation_token, visit_id)
SELECT pg_temp.i(k), pg_temp.i('owner'), k, 'c@checkin.test', now() + interval '1 day', 30, s::public.booking_status, 'tok-' || k, pg_temp.i(v)
FROM (VALUES ('open','confirmed',NULL), ('gone','cancelled',NULL), ('part1','cancelled','visit'), ('part2','confirmed','visit'),
  ('dead1','cancelled','dead'), ('dead2','cancelled','dead')) x(k, s, v);

SELECT set_config('request.jwt.claim.sub', pg_temp.i('owner')::text, true),
       set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('owner'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.eq('open', pg_temp.scan('open'), 'first');
  PERFORM pg_temp.eq('open twice', pg_temp.scan('open'), 'again');
  PERFORM pg_temp.eq('cancelled', pg_temp.scan('gone'), 'This booking was cancelled');
  PERFORM pg_temp.eq('visit, one service cancelled', pg_temp.scan('part1'), 'first');
  PERFORM pg_temp.eq('same visit again', pg_temp.scan('part1'), 'again');
  PERFORM pg_temp.eq('whole visit cancelled', pg_temp.scan('dead1'), 'This booking was cancelled');
END $$;
RESET ROLE;
DO $$ BEGIN
  PERFORM pg_temp.eq('statuses', (SELECT string_agg(customer_name || ' ' || status, ', ' ORDER BY customer_name) FROM public.bookings WHERE user_id = pg_temp.i('owner')),
    'dead1 cancelled, dead2 cancelled, gone cancelled, open completed, part1 cancelled, part2 completed');
END $$;
ROLLBACK;
SELECT 'check-in checks passed' AS result;
