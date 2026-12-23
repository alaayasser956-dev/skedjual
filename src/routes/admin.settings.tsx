import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Plus, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { adminCreateAccount, adminRevokeAdmin } from "@/lib/admin.functions";
import { callServer } from "@/lib/call-server";

export const Route = createFileRoute("/admin/settings")({
  component: AdminSettingsPage,
});

interface AdminUser {
  user_id: string;
  email: string;
  business_name: string | null;
}

function AdminSettingsPage() {
  const { user } = useAuth();
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "admin");
    const ids = (roles ?? []).map((r) => r.user_id);
    if (ids.length === 0) {
      setAdmins([]); setLoading(false); return;
    }
    const { data: profs } = await supabase.from("profiles").select("id, email, business_name").in("id", ids);
    setAdmins((profs ?? []).map((p) => ({ user_id: p.id, email: p.email, business_name: p.business_name })));
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const revoke = async (id: string) => {
    if (!confirm("Revoke admin from this account?")) return;
    try {
      await callServer(adminRevokeAdmin({ data: { userId: id } }));
      toast.success("Admin revoked");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Admin settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage admin accounts.</p>
      </div>

      <div className="glass-strong rounded-2xl p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold">Admins</h2>
          <Button onClick={() => setShowCreate((v) => !v)} size="sm" className="rounded-lg">
            <Plus className="h-4 w-4 mr-1" /> New admin
          </Button>
        </div>

        {showCreate && <CreateAdminForm onCreated={() => { setShowCreate(false); load(); }} />}

        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : admins.length === 0 ? (
          <p className="text-sm text-muted-foreground">No admins yet.</p>
        ) : (
          <ul className="divide-y divide-border mt-4">
            {admins.map((a) => (
              <li key={a.user_id} className="flex items-center justify-between py-3 gap-3">
                <div className="min-w-0">
                  <p className="font-medium flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    {a.business_name || a.email}
                  </p>
                  <p className="text-xs text-muted-foreground break-all">{a.email}</p>
                </div>
                {a.user_id === user?.id
                  ? <span className="shrink-0 px-3 text-xs text-muted-foreground">You</span>
                  : <Button variant="ghost" size="sm" onClick={() => revoke(a.user_id)} className="text-destructive">Revoke</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CreateAdminForm({ onCreated }: { onCreated: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await callServer(adminCreateAccount({ data: { email, password, businessName: businessName || "Admin", fullName: "", isAdmin: true } }));
      toast.success(res.promoted ? "Existing account made admin (password unchanged)" : "Admin account created");
      setEmail(""); setPassword(""); setBusinessName("");
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create admin");
    }
    setSubmitting(false);
  };

  return (
    <form onSubmit={submit} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-secondary/40">
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor="nan">Display name</Label>
        <Input id="nan" value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="rounded-lg" placeholder="Admin" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="naem">Email</Label>
        <Input id="naem" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="napw">Password (min 8)</Label>
        <Input id="napw" type="text" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-lg" />
      </div>
      <div className="sm:col-span-2 flex justify-end">
        <Button type="submit" disabled={submitting} className="rounded-lg bg-gradient-primary text-primary-foreground">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create admin"}
        </Button>
      </div>
    </form>
  );
}
