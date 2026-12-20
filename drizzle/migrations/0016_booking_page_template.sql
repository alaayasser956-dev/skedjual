ALTER TABLE public.profiles ADD COLUMN booking_template text NOT NULL DEFAULT 'classic';
ALTER TABLE public.profiles ADD CONSTRAINT profiles_booking_template_check CHECK (booking_template IN ('classic','glass','editorial','aurora'));

CREATE OR REPLACE FUNCTION public.get_booking_template_for_business(p_business_id uuid)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT booking_template FROM public.profiles
  WHERE id = p_business_id AND approval_status = 'approved' AND is_active = true
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_booking_template_for_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_booking_template_for_business(uuid) TO anon, authenticated, service_role;