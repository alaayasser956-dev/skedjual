COMMENT ON TABLE public.reminder_scheduler_credentials IS 'Private scheduler credential. Only service-role code may read it; the public project header in cron is retained solely for compatibility before the secured handler is published.';
DO $$
DECLARE existing_job record; endpoint text; scheduler_secret text;
BEGIN
 SELECT secret INTO STRICT scheduler_secret FROM public.reminder_scheduler_credentials WHERE id = true;
 FOR existing_job IN SELECT jobid, command FROM cron.job WHERE jobname = 'send-booking-reminders' LOOP
  endpoint := substring(existing_job.command FROM 'https://[^'']+');
  IF endpoint IS NULL OR endpoint NOT LIKE '%/send-reminders' THEN RAISE EXCEPTION 'Cannot safely identify the existing reminder endpoint'; END IF;
  PERFORM cron.alter_job(existing_job.jobid, command := format(
   'SELECT net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb);', endpoint,
   jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', scheduler_secret, 'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJIUzI1NiIsInJlZiI6InBma2NlYWNvd3Fhc3Jyd3ltend5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcyMzg4NDIsImV4cCI6MjA5MjgxNDg0Mn0.tvdYTQjGe6lSfW7w44CDxPjbygZ7XbeDfTcc7hSXPBw')::text, '{}'));
 END LOOP;
END;
$$;