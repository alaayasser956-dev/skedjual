
-- 1) Remove the redundant booking-images upload policy (covered by Users upload own business assets now that path is <uid>/booking-images/...)
DROP POLICY IF EXISTS "Authenticated uploads booking images" ON storage.objects;

-- 2) Tighten public bookings insert policy with email format + bounded optional fields
DROP POLICY IF EXISTS "Public can create bookings" ON public.bookings;

CREATE POLICY "Public can create bookings"
ON public.bookings
FOR INSERT
TO anon, authenticated
WITH CHECK (
  starts_at > now()
  AND profile_exists(user_id)
  AND char_length(customer_name) BETWEEN 1 AND 200
  AND char_length(customer_email) BETWEEN 3 AND 320
  AND customer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  AND (customer_phone IS NULL OR char_length(customer_phone) <= 40)
  AND (notes IS NULL OR char_length(notes) <= 2000)
  AND status = 'pending'::booking_status
  AND (service_id IS NULL OR service_belongs_to_business(service_id, user_id))
);
