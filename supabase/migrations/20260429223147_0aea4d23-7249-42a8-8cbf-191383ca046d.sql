ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS image_url text;

-- Allow public uploads to business-assets bucket under booking-images/ folder
DO $$ BEGIN
  CREATE POLICY "Public uploads booking images" ON storage.objects
    FOR INSERT TO anon, authenticated
    WITH CHECK (bucket_id = 'business-assets' AND (storage.foldername(name))[1] = 'booking-images');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY "Public reads business-assets" ON storage.objects
    FOR SELECT TO anon, authenticated
    USING (bucket_id = 'business-assets');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;