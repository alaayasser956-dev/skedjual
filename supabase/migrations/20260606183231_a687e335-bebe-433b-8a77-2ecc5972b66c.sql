CREATE OR REPLACE FUNCTION public._whoami() RETURNS jsonb
LANGUAGE sql STABLE
AS $$ SELECT jsonb_build_object('current_user',current_user,'session_user',session_user,'role',current_setting('request.jwt.claim.role',true)); $$;
GRANT EXECUTE ON FUNCTION public._whoami() TO anon, authenticated;