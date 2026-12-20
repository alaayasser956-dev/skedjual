ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Update the get_active_services_for_business RPC is not strictly needed if we filter in JS,
-- but if we wanted to do it in SQL we could. However, staff_members is JSONB,
-- so filtering it in the RPC is complex. Filtering in JS is easier.
