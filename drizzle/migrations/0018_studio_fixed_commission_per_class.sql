CREATE OR REPLACE FUNCTION public.studio_commission_report(p_owner uuid, p_from timestamptz, p_to timestamptz)
 RETURNS TABLE(month date, instructor_id uuid, instructor_name text, commission_type text, commission_value numeric,
               classes_taught bigint, attended_sessions bigint, paid_sessions bigint, session_value_cents bigint, commission_cents bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 WITH tz AS (SELECT coalesce(nullif(timezone, ''), 'UTC') AS z FROM public.profiles WHERE id = p_owner),
 allowed AS (
   SELECT e.* FROM public.employees e
   WHERE e.user_id = p_owner AND public.is_studio_business(p_owner) AND p_to > p_from AND p_to - p_from <= interval '400 days'
     AND (public.is_studio_staff(p_owner) OR e.member_id = auth.uid())
 ),
 rows AS (
   SELECT e.id AS instructor_id, e.name, e.commission_type, e.commission_value, cs.id AS session_id,
     date_trunc('month', cs.starts_at AT TIME ZONE (SELECT z FROM tz))::date AS month,
     b.id AS booking_id,
     (EXISTS (SELECT 1 FROM public.session_ledger l WHERE l.booking_id = b.id AND l.reason = 'attendance' AND l.reversed_at IS NULL) OR b.drop_in_paid) AS paid,
     CASE WHEN cp.sessions_total IS NOT NULL AND cp.sessions_total > 0 AND b.customer_package_id IS NOT NULL
          THEN (cp.price_cents / cp.sessions_total) ELSE cs.price_cents END AS value_cents
   FROM allowed e
   JOIN public.class_sessions cs ON cs.instructor_id = e.id AND cs.status = 'scheduled' AND cs.starts_at >= p_from AND cs.starts_at < p_to
   JOIN public.bookings b ON b.class_session_id = cs.id AND b.attendance = 'attended'
   LEFT JOIN public.customer_packages cp ON cp.id = b.customer_package_id
 )
 SELECT month, instructor_id, name, commission_type, commission_value,
   count(DISTINCT session_id) FILTER (WHERE paid),
   count(*), count(*) FILTER (WHERE paid),
   coalesce(sum(value_cents) FILTER (WHERE paid), 0)::bigint,
   CASE commission_type
     WHEN 'fixed' THEN round(count(DISTINCT session_id) FILTER (WHERE paid) * commission_value * 100)::bigint
     WHEN 'percent' THEN round(coalesce(sum(value_cents) FILTER (WHERE paid), 0) * commission_value / 100)::bigint
     ELSE 0::bigint END
 FROM rows GROUP BY month, instructor_id, name, commission_type, commission_value
 ORDER BY month, name
$$;
REVOKE EXECUTE ON FUNCTION public.studio_commission_report(uuid, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.studio_commission_report(uuid, timestamptz, timestamptz) TO authenticated, service_role;