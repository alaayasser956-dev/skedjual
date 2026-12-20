-- Team accounts -------------------------------------------------
CREATE TABLE public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  access text NOT NULL DEFAULT 'full',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  location_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT team_members_access_check CHECK (access IN ('full','custom'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their team" ON public.team_members
  FOR ALL TO authenticated
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Members view own membership" ON public.team_members
  FOR SELECT TO authenticated
  USING (auth.uid() = member_id);

CREATE TRIGGER team_members_set_updated_at
  BEFORE UPDATE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.business_owner_id(_uid uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT owner_id FROM public.team_members WHERE member_id = _uid), _uid);
$$;

CREATE OR REPLACE FUNCTION public.is_business_member(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() = _owner OR EXISTS (
    SELECT 1 FROM public.team_members WHERE member_id = auth.uid() AND owner_id = _owner
  );
$$;

CREATE OR REPLACE FUNCTION public.has_full_business_access(_owner uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() = _owner OR EXISTS (
    SELECT 1 FROM public.team_members
    WHERE member_id = auth.uid() AND owner_id = _owner AND access = 'full'
  );
$$;

CREATE POLICY "Team works with business services" ON public.services
  FOR ALL TO authenticated
  USING (public.is_business_member(user_id)) WITH CHECK (public.is_business_member(user_id));

CREATE POLICY "Team works with business locations" ON public.locations
  FOR ALL TO authenticated
  USING (public.is_business_member(user_id)) WITH CHECK (public.is_business_member(user_id));

CREATE POLICY "Team works with business bookings" ON public.bookings
  FOR ALL TO authenticated
  USING (public.is_business_member(user_id)) WITH CHECK (public.is_business_member(user_id));

CREATE POLICY "Team works with business clients" ON public.imported_clients
  FOR ALL TO authenticated
  USING (public.is_business_member(user_id)) WITH CHECK (public.is_business_member(user_id));

CREATE POLICY "Team views business profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_business_member(id));

CREATE POLICY "Full access team updates business profile" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.has_full_business_access(id)) WITH CHECK (public.has_full_business_access(id));

-- Service categories ---------------------------------------------
CREATE TABLE public.service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  location_ids uuid[] NOT NULL DEFAULT '{}',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_categories TO authenticated;
GRANT SELECT ON public.service_categories TO anon;
GRANT ALL ON public.service_categories TO service_role;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Team manages service categories" ON public.service_categories
  FOR ALL TO authenticated
  USING (public.is_business_member(user_id)) WITH CHECK (public.is_business_member(user_id));

CREATE POLICY "Anyone can read service categories" ON public.service_categories
  FOR SELECT TO anon USING (true);

CREATE TRIGGER service_categories_set_updated_at
  BEFORE UPDATE ON public.service_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.services
  ADD COLUMN category_id uuid REFERENCES public.service_categories(id) ON DELETE SET NULL;
