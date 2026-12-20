
-- Fix search_path on set_updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- Revoke execute on SECURITY DEFINER trigger function from public/authenticated/anon
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Tighten public bookings INSERT policy: require valid business + future date
DROP POLICY IF EXISTS "Public creates bookings" ON public.bookings;
CREATE POLICY "Public creates bookings" ON public.bookings
  FOR INSERT TO anon WITH CHECK (
    starts_at > now()
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = bookings.user_id)
    AND char_length(customer_name) BETWEEN 1 AND 200
    AND char_length(customer_email) BETWEEN 3 AND 320
    AND status = 'pending'
  );
