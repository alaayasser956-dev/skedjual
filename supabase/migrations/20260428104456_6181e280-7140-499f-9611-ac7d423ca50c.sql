-- Add custom slug, working hours, slot interval, and per-slot capacity to profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS slug text UNIQUE,
  ADD COLUMN IF NOT EXISTS working_hours jsonb NOT NULL DEFAULT '{
    "0": {"enabled": false, "open": "09:00", "close": "17:00"},
    "1": {"enabled": true,  "open": "09:00", "close": "17:00"},
    "2": {"enabled": true,  "open": "09:00", "close": "17:00"},
    "3": {"enabled": true,  "open": "09:00", "close": "17:00"},
    "4": {"enabled": true,  "open": "09:00", "close": "17:00"},
    "5": {"enabled": true,  "open": "09:00", "close": "17:00"},
    "6": {"enabled": false, "open": "09:00", "close": "17:00"}
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS slot_interval_minutes integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS slot_capacity integer NOT NULL DEFAULT 1;

-- Slug validation (lowercase alnum + dash, 3-40 chars)
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_slug_format_ck;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_slug_format_ck
  CHECK (slug IS NULL OR slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$');

-- Sanity checks
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_slot_interval_ck;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_slot_interval_ck
  CHECK (slot_interval_minutes BETWEEN 5 AND 240);

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_slot_capacity_ck;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_slot_capacity_ck
  CHECK (slot_capacity BETWEEN 1 AND 100);

-- Backfill slugs from business_name / email
CREATE OR REPLACE FUNCTION public.generate_unique_slug(base_text text)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  base text;
  candidate text;
  n int := 0;
BEGIN
  base := lower(regexp_replace(coalesce(base_text, ''), '[^a-zA-Z0-9]+', '-', 'g'));
  base := regexp_replace(base, '(^-+|-+$)', '', 'g');
  IF base IS NULL OR length(base) < 3 THEN
    base := 'biz-' || substr(md5(random()::text), 1, 6);
  END IF;
  IF length(base) > 30 THEN base := substr(base, 1, 30); END IF;
  candidate := base;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE slug = candidate) LOOP
    n := n + 1;
    candidate := base || '-' || n::text;
  END LOOP;
  RETURN candidate;
END;
$$;

-- Backfill existing rows
UPDATE public.profiles
SET slug = public.generate_unique_slug(COALESCE(NULLIF(business_name, ''), split_part(email, '@', 1)))
WHERE slug IS NULL;

-- Update new-user trigger to assign a slug automatically
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  biz text;
BEGIN
  biz := COALESCE(NEW.raw_user_meta_data->>'business_name', '');
  INSERT INTO public.profiles (id, email, business_name, full_name, slug)
  VALUES (
    NEW.id,
    NEW.email,
    biz,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    public.generate_unique_slug(COALESCE(NULLIF(biz, ''), split_part(NEW.email, '@', 1)))
  );
  INSERT INTO public.subscriptions (user_id, tier, status)
  VALUES (NEW.id, 'starter', 'none');
  RETURN NEW;
END;
$$;

-- Public RPC to compute slot availability for a given business + date.
-- Returns slots derived from working_hours / slot_interval / services,
-- with taken counts so the booking page can cross out full slots.
CREATE OR REPLACE FUNCTION public.get_slot_counts(
  p_business_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
RETURNS TABLE(starts_at timestamptz, taken_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    date_trunc('minute', b.starts_at) AS starts_at,
    count(*)::bigint AS taken_count
  FROM public.bookings b
  WHERE b.user_id = p_business_id
    AND b.status <> 'cancelled'
    AND b.starts_at >= p_from
    AND b.starts_at < p_to
  GROUP BY 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_slot_counts(uuid, timestamptz, timestamptz) TO anon, authenticated;

-- Public RPC to resolve a business by slug (anon can't normally select by slug filter,
-- but profiles already allow public SELECT, so a simple lookup works. Keep for convenience.)
CREATE OR REPLACE FUNCTION public.get_business_by_slug(p_slug text)
RETURNS TABLE (
  id uuid,
  email text,
  business_name text,
  logo_url text,
  currency text,
  slug text,
  working_hours jsonb,
  slot_interval_minutes integer,
  slot_capacity integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, email, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity
  FROM public.profiles
  WHERE slug = p_slug
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_business_by_slug(text) TO anon, authenticated;

-- Also expose an ID-based lookup with the new settings fields for the existing /book/:id route
CREATE OR REPLACE FUNCTION public.get_business_by_id(p_id uuid)
RETURNS TABLE (
  id uuid,
  email text,
  business_name text,
  logo_url text,
  currency text,
  slug text,
  working_hours jsonb,
  slot_interval_minutes integer,
  slot_capacity integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, email, business_name, logo_url, currency, slug,
         working_hours, slot_interval_minutes, slot_capacity
  FROM public.profiles
  WHERE id = p_id
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_business_by_id(uuid) TO anon, authenticated;
