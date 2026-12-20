-- 1. Permanent client identifiers + matching keys
ALTER TABLE public.imported_clients
  ADD COLUMN IF NOT EXISTS client_seq integer,
  ADD COLUMN IF NOT EXISTS client_code text,
  ADD COLUMN IF NOT EXISTS phone_digits text GENERATED ALWAYS AS (nullif(regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g'), '')) STORED,
  ADD COLUMN IF NOT EXISTS name_key text GENERATED ALWAYS AS (lower(btrim(coalesce(name,'')))) STORED;

-- Backfill sequence numbers in upload order
WITH ordered AS (
  SELECT id, row_number() OVER (PARTITION BY user_id ORDER BY created_at, id) AS rn
  FROM public.imported_clients
)
UPDATE public.imported_clients ic
SET client_seq = o.rn,
    client_code = 'CL-' || lpad(o.rn::text, 7, '0')
FROM ordered o
WHERE ic.id = o.id AND ic.client_seq IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS imported_clients_user_seq_idx ON public.imported_clients (user_id, client_seq);
CREATE UNIQUE INDEX IF NOT EXISTS imported_clients_user_code_idx ON public.imported_clients (user_id, client_code);
CREATE INDEX IF NOT EXISTS imported_clients_user_phone_idx ON public.imported_clients (user_id, phone_digits);
CREATE INDEX IF NOT EXISTS imported_clients_user_name_idx ON public.imported_clients (user_id, name_key);
CREATE INDEX IF NOT EXISTS imported_clients_user_email_idx ON public.imported_clients (user_id, lower(email));

-- 2. Assign the next client code per business
CREATE OR REPLACE FUNCTION public.assign_client_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.client_seq IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('client_seq:' || NEW.user_id::text));
    SELECT coalesce(max(client_seq), 0) + 1 INTO NEW.client_seq
    FROM public.imported_clients WHERE user_id = NEW.user_id;
  END IF;
  IF NEW.client_code IS NULL THEN
    NEW.client_code := 'CL-' || lpad(NEW.client_seq::text, 7, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS imported_clients_assign_code ON public.imported_clients;
CREATE TRIGGER imported_clients_assign_code
BEFORE INSERT ON public.imported_clients
FOR EACH ROW EXECUTE FUNCTION public.assign_client_code();

-- 3. Link bookings to a client profile
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS client_ref uuid REFERENCES public.imported_clients(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS bookings_client_ref_idx ON public.bookings (client_ref);

CREATE OR REPLACE FUNCTION public.resolve_booking_client()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_digits text;
  v_name text;
BEGIN
  IF NEW.client_ref IS NOT NULL THEN RETURN NEW; END IF;

  v_digits := nullif(regexp_replace(coalesce(NEW.customer_phone,''), '[^0-9]', '', 'g'), '');
  v_name := lower(btrim(coalesce(NEW.customer_name,'')));

  SELECT id INTO v_id FROM public.imported_clients
  WHERE user_id = NEW.user_id AND lower(email) = lower(btrim(NEW.customer_email))
  ORDER BY created_at LIMIT 1;

  IF v_id IS NULL AND v_digits IS NOT NULL AND length(v_digits) >= 7 THEN
    SELECT id INTO v_id FROM public.imported_clients
    WHERE user_id = NEW.user_id AND phone_digits = v_digits
    ORDER BY created_at LIMIT 1;
  END IF;

  IF v_id IS NULL AND v_name <> '' THEN
    SELECT id INTO v_id FROM public.imported_clients
    WHERE user_id = NEW.user_id AND name_key = v_name
    ORDER BY created_at LIMIT 1;
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO public.imported_clients (user_id, name, email, phone)
    VALUES (
      NEW.user_id,
      coalesce(nullif(btrim(NEW.customer_name), ''), split_part(NEW.customer_email, '@', 1)),
      lower(btrim(NEW.customer_email)),
      nullif(btrim(coalesce(NEW.customer_phone,'')), '')
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.imported_clients
    SET phone = coalesce(phone, nullif(btrim(coalesce(NEW.customer_phone,'')), '')),
        updated_at = now()
    WHERE id = v_id;
  END IF;

  NEW.client_ref := v_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bookings_resolve_client ON public.bookings;
CREATE TRIGGER bookings_resolve_client
BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.resolve_booking_client();

-- 4. Backfill existing bookings
DO $$
DECLARE
  b record;
  v_id uuid;
  v_digits text;
  v_name text;
BEGIN
  FOR b IN SELECT id, user_id, customer_name, customer_email, customer_phone FROM public.bookings WHERE client_ref IS NULL ORDER BY created_at, id LOOP
    v_digits := nullif(regexp_replace(coalesce(b.customer_phone,''), '[^0-9]', '', 'g'), '');
    v_name := lower(btrim(coalesce(b.customer_name,'')));
    v_id := NULL;

    SELECT id INTO v_id FROM public.imported_clients
    WHERE user_id = b.user_id AND lower(email) = lower(btrim(b.customer_email)) ORDER BY created_at LIMIT 1;

    IF v_id IS NULL AND v_digits IS NOT NULL AND length(v_digits) >= 7 THEN
      SELECT id INTO v_id FROM public.imported_clients
      WHERE user_id = b.user_id AND phone_digits = v_digits ORDER BY created_at LIMIT 1;
    END IF;

    IF v_id IS NULL AND v_name <> '' THEN
      SELECT id INTO v_id FROM public.imported_clients
      WHERE user_id = b.user_id AND name_key = v_name ORDER BY created_at LIMIT 1;
    END IF;

    IF v_id IS NULL THEN
      INSERT INTO public.imported_clients (user_id, name, email, phone)
      VALUES (
        b.user_id,
        coalesce(nullif(btrim(b.customer_name), ''), split_part(b.customer_email, '@', 1)),
        lower(btrim(b.customer_email)),
        nullif(btrim(coalesce(b.customer_phone,'')), '')
      )
      RETURNING id INTO v_id;
    END IF;

    UPDATE public.bookings SET client_ref = v_id WHERE id = b.id;
  END LOOP;
END;
$$;