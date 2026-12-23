import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { formatDistanceToNow } from "date-fns";
import { ChevronRight, Loader2, Plus, Search } from "lucide-react";
import { AccountAvatar, LoadError, Loading, PageHeader, StatePill } from "@/components/admin/AdminUi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { adminCreateAccount } from "@/lib/admin.functions";
import { accountName, accountState, isBusiness, type AccountState } from "@/lib/admin-accounts";
import { callServer } from "@/lib/call-server";
import { useAdminAccounts } from "@/lib/use-admin-accounts";

export const Route = createFileRoute("/admin/accounts/")({
  component: BusinessesPage,
});

const FILTERS: { id: string; label: string; states: AccountState[] }[] = [
  { id: "all", label: "All", states: ["pending", "active", "off", "rejected"] },
  { id: "pending", label: "To approve", states: ["pending"] },
  { id: "active", label: "Active", states: ["active"] },
  { id: "off", label: "Off or rejected", states: ["off", "rejected"] },
];

function BusinessesPage() {
  const { accounts, failed, reload } = useAdminAccounts();
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const businesses = (accounts ?? []).filter(isBusiness);
  const inFilter = (id: string) => businesses.filter((a) => FILTERS.find((f) => f.id === id)!.states.includes(accountState(a)));
  const query = search.trim().toLowerCase();
  const shown = inFilter(filter).filter((a) => `${a.email} ${a.business_name ?? ""} ${a.full_name ?? ""}`.toLowerCase().includes(query));

  return (
    <div>
      <PageHeader title="Businesses" sub="Open one to see its bookings, team and switches.">
        <Button onClick={() => setCreateOpen(true)} className="rounded-xl"><Plus className="mr-1 h-4 w-4" /> Add business</Button>
      </PageHeader>

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:mx-0 md:px-0">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
              className={`h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors ${filter === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"}`}>
              {f.label}{accounts && <span className="ml-1.5 tabular-nums opacity-60">{inFilter(f.id).length}</span>}
            </button>
          ))}
        </div>
        <div className="relative md:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search businesses" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-xl pl-9" />
        </div>
      </div>

      {!accounts ? (failed ? <LoadError onRetry={() => void reload()} /> : <Loading />) : shown.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">No businesses here.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {shown.map((a) => (
            <li key={a.id}>
              <Link to="/admin/accounts/$accountId" params={{ accountId: a.id }} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-secondary/50">
                <AccountAvatar account={a} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-medium">{accountName(a)}</span>
                    <StatePill state={accountState(a)} />
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{a.email}</span>
                </span>
                <span className="hidden w-52 shrink-0 text-right text-xs text-muted-foreground sm:block">
                  <span className="block text-sm text-foreground">{a.bookings_30d.toLocaleString("en-US")} {a.bookings_30d === 1 ? "booking" : "bookings"} in 30 days</span>
                  {a.last_booking_at ? `Last booked ${formatDistanceToNow(new Date(a.last_booking_at), { addSuffix: true })}` : "No bookings yet"}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <CreateAccountDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={() => void reload()} />
    </div>
  );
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
      await callServer(adminCreateAccount({ data: { email, password, businessName, fullName, isAdmin: false, module } }));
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
            <Button type="submit" disabled={submitting} className="rounded-xl">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
