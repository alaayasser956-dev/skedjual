import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Plus, Trash2, Pencil, Users } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth, type TeamMembership, type TeamPermissions } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { teamCreateMember as realCreateMember, teamDeleteMember as realDeleteMember, teamUpdateMember as realUpdateMember } from "@/lib/team.functions";
import { demoAware } from "@/lib/demo/demo-mode";
import { demoActions } from "@/lib/demo/mock-supabase";

const teamCreateMember = demoAware(realCreateMember, demoActions.teamCreate as never);
const teamUpdateMember = demoAware(realUpdateMember, demoActions.teamUpdate as never);
const teamDeleteMember = demoAware(realDeleteMember, demoActions.teamDelete as never);

const SECTIONS: { key: keyof TeamPermissions; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "bookings", label: "Bookings" },
  { key: "clients", label: "Clients" },
  { key: "services", label: "Locations & services" },
  { key: "scan", label: "Scan QR" },
];

interface LocationRow { id: string; name: string }

export function TeamAccounts() {
  const { businessId, membership } = useAuth();
  const [rows, setRows] = useState<TeamMembership[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMembership | null>(null);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [access, setAccess] = useState<"full" | "custom">("full");
  const [perms, setPerms] = useState<TeamPermissions>({ overview: true, bookings: true, clients: true, services: false, scan: true });
  const [locIds, setLocIds] = useState<string[]>([]);
  const [bookingEmailsEnabled, setBookingEmailsEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!businessId) return;
    setLoading(true);
    const [{ data: members }, { data: locs }] = await Promise.all([
      supabase.from("team_members").select("id, owner_id, member_id, email, full_name, access, permissions, location_ids, booking_emails_enabled").eq("owner_id", businessId).order("created_at"),
      supabase.from("locations").select("id, name").eq("user_id", businessId).order("name"),
    ]);
    setRows((members ?? []) as unknown as TeamMembership[]);
    setLocations((locs ?? []) as unknown as LocationRow[]);
    setLoading(false);
  };

  useEffect(() => { void load(); /* eslint-disable-next-line */ }, [businessId]);

  // Team members themselves cannot manage other accounts.
  if (membership) return null;

  const openNew = () => {
    setEditing(null);
    setEmail(""); setFullName(""); setPassword("");
    setAccess("full");
    setPerms({ overview: true, bookings: true, clients: true, services: false, scan: true });
    setLocIds([]);
    setBookingEmailsEnabled(false);
    setOpen(true);
  };

  const openEdit = (m: TeamMembership) => {
    setEditing(m);
    setEmail(m.email); setFullName(m.full_name ?? ""); setPassword("");
    setAccess(m.access);
    setPerms(m.access === "custom" ? (m.permissions ?? {}) : { overview: true, bookings: true, clients: true, services: false, scan: true });
    setLocIds(m.location_ids ?? []);
    setBookingEmailsEnabled(m.booking_emails_enabled === true);
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await teamUpdateMember({
          data: {
            memberId: editing.member_id,
            bookingEmailsEnabled,
            fullName,
            access,
            permissions: access === "custom" ? perms : {},
            locationIds: access === "custom" ? locIds : [],
            ...(password ? { password } : {}),
          },
        });
        toast.success("Access updated");
      } else {
        await teamCreateMember({
          data: {
            email, password, fullName, access,
            bookingEmailsEnabled,
            permissions: access === "custom" ? perms : {},
            locationIds: access === "custom" ? locIds : [],
          },
        });
        toast.success("Account created");
      }
      setOpen(false);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    }
    setSaving(false);
  };

  const remove = async (m: TeamMembership) => {
    if (!confirm(`Remove ${m.email}? They will lose access immediately.`)) return;
    try {
      await teamDeleteMember({ data: { memberId: m.member_id } });
      toast.success("Account removed");
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove this account");
    }
  };

  return (
    <section className="glass-strong rounded-2xl p-6 h-full">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 mb-5">
        <div className="min-w-0">
          <h2 className="font-semibold flex items-center gap-2"><Users className="h-4 w-4" /> Team accounts</h2>
          <p className="text-xs text-muted-foreground mt-1">Create sign-in details for your team and choose what they can see.</p>
        </div>
        <Button type="button" onClick={openNew} size="sm" className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">
          <Plus className="h-4 w-4 mr-1" /> Add account
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No team accounts yet.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((m) => (
            <div key={m.id} className="glass rounded-xl p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{m.full_name || m.email}</p>
                <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                <p className="text-xs text-muted-foreground">Booking emails {m.booking_emails_enabled ? "on" : "off"}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {m.access === "full"
                    ? "Everything"
                    : SECTIONS.filter((s) => m.permissions?.[s.key]).map((s) => s.label).join(", ") || "No sections selected"}
                  {m.access === "custom" && (m.location_ids?.length ?? 0) > 0 &&
                    ` · ${m.location_ids.length} location${m.location_ids.length === 1 ? "" : "s"}`}
                </p>
              </div>
              <div className="flex gap-1 shrink-0">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(m)}><Pencil className="h-4 w-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => remove(m)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit team account" : "New team account"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tmname">Name</Label>
              <Input id="tmname" value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tmemail">Email</Label>
              <Input id="tmemail" type="email" required disabled={!!editing} value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tmpw">{editing ? "New password (optional)" : "Password"}</Label>
              <Input id="tmpw" type="text" required={!editing} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className="rounded-xl" />
            </div>

            <div className="space-y-2 pt-2 border-t border-border">
              <Label>Access</Label>
              <div className="grid gap-2">
                <button type="button" onClick={() => setAccess("full")} className={`rounded-xl p-3 text-left border ${access === "full" ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/50"}`}>
                  <p className="text-sm font-medium">Everything</p>
                  <p className="text-xs text-muted-foreground">Full access to the whole business, including settings.</p>
                </button>
                <button type="button" onClick={() => setAccess("custom")} className={`rounded-xl p-3 text-left border ${access === "custom" ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/50"}`}>
                  <p className="text-sm font-medium">Choose what they see</p>
                  <p className="text-xs text-muted-foreground">Pick the sections, and the locations they work at.</p>
                </button>
              </div>
            </div>

            {access === "custom" && (
              <>
                <div className="space-y-2">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Sections</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {SECTIONS.map((s) => (
                      <label key={s.key} className="flex items-center gap-2 text-sm">
                        <Switch checked={!!perms[s.key]} onCheckedChange={(v) => setPerms((p) => ({ ...p, [s.key]: v }))} />
                        <span>{s.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {locations.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs uppercase tracking-wide text-muted-foreground">Locations</Label>
                    <p className="text-[11px] text-muted-foreground">Leave all off to give access to every location.</p>
                    <div className="grid gap-2">
                      {locations.map((l) => (
                        <label key={l.id} className="flex items-center gap-2 text-sm">
                          <Switch
                            checked={locIds.includes(l.id)}
                            onCheckedChange={(v) => setLocIds((ids) => (v ? [...ids, l.id] : ids.filter((x) => x !== l.id)))}
                          />
                          <span>{l.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
              <div className="min-w-0">
                <Label htmlFor="tm-booking-emails">Receive booking emails</Label>
                <p className="text-xs text-muted-foreground mt-1">New bookings, cancellations, and booking changes for their permitted locations.</p>
              </div>
              <Switch id="tm-booking-emails" checked={bookingEmailsEnabled} onCheckedChange={setBookingEmailsEnabled} />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? "Save" : "Create account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
