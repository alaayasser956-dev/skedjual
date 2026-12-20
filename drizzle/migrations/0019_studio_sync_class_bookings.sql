CREATE OR REPLACE FUNCTION public.studio_sync_class_bookings()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v_instr text; v_loc record;
BEGIN
 IF NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.duration_minutes IS DISTINCT FROM OLD.duration_minutes
    OR NEW.instructor_id IS DISTINCT FROM OLD.instructor_id OR NEW.location_id IS DISTINCT FROM OLD.location_id THEN
  SELECT name INTO v_instr FROM public.employees WHERE id = NEW.instructor_id;
  SELECT name, address INTO v_loc FROM public.locations WHERE id = NEW.location_id;
  UPDATE public.bookings SET
    starts_at = NEW.starts_at, duration_minutes = NEW.duration_minutes,
    staff_id = NEW.instructor_id::text, staff_name = v_instr,
    location_id = NEW.location_id, location_name = v_loc.name, location_address = v_loc.address,
    reminder_sent_at = CASE WHEN NEW.starts_at IS DISTINCT FROM OLD.starts_at THEN NULL ELSE reminder_sent_at END
  WHERE class_session_id = NEW.id AND status <> 'cancelled';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.studio_sync_class_bookings() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER class_sessions_sync_bookings AFTER UPDATE ON public.class_sessions
 FOR EACH ROW EXECUTE FUNCTION public.studio_sync_class_bookings();