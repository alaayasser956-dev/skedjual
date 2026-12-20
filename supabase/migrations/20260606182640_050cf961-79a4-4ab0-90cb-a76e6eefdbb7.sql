CREATE OR REPLACE FUNCTION public.profile_exists(p_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_id);
$$;

DROP POLICY IF EXISTS "Anyone creates bookings" ON public.bookings;

CREATE POLICY "Anyone creates bookings"
ON public.bookings
FOR INSERT
TO anon, authenticated
WITH CHECK (
  starts_at > now()
  AND public.profile_exists(user_id)
  AND char_length(customer_name) BETWEEN 1 AND 200
  AND char_length(customer_email) BETWEEN 3 AND 320
  AND status = 'pending'::booking_status
  AND (service_id IS NULL OR public.service_belongs_to_business(service_id, user_id))
);