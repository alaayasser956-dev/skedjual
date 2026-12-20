
-- 1. Profile fields for branding/settings
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS brand_color text,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS timezone text;

-- 2. Public read access to profile so public booking page works
DROP POLICY IF EXISTS "Public views business profile" ON public.profiles;
CREATE POLICY "Public views business profile"
ON public.profiles
FOR SELECT
TO anon, authenticated
USING (true);

-- 3. Allow users to update their own subscription (plan switching, until Stripe wired)
DROP POLICY IF EXISTS "Users update own subscription" ON public.subscriptions;
CREATE POLICY "Users update own subscription"
ON public.subscriptions
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 4. Storage bucket for business logos
INSERT INTO storage.buckets (id, name, public)
VALUES ('business-assets', 'business-assets', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read business assets" ON storage.objects;
CREATE POLICY "Public read business assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'business-assets');

DROP POLICY IF EXISTS "Users upload own business assets" ON storage.objects;
CREATE POLICY "Users upload own business assets"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'business-assets' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users update own business assets" ON storage.objects;
CREATE POLICY "Users update own business assets"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'business-assets' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users delete own business assets" ON storage.objects;
CREATE POLICY "Users delete own business assets"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'business-assets' AND auth.uid()::text = (storage.foldername(name))[1]);
