ALTER TABLE public.lead_forms ALTER COLUMN page_mode SET DEFAULT 'both';

CREATE OR REPLACE FUNCTION public.get_lead_form_for_business(p_business_id uuid)
 RETURNS TABLE(page_mode text, title text, intro text, submit_label text, success_message text, ask_phone boolean, ask_meeting_time boolean, questions jsonb)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT coalesce(f.page_mode, 'both'), coalesce(f.title, 'Talk to our team'), coalesce(f.intro, ''), coalesce(f.submit_label, 'Send request'),
   coalesce(f.success_message, 'Thanks! Our team will contact you shortly.'), coalesce(f.ask_phone, true), coalesce(f.ask_meeting_time, false), coalesce(f.questions, '[]'::jsonb)
 FROM public.profiles p LEFT JOIN public.lead_forms f ON f.owner_id = p.id
 WHERE p.id = p_business_id AND p.lead_form_enabled = true AND p.approval_status = 'approved' AND p.is_active = true
$$;
REVOKE EXECUTE ON FUNCTION public.get_lead_form_for_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_lead_form_for_business(uuid) TO anon, authenticated, service_role;