import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth, type StudioRules } from "@/lib/auth-context";
import { fetchRooms, type StudioRoom } from "@/lib/studio";
import type { BusinessLocation } from "@/lib/services";
import { LocationDialog } from "@/components/LocationDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The Studio tab in Settings: the rules, the rooms and the locations of a studio. */
export function StudioSettings() {
  const { profile } = useAuth();
  const features = profile?.features ?? {};
  return (
    <div className="space-y-4">
      <Rules />
      {features.studio_rooms_enabled !== false && <Rooms />}
      {features.services_enabled !== false && <Locations />}
    </div>
  );
}

function Rules() {
  const { businessId, profile, refreshProfile } = useAuth();
  const features = profile?.features ?? {};
  const packagesOn = features.studio_packages_enabled !== false;
  const [rules, setRules] = useState<StudioRules>(profile?.studio_rules ?? {});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!businessId) return;
    setSaving(true);
    const clean = {
      no_show_deducts: rules.no_show_deducts !== false,
      cancel_cutoff_hours: Math.max(0, Math.min(Math.trunc(Number(rules.cancel_cutoff_hours) || 0), 168)),
      require_package: rules.require_package === true,
      instructors_see_contacts: rules.instructors_see_contacts === true,
    };
    const { error } = await supabase.from("profiles").update({ studio_rules: clean }).eq("id", businessId);
    setSaving(false);
    if (error) return void toast.error(error.message);
    toast.success("Studio rules saved");
    void refreshProfile();
  };

  const rule = (key: "no_show_deducts" | "require_package" | "instructors_see_contacts", title: string, text: string, on: boolean) => (
    <div className="flex items-center justify-between gap-4 py-4">
      <div className="min-w-0"><Label htmlFor={`rule-${key}`} className="text-sm font-medium">{title}</Label><p className="mt-1 text-xs text-muted-foreground">{text}</p></div>
      <Switch id={`rule-${key}`} checked={on} onCheckedChange={(v) => setRules((r) => ({ ...r, [key]: v }))} />
    </div>
  );

  return (
    <section className="glass-strong rounded-2xl p-5 md:p-6">
      <h2 className="text-lg font-semibold">Rules</h2>
      <div className="divide-y divide-border">
        {packagesOn && rule("no_show_deducts", "No-shows use a session", "When someone doesn't come, one session is taken from their package. The instructor isn't paid for it.", rules.no_show_deducts !== false)}
        {packagesOn && rule("require_package", "Only clients with a package can book online", "You can still add anyone to a class yourself.", rules.require_package === true)}
        {features.studio_logins_enabled !== false && rule("instructors_see_contacts", "Instructors see phone numbers and emails", "Only of clients who book their own classes.", rules.instructors_see_contacts === true)}
        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="min-w-0"><Label htmlFor="st-cut" className="text-sm font-medium">Clients can cancel or move until</Label><p className="mt-1 text-xs text-muted-foreground">0 means until the class starts.</p></div>
          <div className="flex items-center gap-2 text-sm"><Input id="st-cut" type="number" min={0} max={168} value={String(rules.cancel_cutoff_hours ?? 0)} onChange={(e) => setRules((r) => ({ ...r, cancel_cutoff_hours: Number(e.target.value) }))} className="w-20 rounded-xl" /> hours before</div>
        </div>
      </div>
      <Button onClick={() => void save()} disabled={saving} className="mt-2 rounded-xl">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save rules</Button>
    </section>
  );
}

function ListSection({ title, text, add, onAdd, empty, children }: { title: string; text: string; add: string; onAdd: (() => void) | null; empty: boolean; children: ReactNode }) {
  return (
    <section className="glass-strong rounded-2xl p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="text-lg font-semibold">{title}</h2><p className="mt-0.5 text-sm text-muted-foreground">{text}</p></div>
        {onAdd && <Button variant="outline" className="shrink-0 rounded-xl" onClick={onAdd}><Plus className="mr-1 h-4 w-4" /> {add}</Button>}
      </div>
      {!empty && <ul className="mt-3 divide-y divide-border">{children}</ul>}
    </section>
  );
}

