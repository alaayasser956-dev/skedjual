
CREATE TABLE public.imported_clients (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, email)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.imported_clients TO authenticated;
GRANT ALL ON public.imported_clients TO service_role;

ALTER TABLE public.imported_clients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their imported clients"
  ON public.imported_clients FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER set_imported_clients_updated_at
  BEFORE UPDATE ON public.imported_clients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_imported_clients_user_id ON public.imported_clients(user_id);
