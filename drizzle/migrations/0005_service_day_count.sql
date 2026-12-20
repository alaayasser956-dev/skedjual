CREATE OR REPLACE FUNCTION public.get_service_day_count(p_business_id uuid, p_service_id uuid, p_from timestamptz, p_to timestamptz)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::bigint FROM public.bookings b
  WHERE b.user_id = p_business_id AND b.service_id = p_service_id
    AND b.status <> 'cancelled' AND b.starts_at >= p_from AND b.starts_at < p_to;
$$;
GRANT EXECUTE ON FUNCTION public.get_service_day_count(uuid, uuid, timestamptz, timestamptz) TO anon, authenticated;