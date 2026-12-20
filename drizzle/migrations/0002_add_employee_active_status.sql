ALTER TABLE public.employees
ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.employees.is_active IS 'Controls whether the employee can be selected for new public bookings.';