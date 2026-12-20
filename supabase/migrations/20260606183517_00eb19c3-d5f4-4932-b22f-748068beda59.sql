DROP FUNCTION IF EXISTS public._test_insert();
CREATE FUNCTION public._test_insert() RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE x text; cu text;
BEGIN
  cu := current_user;
  BEGIN
    INSERT INTO public.bookings(user_id,customer_name,customer_email,starts_at,duration_minutes,status)
    VALUES ('6bb5e8cd-c200-460a-8d17-ec4ddd4ddf2f','Test','t@t.com','2027-01-01T10:00:00Z',30,'pending')
    RETURNING id::text INTO x;
    DELETE FROM public.bookings WHERE customer_email='t@t.com';
    RETURN jsonb_build_object('ok',x,'user',cu);
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('err',SQLERRM,'state',SQLSTATE,'user',cu,'session',session_user);
  END;
END;$$;
GRANT EXECUTE ON FUNCTION public._test_insert() TO anon;