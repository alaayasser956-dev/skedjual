-- Booking page looks: the old Glass Bento, Editorial and Aurora looks are retired.
-- Everyone goes back to Classic (the default) and the new Prism look can be picked in Settings.
UPDATE public.profiles SET booking_template = 'classic' WHERE booking_template IS DISTINCT FROM 'classic';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_booking_template_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_booking_template_check CHECK (booking_template IN ('classic', 'prism'));
