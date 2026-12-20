ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS lead_form_enabled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.protect_profile_account_status()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF current_setting('role', true) IN ('anon', 'authenticated') AND NOT public.has_role(auth.uid(), 'admin') THEN
  IF TG_OP = 'INSERT' THEN
   IF NEW.approval_status IS DISTINCT FROM 'pending' OR NEW.is_active IS DISTINCT FROM true
      OR NEW.business_module IS DISTINCT FROM 'standard' OR NEW.lead_form_enabled IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Only platform administrators can set account approval, activation, module or lead form' USING ERRCODE = '42501';
   END IF;
  ELSIF NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.is_active IS DISTINCT FROM OLD.is_active
     OR NEW.business_module IS DISTINCT FROM OLD.business_module OR NEW.lead_form_enabled IS DISTINCT FROM OLD.lead_form_enabled THEN
   RAISE EXCEPTION 'Only platform administrators can change account approval, activation, module or lead form' USING ERRCODE = '42501';
  END IF;
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.lead_form_active(_owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _owner AND lead_form_enabled = true AND approval_status = 'approved' AND is_active = true) $$;
REVOKE EXECUTE ON FUNCTION public.lead_form_active(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_form_active(uuid) TO authenticated, service_role;

CREATE TABLE public.lead_forms (
  owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  page_mode text NOT NULL DEFAULT 'lead' CHECK (page_mode IN ('booking','lead','both')),
  title text NOT NULL DEFAULT 'Talk to our team' CHECK (char_length(title) <= 120),
  intro text NOT NULL DEFAULT '' CHECK (char_length(intro) <= 1000),
  submit_label text NOT NULL DEFAULT 'Send request' CHECK (char_length(submit_label) <= 40),
  success_message text NOT NULL DEFAULT 'Thanks! Our team will contact you shortly.' CHECK (char_length(success_message) <= 500),
  ask_phone boolean NOT NULL DEFAULT true,
  ask_meeting_time boolean NOT NULL DEFAULT false,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(questions) = 'array' AND jsonb_array_length(questions) <= 30),
  notify_emails text[] NOT NULL DEFAULT '{}' CHECK (cardinality(notify_emails) <= 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.lead_forms TO authenticated;
GRANT ALL ON public.lead_forms TO service_role;
ALTER TABLE public.lead_forms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Business staff read lead form" ON public.lead_forms FOR SELECT TO authenticated
  USING (public.has_full_business_access(owner_id) AND public.is_active_account(owner_id));
CREATE POLICY "Business staff create lead form" ON public.lead_forms FOR INSERT TO authenticated
  WITH CHECK (public.has_full_business_access(owner_id) AND public.lead_form_active(owner_id));
CREATE POLICY "Business staff update lead form" ON public.lead_forms FOR UPDATE TO authenticated
  USING (public.has_full_business_access(owner_id) AND public.lead_form_active(owner_id))
  WITH CHECK (public.has_full_business_access(owner_id) AND public.lead_form_active(owner_id));

CREATE TABLE public.lead_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  email text NOT NULL CHECK (char_length(email) <= 320),
  phone text CHECK (char_length(phone) <= 40),
  answers jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answers) = 'array'),
  preferred_at timestamptz,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lead_submissions_owner_created_idx ON public.lead_submissions (owner_id, created_at DESC);
GRANT SELECT, UPDATE, DELETE ON public.lead_submissions TO authenticated;
GRANT ALL ON public.lead_submissions TO service_role;
ALTER TABLE public.lead_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Business staff read leads" ON public.lead_submissions FOR SELECT TO authenticated
  USING (public.has_full_business_access(owner_id) AND public.is_active_account(owner_id));
CREATE POLICY "Business staff update leads" ON public.lead_submissions FOR UPDATE TO authenticated
  USING (public.has_full_business_access(owner_id) AND public.is_active_account(owner_id))
  WITH CHECK (public.has_full_business_access(owner_id) AND public.is_active_account(owner_id));
CREATE POLICY "Business staff delete leads" ON public.lead_submissions FOR DELETE TO authenticated
  USING (public.has_full_business_access(owner_id) AND public.is_active_account(owner_id));

CREATE OR REPLACE FUNCTION public.get_lead_form_for_business(p_business_id uuid)
 RETURNS TABLE(page_mode text, title text, intro text, submit_label text, success_message text, ask_phone boolean, ask_meeting_time boolean, questions jsonb)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT coalesce(f.page_mode, 'lead'), coalesce(f.title, 'Talk to our team'), coalesce(f.intro, ''), coalesce(f.submit_label, 'Send request'),
   coalesce(f.success_message, 'Thanks! Our team will contact you shortly.'), coalesce(f.ask_phone, true), coalesce(f.ask_meeting_time, false), coalesce(f.questions, '[]'::jsonb)
 FROM public.profiles p LEFT JOIN public.lead_forms f ON f.owner_id = p.id
 WHERE p.id = p_business_id AND p.lead_form_enabled = true AND p.approval_status = 'approved' AND p.is_active = true
$$;
REVOKE EXECUTE ON FUNCTION public.get_lead_form_for_business(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_lead_form_for_business(uuid) TO anon, authenticated, service_role;