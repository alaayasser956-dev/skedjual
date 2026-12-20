CREATE OR REPLACE FUNCTION public.get_booking_categories_for_business(p_business_id uuid)
RETURNS TABLE(id uuid, name text, description text, location_ids uuid[], sort_order integer, location_sort jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.name, c.description, c.location_ids, c.sort_order, c.location_sort
  FROM public.service_categories c
  JOIN public.profiles p ON p.id = c.user_id
  WHERE c.user_id = p_business_id
    AND p.is_active = true
    AND p.approval_status = 'approved'
    AND EXISTS (
      SELECT 1 FROM public.services s
      WHERE s.user_id = c.user_id AND s.category_id = c.id AND s.is_active = true
    )
  ORDER BY c.sort_order ASC, c.created_at ASC;
$$;
REVOKE ALL ON FUNCTION public.get_booking_categories_for_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_booking_categories_for_business(uuid) TO anon, authenticated, service_role;
DROP POLICY IF EXISTS "Anyone can read service categories" ON public.service_categories;
REVOKE SELECT ON public.service_categories FROM anon;
DROP POLICY IF EXISTS "Public reads business-assets" ON storage.objects;
CREATE POLICY "Users read own business assets"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'business-assets' AND (SELECT auth.uid()::text) = (storage.foldername(name))[1]);