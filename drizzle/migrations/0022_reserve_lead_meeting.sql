ALTER TABLE public.lead_submissions ADD COLUMN booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL;
CREATE INDEX lead_submissions_booking_idx ON public.lead_submissions(booking_id);
CREATE OR REPLACE FUNCTION public.reserve_lead_meeting(p_request_id uuid, p_business_id uuid, p_service_id uuid, p_staff_id text, p_starts_at timestamptz, p_offset integer, p_name text, p_email text, p_phone text, p_answers jsonb)
RETURNS TABLE(lead_id uuid, booking_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.services; prof public.profiles; staff jsonb; hours jsonb; cfg jsonb; local_start timestamp; local_day timestamp; open_at timestamp; close_at timestamp; cap integer; taken bigint; bid uuid; prior public.lead_submissions; loc public.locations;
BEGIN
 SELECT * INTO prof FROM public.profiles WHERE id=p_business_id FOR SHARE;
 IF NOT FOUND OR NOT prof.lead_form_enabled OR NOT prof.is_active OR prof.approval_status <> 'approved' THEN RAISE EXCEPTION 'This form is not available'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.lead_forms WHERE owner_id=p_business_id AND ask_meeting_time) THEN RAISE EXCEPTION 'Meeting selection is not enabled'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_business_id::text,0));
 SELECT * INTO prior FROM public.lead_submissions WHERE id=p_request_id;
 IF FOUND THEN
  IF prior.owner_id <> p_business_id OR prior.email <> lower(btrim(p_email)) THEN RAISE EXCEPTION 'Invalid request'; END IF;
  RETURN QUERY SELECT prior.id, prior.booking_id; RETURN;
 END IF;
 SELECT * INTO s FROM public.services WHERE id=p_service_id AND user_id=p_business_id AND is_active FOR SHARE;
 IF NOT FOUND OR s.has_schedule IS FALSE OR s.has_time IS FALSE THEN RAISE EXCEPTION 'Choose a service with available meeting times'; END IF;
 hours := s.working_hours;
 IF p_staff_id IS NOT NULL THEN
  SELECT value INTO staff FROM jsonb_array_elements(coalesce(s.staff_members,'[]'::jsonb)) WHERE value->>'id'=p_staff_id AND coalesce((value->>'is_active')::boolean,true);
  IF staff IS NULL THEN RAISE EXCEPTION 'This provider is not available'; END IF;
  IF coalesce((staff->>'has_own_schedule')::boolean,false) AND jsonb_typeof(staff->'working_hours')='object' THEN hours := staff->'working_hours'; END IF;
 ELSIF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(s.staff_members,'[]'::jsonb)) WHERE coalesce((value->>'is_active')::boolean,true)) THEN RAISE EXCEPTION 'Choose a provider';
 END IF;
 IF p_offset NOT BETWEEN -840 AND 840 OR p_starts_at <= now() OR p_starts_at > now()+interval '14 days' THEN RAISE EXCEPTION 'Pick an available future meeting time'; END IF;
 local_start := (p_starts_at AT TIME ZONE 'UTC') - make_interval(mins=>p_offset);
 local_day := date_trunc('day',local_start);
 cfg := hours->(extract(dow FROM local_start)::integer::text);
 IF NOT coalesce((cfg->>'enabled')::boolean,false) THEN RAISE EXCEPTION 'Closed on this date'; END IF;
 open_at := local_day + (cfg->>'open')::time;
 close_at := local_day + (cfg->>'close')::time;
 IF local_start < open_at OR local_start + make_interval(mins=>s.duration_minutes) > close_at OR extract(second FROM local_start) <> 0 OR mod((extract(epoch FROM (local_start-open_at))/60)::numeric,greatest(1,coalesce(s.slot_interval_minutes,prof.slot_interval_minutes,30))) <> 0 THEN RAISE EXCEPTION 'Pick an available meeting time'; END IF;
 cap := coalesce(s.slot_capacity,prof.slot_capacity,1);
 SELECT count(*) INTO taken FROM public.bookings WHERE user_id=p_business_id AND status <> 'cancelled' AND date_trunc('minute',starts_at)=date_trunc('minute',p_starts_at);
 IF taken >= cap THEN RAISE EXCEPTION 'This time just filled up. Please pick another time'; END IF;
 SELECT * INTO loc FROM public.locations WHERE id=s.location_id AND user_id=p_business_id;
 INSERT INTO public.bookings(user_id,service_id,customer_name,customer_email,customer_phone,starts_at,duration_minutes,notes,status,staff_id,staff_name,location_id,location_name,location_address)
 VALUES(p_business_id,s.id,btrim(p_name),lower(btrim(p_email)),nullif(btrim(p_phone),''),p_starts_at,s.duration_minutes,'Meeting from lead form','pending',p_staff_id,staff->>'name',s.location_id,loc.name,coalesce(nullif(loc.address,''),loc.maps_url)) RETURNING id INTO bid;
 INSERT INTO public.lead_submissions(id,owner_id,name,email,phone,answers,preferred_at,booking_id) VALUES(p_request_id,p_business_id,btrim(p_name),lower(btrim(p_email)),nullif(btrim(p_phone),''),p_answers,p_starts_at,bid);
 RETURN QUERY SELECT p_request_id,bid;
END; $$;
REVOKE ALL ON FUNCTION public.reserve_lead_meeting(uuid,uuid,uuid,text,timestamptz,integer,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_lead_meeting(uuid,uuid,uuid,text,timestamptz,integer,text,text,text,jsonb) TO service_role;