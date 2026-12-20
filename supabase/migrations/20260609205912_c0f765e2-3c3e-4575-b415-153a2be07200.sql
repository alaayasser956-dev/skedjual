ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS location_address text,
  ADD COLUMN IF NOT EXISTS google_maps_url text;