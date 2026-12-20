CREATE OR REPLACE FUNCTION public._diag_anon() RETURNS jsonb 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE r jsonb;
BEGIN
  SET LOCAL ROLE anon;
  SELECT jsonb_build_object(
    'gt_now', ('2027-01-01T10:00:00Z'::timestamptz > now()),
    'prof', public.profile_exists('6bb5e8cd-c200-460a-8d17-ec4ddd4ddf2f'::uuid),
    'svc', public.service_belongs_to_business('409d5f8b-f6d3-4108-8320-c7d305c6858a'::uuid,'6bb5e8cd-c200-460a-8d17-ec4ddd4ddf2f'::uuid),
    'usr', current_user
  ) INTO r;
  RETURN r;
END;
$$;