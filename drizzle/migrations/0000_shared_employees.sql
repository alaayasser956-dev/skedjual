CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text,
  image_url text,
  has_own_schedule boolean NOT NULL DEFAULT false,
  working_hours jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employees TO authenticated;
GRANT ALL ON public.employees TO service_role;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Team manages employees" ON public.employees FOR ALL TO authenticated
  USING (public.is_business_member(user_id)) WITH CHECK (public.is_business_member(user_id));
CREATE INDEX employees_user_id_idx ON public.employees(user_id);
CREATE TRIGGER employees_set_updated_at BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.employees (id, user_id, name, email, image_url, has_own_schedule, working_hours)
SELECT DISTINCT ON (s.user_id, COALESCE(lower(nullif(m->>'email','')), lower(trim(m->>'name'))))
  CASE WHEN (m->>'id') ~* '^[0-9a-f-]{36}$' THEN (m->>'id')::uuid ELSE gen_random_uuid() END,
  s.user_id, trim(m->>'name'), nullif(m->>'email',''), nullif(m->>'image_url',''),
  COALESCE((m->>'has_own_schedule')::boolean, false),
  CASE WHEN jsonb_typeof(m->'working_hours') = 'object' THEN m->'working_hours' ELSE NULL END
FROM public.services s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.staff_members)='array' THEN s.staff_members ELSE '[]'::jsonb END) m
WHERE coalesce(trim(m->>'name'),'') <> ''
ORDER BY s.user_id, COALESCE(lower(nullif(m->>'email','')), lower(trim(m->>'name'))), s.created_at
ON CONFLICT (id) DO NOTHING;

UPDATE public.services s SET staff_members = sub.arr
FROM (
  SELECT s2.id, jsonb_agg(DISTINCT jsonb_build_object(
    'id', e.id::text, 'name', e.name, 'email', e.email, 'image_url', e.image_url,
    'has_own_schedule', e.has_own_schedule, 'working_hours', e.working_hours)) arr
  FROM public.services s2
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s2.staff_members)='array' THEN s2.staff_members ELSE '[]'::jsonb END) m
  JOIN public.employees e ON e.user_id = s2.user_id
   AND COALESCE(lower(e.email), lower(e.name)) = COALESCE(lower(nullif(m->>'email','')), lower(trim(m->>'name')))
  GROUP BY s2.id
) sub WHERE sub.id = s.id;

COMMENT ON COLUMN public.services.staff_members IS 'Snapshot of picked employees (ids reference public.employees); kept in sync by the dashboard.';