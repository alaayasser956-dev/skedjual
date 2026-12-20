ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS slot_interval_minutes integer,
  ADD COLUMN IF NOT EXISTS slot_capacity integer;