DO $$ DECLARE j record; BEGIN
 FOR j IN SELECT jobid, command FROM cron.job WHERE jobname = 'send-booking-reminders' LOOP
  PERFORM cron.alter_job(j.jobid, command := replace(j.command, 'eyJpc3MiOiJIUzI1NiIs', 'eyJpc3MiOiJzdXBhYmFzZSIs'));
 END LOOP;
END; $$;