import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, LogIn, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { adminCreateAccount, adminDeleteAccount, adminImpersonateAccount, adminSetAccountActive } from "@/lib/admin.functions";
import { startImpersonation } from "@/lib/impersonation";

export const Route = createFileRoute("/admin/accounts")({
  component: AccountsPage,
});

interface AccountRow {
  id: string;
  email: string;
  business_name: string | null;
  full_name: string | null;
  approval_status: "pending" | "approved" | "rejected";
  is_active: boolean;
  features: Record<string, boolean>;
  business_module: "standard" | "studios";
  lead_form_enabled: boolean;
  created_at: string;
}

const FEATURE_LABELS: { key: string; label: string }[] = [
  { key: "bookings_enabled", label: "Bookings" },
  { key: "services_enabled", label: "Services" },
  { key: "clients_enabled", label: "Clients" },
  { key: "qr_enabled", label: "QR check-in" },
  { key: "multi_location_enabled", label: "Multiple locations" },
  { key: "send_email_enabled", label: "Send email button" },
  { key: "send_message_enabled", label: "Send WhatsApp button" },
  { key: "email_confirmations_enabled", label: "Email confirmations" },
  { key: "email_reminders_enabled", label: "Email reminders" },
];

const TABS = ["all", "pending", "approved", "rejected"] as const;
type Tab = typeof TABS[number];

