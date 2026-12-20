CREATE OR REPLACE FUNCTION public.assign_client_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq integer;
BEGIN
  -- If a client ID was supplied (e.g. from a CSV import), keep it.
  IF NEW.client_seq IS NULL AND NEW.client_code IS NOT NULL THEN
    v_seq := nullif(regexp_replace(NEW.client_code, '[^0-9]', '', 'g'), '')::integer;
    IF v_seq IS NOT NULL AND v_seq > 0 THEN
      NEW.client_seq := v_seq;
    END IF;
  END IF;

  IF NEW.client_seq IS NULL THEN
    INSERT INTO public.client_seq_counters (user_id, last_seq)
    VALUES (NEW.user_id, 0)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.client_seq_counters
    SET last_seq = GREATEST(
          last_seq,
          (SELECT coalesce(max(client_seq), 0) FROM public.imported_clients WHERE user_id = NEW.user_id)
        ) + 1,
        updated_at = now()
    WHERE user_id = NEW.user_id
    RETURNING last_seq INTO NEW.client_seq;
  ELSE
    -- Keep the counter ahead of any explicitly supplied ID.
    INSERT INTO public.client_seq_counters (user_id, last_seq)
    VALUES (NEW.user_id, NEW.client_seq)
    ON CONFLICT (user_id) DO UPDATE
      SET last_seq = GREATEST(public.client_seq_counters.last_seq, EXCLUDED.last_seq),
          updated_at = now();
  END IF;

  NEW.client_code := 'CL-' || lpad(NEW.client_seq::text, 7, '0');
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.assign_client_code() FROM public, anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS imported_clients_user_seq_unique
  ON public.imported_clients (user_id, client_seq);