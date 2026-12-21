-- The "Booking page look" setting was removed; every business uses the classic look.
UPDATE public.profiles SET booking_template = 'classic' WHERE booking_template IS DISTINCT FROM 'classic';
