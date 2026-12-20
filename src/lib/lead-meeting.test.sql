-- Run on a disposable test owner only. Set test.lead_owner_id before this script.
-- All fixtures and reservations are rolled back; no messages are sent.
BEGIN;
DO $$
DECLARE owner_id uuid := current_setting('test.lead_owner_id')::uuid;
 service_id uuid := gen_random_uuid(); request_id uuid := gen_random_uuid();
 second_id uuid := gen_random_uuid(); reserved uuid; replay uuid; slot timestamptz;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=owner_id AND lead_form_enabled AND approval_status='approved') THEN RAISE EXCEPTION 'Use an approved disposable test owner with the lead form enabled'; END IF;
 slot := date_trunc('week', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + interval '7 days 13 hours';
 INSERT INTO public.services(id,user_id,name,duration_minutes,price_cents,slot_interval_minutes,slot_capacity,working_hours,staff_members,is_active,has_schedule,has_time)
 VALUES(service_id,owner_id,'Reservation rule test',30,0,30,1,'{"1":{"enabled":true,"open":"09:00","close":"17:00"}}','[]',true,true,true);
 SELECT booking_id INTO reserved FROM public.reserve_lead_meeting(request_id,owner_id,service_id,'',slot,0,'Rule Test','reservation-rule@example.com','','[]');
 IF NOT EXISTS(SELECT 1 FROM public.lead_submissions l JOIN public.bookings b ON b.id=l.booking_id WHERE l.id=request_id AND b.id=reserved AND b.starts_at=slot) THEN RAISE EXCEPTION 'Lead and booking must be saved together'; END IF;
 SELECT booking_id INTO replay FROM public.reserve_lead_meeting(request_id,owner_id,service_id,'',slot,0,'Rule Test','reservation-rule@example.com','','[]');
 IF replay IS DISTINCT FROM reserved THEN RAISE EXCEPTION 'Retry must return the same reservation'; END IF;
 BEGIN
  PERFORM public.reserve_lead_meeting(second_id,owner_id,service_id,'',slot,0,'Second Test','second-rule@example.com','','[]');
  RAISE EXCEPTION 'A full slot must reject another booking';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%This time just filled up%' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.lead_submissions WHERE id=second_id) THEN RAISE EXCEPTION 'Rejected reservation must not save a lead'; END IF;
 BEGIN
  PERFORM public.reserve_lead_meeting(gen_random_uuid(),owner_id,service_id,'',slot+interval '1 minute',0,'Invalid Test','invalid-rule@example.com','','[]');
  RAISE EXCEPTION 'Off-schedule times must be rejected';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Pick an available meeting time%' THEN RAISE; END IF; END;
 IF has_function_privilege('anon','public.reserve_lead_meeting(uuid,uuid,uuid,text,timestamptz,integer,text,text,text,jsonb)','execute') OR has_function_privilege('authenticated','public.reserve_lead_meeting(uuid,uuid,uuid,text,timestamptz,integer,text,text,text,jsonb)','execute') THEN RAISE EXCEPTION 'Only the server may reserve a lead meeting'; END IF;
END $$;
ROLLBACK;
