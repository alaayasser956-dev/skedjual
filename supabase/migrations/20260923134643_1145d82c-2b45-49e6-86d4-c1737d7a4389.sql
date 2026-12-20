REVOKE EXECUTE ON FUNCTION public.business_owner_id(uuid) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_business_member(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_full_business_access(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_business_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_full_business_access(uuid) TO authenticated;