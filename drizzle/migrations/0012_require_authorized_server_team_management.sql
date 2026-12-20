REVOKE INSERT, UPDATE, DELETE ON public.team_members FROM authenticated, anon;
GRANT SELECT ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;