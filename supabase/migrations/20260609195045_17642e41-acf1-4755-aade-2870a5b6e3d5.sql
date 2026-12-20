ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS reminder_hours_before integer NOT NULL DEFAULT 12
  CHECK (reminder_hours_before BETWEEN 1 AND 12);