function Row({ name, detail, onEdit, onRemove }: { name: string; detail: string; onEdit: () => void; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-1 py-2.5">
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{name}</p>{detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}</div>
      <Button variant="ghost" size="icon" className="rounded-lg" aria-label={`Edit ${name}`} onClick={onEdit}><Pencil className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon" className="rounded-lg text-destructive hover:text-destructive" aria-label={`Delete ${name}`} onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
    </li>
  );
}

function Rooms() {
  const { businessId } = useAuth();
  const [rooms, setRooms] = useState<StudioRoom[]>([]);
  const [form, setForm] = useState<StudioRoom | "new" | null>(null);
  const load = useCallback(async () => { if (businessId) setRooms(await fetchRooms(businessId)); }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  const remove = async (r: StudioRoom) => {
    if (!confirm(`Delete ${r.name}? Classes planned there stay, without a room.`)) return;
    const { error } = await supabase.from("studio_rooms").delete().eq("id", r.id);
    if (error) return void toast.error(error.message);
    void load();
  };

  return (
    <>
      <ListSection title="Rooms" text="A class can't take more people than its room fits." add="Add room" onAdd={() => setForm("new")} empty={rooms.length === 0}>
        {rooms.map((r) => <Row key={r.id} name={r.name} detail={[`${r.capacity} spots`, r.equipment].filter(Boolean).join(" · ")} onEdit={() => setForm(r)} onRemove={() => void remove(r)} />)}
      </ListSection>
      {form && businessId && <RoomDialog target={form} bizId={businessId} onClose={() => setForm(null)} onSaved={() => void load()} />}
    </>
  );
}

function RoomDialog({ target, bizId, onClose, onSaved }: { target: StudioRoom | "new"; bizId: string; onClose: () => void; onSaved: () => void }) {
  const existing = target === "new" ? null : target;
  const [name, setName] = useState(existing?.name ?? "");
  const [capacity, setCapacity] = useState(String(existing?.capacity ?? 8));
  const [equipment, setEquipment] = useState(existing?.equipment ?? "");
  const [saving, setSaving] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = { name: name.trim(), capacity: Math.max(1, Math.min(Math.trunc(Number(capacity)) || 1, 1000)), equipment: equipment.trim() || null };
    const { error } = existing
      ? await supabase.from("studio_rooms").update(payload).eq("id", existing.id)
      : await supabase.from("studio_rooms").insert({ ...payload, user_id: bizId });
    setSaving(false);
    if (error) return void toast.error(error.message);
    onSaved();
    onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent aria-describedby={undefined} className="glass-strong max-w-md">
        <DialogHeader><DialogTitle>{existing ? "Edit room" : "Add room"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="rm-name">Room name</Label><Input id="rm-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Reformer room" className="rounded-xl" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rm-cap">Spots</Label><Input id="rm-cap" type="number" min={1} max={1000} required value={capacity} onChange={(e) => setCapacity(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-1.5"><Label htmlFor="rm-eq">Equipment (optional)</Label><Input id="rm-eq" maxLength={200} value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="Reformer beds" className="rounded-xl" /></div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Locations() {
  const { businessId, profile } = useAuth();
  const multiple = profile?.features?.multi_location_enabled !== false;
  const [rows, setRows] = useState<BusinessLocation[]>([]);
  const [form, setForm] = useState<{ editing: BusinessLocation | null } | null>(null);
  const load = useCallback(async () => {
    if (!businessId) return;
    const { data } = await supabase.from("locations").select("id, name, address, maps_url").eq("user_id", businessId).order("created_at");
    setRows((data ?? []) as BusinessLocation[]);
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  const remove = async (l: BusinessLocation) => {
    if (!confirm(`Delete ${l.name}? Classes planned there stay, without a location.`)) return;
    const { error } = await supabase.from("locations").delete().eq("id", l.id);
    if (error) return void toast.error(error.message);
    void load();
  };

  return (
    <>
      <ListSection title="Locations" text="The address goes on tickets and booking emails." add="Add location" onAdd={multiple || rows.length === 0 ? () => setForm({ editing: null }) : null} empty={rows.length === 0}>
        {rows.map((l) => <Row key={l.id} name={l.name} detail={l.address ?? ""} onEdit={() => setForm({ editing: l })} onRemove={() => void remove(l)} />)}
      </ListSection>
      {form && businessId && <LocationDialog editing={form.editing} bizId={businessId} onClose={() => setForm(null)} onSaved={() => void load()} />}
    </>
  );
}
