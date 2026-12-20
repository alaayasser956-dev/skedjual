CREATE TABLE IF NOT EXISTS public.client_seq_counters (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seq integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.client_seq_counters TO service_role;
ALTER TABLE public.client_seq_counters ENABLE ROW LEVEL SECURITY;

INSERT INTO public.client_seq_counters (user_id, last_seq)
SELECT user_id, coalesce(max(client_seq), 0) FROM public.imported_clients GROUP BY user_id
ON CONFLICT (user_id) DO UPDATE SET last_seq = GREATEST(public.client_seq_counters.last_seq, EXCLUDED.last_seq);

CREATE OR REPLACE FUNCTION public.assign_client_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.client_seq IS NULL THEN
    INSERT INTO public.client_seq_counters (user_id, last_seq)
    VALUES (NEW.user_id, (SELECT coalesce(max(client_seq), 0) FROM public.imported_clients WHERE user_id = NEW.user_id))
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.client_seq_counters
    SET last_seq = GREATEST(
          last_seq,
          (SELECT coalesce(max(client_seq), 0) FROM public.imported_clients WHERE user_id = NEW.user_id)
        ) + 1,
        updated_at = now()
    WHERE user_id = NEW.user_id
    RETURNING last_seq INTO NEW.client_seq;
  END IF;

  IF NEW.client_code IS NULL THEN
    NEW.client_code := 'CL-' || lpad(NEW.client_seq::text, 7, '0');
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.assign_client_code() FROM public, anon, authenticated;

ALTER TABLE public.imported_clients ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.imported_clients DROP CONSTRAINT IF EXISTS imported_clients_user_id_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS imported_clients_user_email_unique
  ON public.imported_clients (user_id, lower(email)) WHERE email IS NOT NULL;
