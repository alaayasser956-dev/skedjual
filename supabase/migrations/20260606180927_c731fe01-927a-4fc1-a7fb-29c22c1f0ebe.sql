
-- 1. Remove public anon SELECT on services; expose via SECURITY DEFINER RPC scoped to business
DROP POLICY IF EXISTS "Public views active services" ON public.services;

CREATE OR REPLACE FUNCTION public.get_active_services_for_business(p_business_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  description text,
  duration_minutes integer,
  price_cents integer,
  slot_interval_minutes integer,
  slot_capacity integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name, description, duration_minutes, price_cents,
         slot_interval_minutes, slot_capacity
  FROM public.services
  WHERE user_id = p_business_id
    AND is_active = true
  ORDER BY created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_active_services_for_business(uuid) TO anon, authenticated;

-- 2. Ensure bookings.service_id (when provided) belongs to bookings.user_id
DROP POLICY IF EXISTS "Anyone creates bookings" ON public.bookings;
CREATE POLICY "Anyone creates bookings" ON public.bookings
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    starts_at > now()
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = bookings.user_id)
    AND char_length(customer_name) BETWEEN 1 AND 200
    AND char_length(customer_email) BETWEEN 3 AND 320
    AND status = 'pending'::booking_status
    AND (
      service_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.services s
        WHERE s.id = bookings.service_id
          AND s.user_id = bookings.user_id
          AND s.is_active = true
      )
    )
  );

-- 3. Remove anonymous upload to booking-images (only authenticated dashboard uploads)
DROP POLICY IF EXISTS "Public uploads booking images" ON storage.objects;
CREATE POLICY "Authenticated uploads booking images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'business-assets'
    AND (storage.foldername(name))[1] = 'booking-images'
    AND (auth.uid())::text = (storage.foldername(name))[2]
  );

-- 4. Explicit deny on subscriptions self-modification by authenticated users
CREATE POLICY "Deny user updates on subscriptions" ON public.subscriptions
  AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (false) WITH CHECK (false);

CREATE POLICY "Deny user inserts on subscriptions" ON public.subscriptions
  AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (false);

CREATE POLICY "Deny user deletes on subscriptions" ON public.subscriptions
  AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (false);