function AccountsPage() {
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    const [{ data: profs }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("id, email, business_name, full_name, approval_status, is_active, features, business_module, lead_form_enabled, created_at").order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id").eq("role", "admin"),
    ]);
    setRows((profs ?? []) as unknown as AccountRow[]);
    setAdminIds(new Set((roles ?? []).map((r) => r.user_id)));
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const setApproval = async (id: string, status: AccountRow["approval_status"]) => {
    const { error } = await supabase.from("profiles").update({ approval_status: status }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`Account ${status}`);
    load();
  };

  const setActive = async (id: string, is_active: boolean) => {
    try {
      await adminSetAccountActive({ data: { userId: id, isActive: is_active } });
      toast.success(is_active ? "Account activated" : "Account deactivated and signed out");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update account");
    }
  };

  const accessAccount = async (r: AccountRow) => {
    try {
      const result: unknown = await adminImpersonateAccount({ data: { userId: r.id } });
      if (result instanceof Response) throw new Error((await result.text()) || "Could not open account");
      const { tokenHash } = result as { tokenHash?: string };
      if (!tokenHash) throw new Error("Could not open account");
      await startImpersonation(tokenHash);
      window.location.href = "/dashboard";
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open account");
    }
  };

  const [deleteTarget, setDeleteTarget] = useState<AccountRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await adminDeleteAccount({ data: { userId: deleteTarget.id } });
      toast.success("Account deleted");
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete account");
    }
    setDeleting(false);
  };

  const setFeature = async (row: AccountRow, key: string, value: boolean) => {
    const updated = { ...(row.features ?? {}), [key]: value };
    const { error } = await supabase.from("profiles").update({ features: updated }).eq("id", row.id);
    if (error) return toast.error(error.message);
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, features: updated } : r)));
  };


  const setModule = async (row: AccountRow, business_module: AccountRow["business_module"]) => {
    const { error } = await supabase.from("profiles").update({ business_module }).eq("id", row.id);
    if (error) return toast.error(error.message);
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, business_module } : r)));
    toast.success(business_module === "studios" ? "Skedjual Studios enabled" : "Switched to Standard Skedjual");
  };

  const setLeadForm = async (row: AccountRow, lead_form_enabled: boolean) => {
    const { error } = await supabase.from("profiles").update({ lead_form_enabled }).eq("id", row.id);
    if (error) return toast.error(error.message);
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, lead_form_enabled } : r)));
    toast.success(lead_form_enabled ? "Lead form enabled" : "Lead form turned off");
  };

  const filtered = rows.filter((r) => {
    if (tab !== "all" && r.approval_status !== tab) return false;
    if (search) {
      const q = search.toLowerCase();
      return (r.email + " " + (r.business_name ?? "") + " " + (r.full_name ?? "")).toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div>
      <div className="flex items-start md:items-center justify-between mb-6 gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Accounts</h1>
          <p className="text-sm text-muted-foreground mt-1">Approve requests, toggle features, and create accounts.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow">
          <Plus className="h-4 w-4 mr-1" /> Create account
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="flex-1">
          <TabsList className="bg-secondary/60">
            {TABS.map((t) => (
              <TabsTrigger key={t} value={t} className="capitalize">{t}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 rounded-xl" />
        </div>
      </div>

      {loading ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">No accounts to show.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => (
            <div key={r.id} className="glass-strong rounded-2xl p-4 md:p-5">
              <div className="flex flex-col lg:flex-row gap-4 lg:items-start justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold">{r.business_name || r.email}</p>
                    <StatusPill status={r.approval_status} />
                    {!r.is_active && <span className="text-xs px-2 py-0.5 rounded-md bg-destructive/15 text-destructive">deactivated</span>}
                    {adminIds.has(r.id) && <span className="text-xs px-2 py-0.5 rounded-md bg-primary/15 text-primary">admin</span>}
                  </div>
                  <p className="text-sm text-muted-foreground break-all mt-1">{r.email}</p>
                  {r.full_name && <p className="text-xs text-muted-foreground">{r.full_name}</p>}
                </div>

                <div className="flex flex-wrap gap-2">
                  {r.approval_status === "pending" && (
                    <>
                      <Button size="sm" onClick={() => setApproval(r.id, "approved")} className="rounded-lg bg-success text-success-foreground hover:opacity-90">
                        <CheckCircle2 className="h-4 w-4 mr-1" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setApproval(r.id, "rejected")} className="rounded-lg">
                        <X className="h-4 w-4 mr-1" /> Reject
                      </Button>
                    </>
                  )}
                  {r.approval_status !== "pending" && (
                    <Button size="sm" variant="outline" onClick={() => setActive(r.id, !r.is_active)} className="rounded-lg">
                      {r.is_active ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => accessAccount(r)} className="rounded-lg">
                    <LogIn className="h-4 w-4 mr-1" /> Access account
                  </Button>
                  {!adminIds.has(r.id) && (
                    <Button size="sm" variant="outline" onClick={() => setDeleteTarget(r)} className="rounded-lg text-destructive hover:text-destructive">
                      <Trash2 className="h-4 w-4 mr-1" /> Delete
                    </Button>
                  )}
                </div>
              </div>

              {r.approval_status === "approved" && (
                <div className="mt-4 pt-4 border-t border-border flex flex-wrap items-center gap-3">
                  <Label className="text-sm">Module</Label>
                  <Select value={r.business_module ?? "standard"} onValueChange={(v) => setModule(r, v as AccountRow["business_module"])}>
                    <SelectTrigger className="rounded-xl w-[220px]" aria-label={`Module for ${r.business_name || r.email}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="standard">Standard Skedjual</SelectItem>
                      <SelectItem value="studios">Skedjual Studios</SelectItem>
                    </SelectContent>
                  </Select>
                  <span className="text-xs text-muted-foreground">Studios adds classes, packages, attendance and commissions.</span>
                  <label className="flex items-center gap-2 text-sm sm:ml-auto">
                    <Switch checked={r.lead_form_enabled === true} onCheckedChange={(v) => setLeadForm(r, v)} aria-label={`Lead form for ${r.business_name || r.email}`} />
                    <span>Lead form</span>
                  </label>
                </div>
              )}
              {r.approval_status === "approved" && (
                <div className="mt-4 pt-4 border-t border-border grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {FEATURE_LABELS.map((f) => (
                    <label key={f.key} className="flex items-center gap-2 text-sm">
                      <Switch checked={r.features?.[f.key] !== false} onCheckedChange={(v) => setFeature(r, f.key, v)} />
                      <span>{f.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <CreateAccountDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={load} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent className="glass-strong">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this account?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes <span className="font-semibold text-foreground">{deleteTarget?.business_name || deleteTarget?.email}</span> and all of their bookings, services, clients, and settings. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    approved: "bg-success/15 text-success",
    pending: "bg-warning/15 text-warning",
    rejected: "bg-destructive/15 text-destructive",
  };
  return <span className={`text-xs px-2 py-0.5 rounded-md capitalize ${map[status] ?? map.pending}`}>{status}</span>;
}

function CreateAccountDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const [businessName, setBusinessName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [module, setModule] = useState<"standard" | "studios">("standard");

  useEffect(() => {
    if (!open) {
      setBusinessName(""); setFullName(""); setEmail(""); setPassword(""); setModule("standard");
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await adminCreateAccount({ data: { email, password, businessName, fullName, approve: true, isAdmin: false, module } });
      toast.success("Account created");
      onOpenChange(false);
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create account");
    }
    setSubmitting(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-w-md">
        <DialogHeader>
          <DialogTitle>Create business account</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cabiz">Business name</Label>
            <Input id="cabiz" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cafn">Owner name</Label>
            <Input id="cafn" value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="caem">Email</Label>
            <Input id="caem" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="capw">Temporary password</Label>
            <Input id="capw" type="text" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label>Module</Label>
            <Select value={module} onValueChange={(v) => setModule(v as "standard" | "studios")}>
              <SelectTrigger className="rounded-xl" aria-label="Module"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="standard">Standard Skedjual</SelectItem>
                <SelectItem value="studios">Skedjual Studios</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">Admin accounts are created from Admin → Settings.</p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting} className="rounded-xl bg-gradient-primary text-primary-foreground">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
