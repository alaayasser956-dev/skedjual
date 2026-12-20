DROP POLICY IF EXISTS "Public creates bookings" ON public.bookings;
CREATE POLICY "Anyone creates bookings" ON public.bookings
FOR INSERT
TO anon, authenticated
WITH CHECK (
  (starts_at > now())
  AND (EXISTS (SELECT 1 FROM profiles p WHERE p.id = bookings.user_id))
  AND (char_length(customer_name) BETWEEN 1 AND 200)
  AND (char_length(customer_email) BETWEEN 3 AND 320)
  AND (status = 'pending'::booking_status)
);
GRANT SELECT ON public.profiles TO anon;