import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { ClientStudioPanel } from "@/components/studio/ClientStudioPanel";
import { formatMoney } from "@/lib/currency";
import { packageSessionsLabel, type StudioPackage } from "@/lib/studio";

export const Route = createFileRoute("/dashboard/studio/packages")({
  head: () => ({ meta: [{ title: "Packages — Skedjual Studios" }] }),
  component: () => <StudioGate staffOnly><PackagesPage /></StudioGate>,
});

const STARTERS = [
  { name: "Trial", sessions_count: 1, validity_days: 14 },
  { name: "Starter", sessions_count: 4, validity_days: 30 },
  { name: "Standard", sessions_count: 8, validity_days: 45 },
  { name: "Premium", sessions_count: 12, validity_days: 60 },
  { name: "Unlimited monthly", sessions_count: null, validity_days: 30 },
];

interface ClientHit { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }

function PackagesPage() {
  const { businessId, profile } = useAuth();
  const currency = profile?.currency ?? "USD";
  const [rows, setRows] = useState<StudioPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<StudioPackage | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ClientHit[]>([]);
  const [client, setClient] = useState<ClientHit | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    const { data } = await supabase.from("studio_packages")
      .select("id, name, description, sessions_count, validity_days, price_cents, is_active, sort_order")
      .eq("user_id", businessId).order("sort_order").order("name");
    setRows((data ?? []) as StudioPackage[]);
    setLoading(false);
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!businessId || q.trim().length < 2) { setHits([]); return; }
    const t = window.setTimeout(async () => {
      const term = q.trim().replace(/[%,()]/g, " ");
      const { data } = await supabase.from("imported_clients").select("id, name, email, phone, client_code")
        .eq("user_id", businessId).or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`).order("name").limit(8);
      setHits((data ?? []) as ClientHit[]);
    }, 250);
    return () => window.clearTimeout(t);
  }, [q, businessId]);

  const addStarters = async () => {
    if (!businessId) return;
    const { error } = await supabase.from("studio_packages").insert(STARTERS.map((p, i) => ({ ...p, user_id: businessId, sort_order: i, price_cents: 0 })));
    if (error) return toast.error(error.message);
    toast.success("Starter packages added — set your prices.");
    void load();
  };

  const toggle = async (p: StudioPackage, v: boolean) => {
    const { error } = await supabase.from("studio_packages").update({ is_active: v }).eq("id", p.id);
    if (error) return toast.error(error.message);
    setRows((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: v } : x)));
  };

  const remove = async (p: StudioPackage) => {
    const { error } = await supabase.from("studio_packages").delete().eq("id", p.id);
    if (error) return toast.error(error.message);
    toast.success("Package removed. Customers who already have it keep their sessions.");
    void load();
  };

  return (
    <div>
      <StudioHeader title="Packages" subtitle="Session packages and memberships you offer, and each customer's balance.">
        <Button onClick={() => { setEditing(null); setFormOpen(true); }} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow">
          <Plus className="h-4 w-4 mr-1" /> New package
        </Button>
      </StudioHeader>

      <div className="grid xl:grid-cols-12 gap-4">
        <section className="glass rounded-2xl p-5 xl:col-span-7 min-w-0">
          <h2 className="font-semibold mb-3">Your packages</h2>
          {loading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : rows.length === 0 ? (
            <div className="text-sm text-muted-foreground space-y-3">
              <p>No packages yet. Start from the usual set (Trial, Starter, Standard, Premium, Unlimited) or create your own.</p>
              <Button variant="outline" className="rounded-xl" onClick={addStarters}>Add starter packages</Button>
            </div>
          ) : (
            <ul className="space-y-2">
              {rows.map((p) => (
                <li key={p.id} className="rounded-xl border border-border p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {packageSessionsLabel(p)} · {p.validity_days ? `valid ${p.validity_days} days` : "no expiry"} · {formatMoney(p.price_cents, currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Switch checked={p.is_active} onCheckedChange={(v) => toggle(p, v)} aria-label={`${p.name} active`} />
                    <Button size="icon" variant="ghost" aria-label={`Edit ${p.name}`} onClick={() => { setEditing(p); setFormOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${p.name}`} className="text-destructive" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass rounded-2xl p-5 xl:col-span-5 min-w-0">
          <h2 className="font-semibold mb-1">Customer balances</h2>
          <p className="text-xs text-muted-foreground mb-3">Find a customer to add a package, adjust sessions or see attendance.</p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Search clients by name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9 rounded-xl" />
          </div>
          <div className="mt-2 space-y-1">
            {hits.map((c) => (
              <button key={c.id} onClick={() => setClient(c)} className="w-full text-left rounded-lg px-3 py-2 text-sm hover:bg-secondary/70">
                <span className="font-medium">{c.name}</span> <span className="text-muted-foreground">{c.client_code ?? ""}</span>
                <span className="block text-xs text-muted-foreground truncate">{c.email || c.phone || ""}</span>
              </button>
            ))}
            {q.trim().length >= 2 && hits.length === 0 && <p className="text-xs text-muted-foreground px-1 pt-1">No matching clients. Add them in Clients first.</p>}
          </div>
        </section>
      </div>

      {businessId && <PackageForm open={formOpen} onOpenChange={setFormOpen} editing={editing} bizId={businessId} nextSort={rows.length} onSaved={load} />}

      <Dialog open={!!client} onOpenChange={(v) => !v && setClient(null)}>
        <DialogContent className="glass-strong max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{client?.name}</DialogTitle>
            <DialogDescription>{[client?.client_code, client?.email, client?.phone].filter(Boolean).join(" · ")}</DialogDescription>
          </DialogHeader>
          {client && businessId && <ClientStudioPanel bizId={businessId} clientId={client.id} currency={currency} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PackageForm({ open, onOpenChange, editing, bizId, nextSort, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; editing: StudioPackage | null; bizId: string; nextSort: number; onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [unlimited, setUnlimited] = useState(false);
  const [sessions, setSessions] = useState("8");
  const [validity, setValidity] = useState("30");
  const [price, setPrice] = useState("0");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setUnlimited(editing ? editing.sessions_count === null : false);
    setSessions(String(editing?.sessions_count ?? 8));
    setValidity(editing ? String(editing.validity_days ?? "") : "30");
    setPrice(String((editing?.price_cents ?? 0) / 100));
  }, [open, editing]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name: name.trim(),
      sessions_count: unlimited ? null : Math.max(1, Math.min(Math.trunc(Number(sessions)) || 1, 1000)),
      validity_days: validity.trim() ? Math.max(1, Math.min(Math.trunc(Number(validity)) || 1, 3650)) : null,
      price_cents: Math.max(0, Math.round((Number(price) || 0) * 100)),
    };
    const { error } = editing
      ? await supabase.from("studio_packages").update(payload).eq("id", editing.id)
      : await supabase.from("studio_packages").insert({ ...payload, user_id: bizId, sort_order: nextSort });
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Package updated" : "Package created");
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-w-md">
        <DialogHeader><DialogTitle>{editing ? "Edit package" : "New package"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pk-name">Name</Label>
            <Input id="pk-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Standard — 8 sessions" className="rounded-xl" />
          </div>
          <label className="flex items-center justify-between text-sm font-medium">Unlimited sessions <Switch checked={unlimited} onCheckedChange={setUnlimited} aria-label="Unlimited sessions" /></label>
          {!unlimited && (
            <div className="space-y-1.5">
              <Label htmlFor="pk-sessions">Number of sessions</Label>
              <Input id="pk-sessions" type="number" min={1} max={1000} required value={sessions} onChange={(e) => setSessions(e.target.value)} className="rounded-xl" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pk-valid">Valid for (days)</Label>
              <Input id="pk-valid" type="number" min={1} max={3650} value={validity} onChange={(e) => setValidity(e.target.value)} placeholder="No expiry" className="rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pk-price">Price</Label>
              <Input id="pk-price" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="rounded-xl" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Changes apply to packages you add from now on. Customers keep the terms they already have.</p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
