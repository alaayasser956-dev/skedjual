DROP POLICY IF EXISTS "only_one" ON public.bookings;
DROP POLICY IF EXISTS "test_public_all" ON public.bookings;

CREATE POLICY "Users view own bookings" ON public.bookings
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users update own bookings" ON public.bookings
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own bookings" ON public.bookings
  FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins view all bookings" ON public.bookings
  FOR SELECT TO authenticated USING (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Admins update all bookings" ON public.bookings
  FOR UPDATE TO authenticated USING (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "Admins delete all bookings" ON public.bookings
  FOR DELETE TO authenticated USING (has_role(auth.uid(),'admin'::app_role));

-- Single INSERT policy that covers both anonymous bookers and signed-in owners
CREATE POLICY "Public can create bookings" ON public.bookings
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    starts_at > now()
    AND public.profile_exists(user_id)
    AND char_length(customer_name) BETWEEN 1 AND 200
    AND char_length(customer_email) BETWEEN 3 AND 320
    AND status = 'pending'::booking_status
    AND (service_id IS NULL OR public.service_belongs_to_business(service_id, user_id))
  );

DROP FUNCTION IF EXISTS public._test_insert();
DROP FUNCTION IF EXISTS public._whoami();
DROP FUNCTION IF EXISTS public._diag_anon();