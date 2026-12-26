-- Scanning the QR of a cancelled booking is refused instead of marking it completed.
-- Only this one function changes; no table or saved booking is touched.
CREATE OR REPLACE FUNCTION public.check_in_booking(p_booking_id uuid, p_token text)
RETURNS TABLE(id uuid, customer_name text, customer_email text, starts_at timestamptz, duration_minutes integer, booking_code text, already_completed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE
  b public.bookings%ROWTYPE;
  v_done integer := 0;
BEGIN
  SELECT * INTO b FROM public.bookings bk WHERE bk.id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR b.user_id IS DISTINCT FROM public.team_section_owner(ARRAY['scan','bookings'])
     OR NOT public.is_active_account(b.user_id) OR NOT public.is_active_account(auth.uid()) THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.my_business_has(ARRAY['qr_enabled']) THEN
    RAISE EXCEPTION 'QR check-in is turned off for this business' USING ERRCODE = '42501';
  END IF;
  IF b.confirmation_token IS DISTINCT FROM p_token THEN
    RAISE EXCEPTION 'Invalid QR code' USING ERRCODE = '22023';
  END IF;
  IF NOT public.team_booking_in_scope(b.location_id, b.service_id, b.staff_id) THEN
    RAISE EXCEPTION 'This booking is outside your access' USING ERRCODE = '42501';
  END IF;
  -- A salon visit's ticket still works while any of its services is on.
  IF b.status = 'cancelled' AND NOT EXISTS (
    SELECT 1 FROM public.bookings bk WHERE bk.visit_id = b.visit_id AND bk.user_id = b.user_id AND bk.status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'This booking was cancelled' USING ERRCODE = 'P0001';
  END IF;
  IF b.status <> 'completed' THEN
    UPDATE public.bookings bk SET status = 'completed'
      WHERE bk.status IN ('pending', 'confirmed')
        AND (bk.id = b.id OR (bk.visit_id = b.visit_id AND bk.user_id = b.user_id));
    GET DIAGNOSTICS v_done = ROW_COUNT;
  END IF;
  RETURN QUERY SELECT b.id, b.customer_name, b.customer_email, b.starts_at, b.duration_minutes, b.booking_code, v_done = 0;
END;
$$;
