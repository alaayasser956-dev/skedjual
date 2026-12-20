CREATE OR REPLACE FUNCTION public._test_insert() RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE x text;
BEGIN
  INSERT INTO public.bookings(user_id,customer_name,customer_email,starts_at,duration_minutes,status)
  VALUES ('6bb5e8cd-c200-460a-8d17-ec4ddd4ddf2f','Test','t@t.com','2027-01-01T10:00:00Z',30,'pending')
  RETURNING id::text INTO x;
  DELETE FROM public.bookings WHERE customer_email='t@t.com';
  RETURN 'ok:'||x;
EXCEPTION WHEN OTHERS THEN RETURN 'err:'||SQLSTATE||':'||SQLERRM;
END;$$;
GRANT EXECUTE ON FUNCTION public._test_insert() TO anon;