
DROP POLICY IF EXISTS "Team works with business bookings" ON public.bookings;
CREATE POLICY "Team works with business bookings" ON public.bookings FOR ALL TO authenticated
  USING (public.is_business_member(user_id) AND public.is_active_account(user_id) AND public.is_active_account((select auth.uid())))
  WITH CHECK (public.is_business_member(user_id) AND public.is_active_account(user_id) AND public.is_active_account((select auth.uid())));
