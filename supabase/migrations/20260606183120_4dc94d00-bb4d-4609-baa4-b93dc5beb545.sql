DROP POLICY IF EXISTS "Anyone creates bookings" ON public.bookings;
CREATE POLICY "Anyone creates bookings" ON public.bookings
FOR INSERT TO anon, authenticated
WITH CHECK (true);