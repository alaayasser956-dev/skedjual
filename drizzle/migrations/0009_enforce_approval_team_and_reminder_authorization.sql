CREATE OR REPLACE FUNCTION public.is_approved_business_owner(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _uid AND p.approval_status = 'approved' AND p.is_active = true)
 AND NOT EXISTS (SELECT 1 FROM public.team_members t WHERE t.member_id = _uid);
$$;
REVOKE ALL ON FUNCTION public.is_approved_business_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_business_owner(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.protect_profile_account_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF current_setting('role', true) IN ('anon', 'authenticated') AND NOT public.has_role(auth.uid(), 'admin') THEN
  IF TG_OP = 'INSERT' THEN
   IF NEW.approval_status IS DISTINCT FROM 'pending' OR NEW.is_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Only platform administrators can set account approval or activation' USING ERRCODE = '42501';
   END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
   RAISE EXCEPTION 'Only platform administrators can change account approval or activation' USING ERRCODE = '42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_profile_account_status() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_profile_account_status BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_account_status();

CREATE POLICY "Approved owners manage their own team" ON public.team_members AS RESTRICTIVE FOR ALL TO authenticated
USING (member_id = auth.uid() OR (owner_id = auth.uid() AND public.is_approved_business_owner(auth.uid())))
WITH CHECK (owner_id = auth.uid() AND public.is_approved_business_owner(auth.uid()));

CREATE POLICY "Approved active businesses publish services" ON public.services AS RESTRICTIVE FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR (
 EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = services.user_id AND p.approval_status = 'approved' AND p.is_active = true)
 AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = auth.uid() AND actor.approval_status = 'approved' AND actor.is_active = true)))
WITH CHECK (public.has_role(auth.uid(), 'admin') OR (
 EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = services.user_id AND p.approval_status = 'approved' AND p.is_active = true)
 AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = auth.uid() AND actor.approval_status = 'approved' AND actor.is_active = true)));

CREATE OR REPLACE FUNCTION public.get_active_services_for_business(p_business_id uuid)
RETURNS TABLE(id uuid, name text, description text, duration_minutes integer, price_cents integer, slot_interval_minutes integer, slot_capacity integer, staff_members jsonb, locations jsonb, location_id uuid, category_id uuid, working_hours jsonb, has_duration boolean, has_schedule boolean, has_time boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT s.id, s.name, s.description, s.duration_minutes, s.price_cents,
 s.slot_interval_minutes, s.slot_capacity, s.staff_members, s.locations,
 s.location_id, s.category_id, s.working_hours, s.has_duration, s.has_schedule, s.has_time
 FROM public.services s JOIN public.profiles p ON p.id = s.user_id
 WHERE s.user_id = p_business_id AND s.is_active = true AND p.approval_status = 'approved' AND p.is_active = true
 ORDER BY s.created_at ASC;
$$;

CREATE TABLE public.reminder_scheduler_credentials (
 id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
 secret text NOT NULL DEFAULT encode(extensions.gen_random_bytes(48), 'hex')
);
GRANT ALL ON public.reminder_scheduler_credentials TO service_role;
REVOKE ALL ON public.reminder_scheduler_credentials FROM anon, authenticated;
ALTER TABLE public.reminder_scheduler_credentials ENABLE ROW LEVEL SECURITY;
INSERT INTO public.reminder_scheduler_credentials (id) VALUES (true);

DO $$
DECLARE existing_job record; endpoint text; scheduler_secret text;
BEGIN
 SELECT secret INTO STRICT scheduler_secret FROM public.reminder_scheduler_credentials WHERE id = true;
 FOR existing_job IN SELECT jobid, command FROM cron.job WHERE jobname = 'send-booking-reminders' LOOP
  endpoint := substring(existing_job.command FROM 'https://[^'']+');
  IF endpoint IS NULL OR endpoint NOT LIKE '%/send-reminders' THEN
   RAISE EXCEPTION 'Cannot safely identify the existing reminder endpoint';
  END IF;
  PERFORM cron.alter_job(existing_job.jobid, command := format(
   'SELECT net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb);',
   endpoint, jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', scheduler_secret)::text, '{}'::text));
 END LOOP;
END;
$$;