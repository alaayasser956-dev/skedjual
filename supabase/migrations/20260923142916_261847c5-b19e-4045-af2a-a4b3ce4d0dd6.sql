CREATE POLICY "Admins can view all clients"
ON public.imported_clients
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));