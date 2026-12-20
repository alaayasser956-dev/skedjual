import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { KeyRound, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/lib/data-client";
import { useAuth, type StudioRules } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { useStudioRefs } from "@/components/studio/useStudioRefs";
import { studioRemoveInstructorLogin, studioSaveInstructorLogin } from "@/lib/studio.functions";
import type { Instructor, StudioRoom } from "@/lib/studio";

export const Route = createFileRoute("/dashboard/studio/setup")({
  head: () => ({ meta: [{ title: "Studio setup — Skedjual Studios" }] }),
  component: () => <StudioGate staffOnly><SetupPage /></StudioGate>,
});

function SetupPage() {
  const { businessId, profile, membership, refreshProfile } = useAuth();
  const isOwner = !membership;
  const { instructors, rooms, reload } = useStudioRefs(businessId);
  const [rules, setRules] = useState<StudioRules>({});
  const [savingRules, setSavingRules] = useState(false);
  const [instr, setInstr] = useState<Instructor | "new" | null>(null);
  const [room, setRoom] = useState<StudioRoom | "new" | null>(null);

  useEffect(() => { setRules(profile?.studio_rules ?? {}); }, [profile?.studio_rules]);

  const saveRules = async () => {
    if (!businessId) return;
    setSavingRules(true);
    const clean = {
      no_show_deducts: rules.no_show_deducts !== false,
      cancel_cutoff_hours: Math.max(0, Math.min(Math.trunc(Number(rules.cancel_cutoff_hours) || 0), 168)),
      require_package: rules.require_package === true,
    };
    const { error } = await supabase.from("profiles").update({ studio_rules: clean }).eq("id", businessId);
    setSavingRules(false);
    if (error) return toast.error(error.message);
    toast.success("Studio rules saved");
    void refreshProfile();
  };

  const deleteRoom = async (r: StudioRoom) => {
    const { error } = await supabase.from("studio_rooms").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    void reload();
  };

  return (
    <div>
      <StudioHeader title="Studio setup" subtitle="Instructors, rooms and the rules your studio runs on." />
      <div className="grid xl:grid-cols-12 gap-4">
        <section className="glass rounded-2xl p-5 xl:col-span-7 min-w-0">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="font-semibold">Instructors</h2>
            <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setInstr("new")}><Plus className="h-4 w-4 mr-1" /> Add instructor</Button>
          </div>
          {instructors.length === 0 ? <p className="text-sm text-muted-foreground">No instructors yet.</p> : (
            <ul className="space-y-2">
              {instructors.map((i) => (
                <li key={i.id} className="rounded-xl border border-border p-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{i.name} {!i.is_active && <span className="text-xs text-muted-foreground font-normal">(inactive)</span>}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {i.commission_type === "percent" ? `${i.commission_value}% commission` : i.commission_type === "fixed" ? `${i.commission_value} per class taught` : "No commission"}
                      {" · "}{i.member_id ? `Login: ${i.email ?? "set"}` : "No login"}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setInstr(i)}><Pencil className="h-3.5 w-3.5 mr-1" /> Manage</Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground mt-3">Instructors are the same people listed in Settings. With a login they see only their own classes, participants and commission.</p>
        </section>

        <div className="xl:col-span-5 space-y-4 min-w-0">
          <section className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="font-semibold">Rooms & equipment</h2>
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setRoom("new")}><Plus className="h-4 w-4 mr-1" /> Add room</Button>
            </div>
            {rooms.length === 0 ? <p className="text-sm text-muted-foreground">No rooms yet. A room's capacity caps every class held in it.</p> : (
              <ul className="space-y-2">
                {rooms.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate"><span className="font-medium">{r.name}</span> <span className="text-muted-foreground">· {r.capacity} {r.equipment || "spots"}</span></span>
                    <span className="shrink-0">
                      <Button size="icon" variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => setRoom(r)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label={`Delete ${r.name}`} className="text-destructive" onClick={() => deleteRoom(r)}><Trash2 className="h-4 w-4" /></Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="glass rounded-2xl p-5 space-y-4">
            <h2 className="font-semibold">Studio rules</h2>
            <label className="flex items-start justify-between gap-4 text-sm">
              <span><span className="font-medium block">No-shows use a session</span><span className="text-xs text-muted-foreground">When someone is marked as a no-show, deduct one session from their package.</span></span>
              <Switch checked={rules.no_show_deducts !== false} onCheckedChange={(v) => setRules((r) => ({ ...r, no_show_deducts: v }))} aria-label="No-shows use a session" />
            </label>
            <label className="flex items-start justify-between gap-4 text-sm">
              <span><span className="font-medium block">Require an active package to book</span><span className="text-xs text-muted-foreground">Customers without remaining sessions can't book online. You can still add them yourself.</span></span>
              <Switch checked={rules.require_package === true} onCheckedChange={(v) => setRules((r) => ({ ...r, require_package: v }))} aria-label="Require an active package to book" />
            </label>
            <div className="space-y-1.5">
              <Label htmlFor="st-cut">Cancellation cut-off (hours before class)</Label>
              <Input id="st-cut" type="number" min={0} max={168} value={String(rules.cancel_cutoff_hours ?? 0)} onChange={(e) => setRules((r) => ({ ...r, cancel_cutoff_hours: Number(e.target.value) }))} className="rounded-xl w-32" />
              <p className="text-xs text-muted-foreground">Customers can cancel or move a class themselves until this point. 0 means until the class starts.</p>
            </div>
            <Button onClick={saveRules} disabled={savingRules} className="rounded-xl">{savingRules ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save rules"}</Button>
          </section>
        </div>
      </div>

      {businessId && instr && <InstructorDialog target={instr} bizId={businessId} isOwner={isOwner} onClose={() => setInstr(null)} onSaved={reload} />}
      {businessId && room && <RoomDialog target={room} bizId={businessId} onClose={() => setRoom(null)} onSaved={reload} />}
    </div>
  );
}

function InstructorDialog({ target, bizId, isOwner, onClose, onSaved }: { target: Instructor | "new"; bizId: string; isOwner: boolean; onClose: () => void; onSaved: () => void }) {
  const existing = target === "new" ? null : target;
  const saveLogin = useServerFn(studioSaveInstructorLogin);
  const removeLogin = useServerFn(studioRemoveInstructorLogin);
  const [name, setName] = useState(existing?.name ?? "");
  const [type, setType] = useState<Instructor["commission_type"]>(existing?.commission_type ?? "none");
  const [value, setValue] = useState(String(existing?.commission_value ?? 0));
  const [email, setEmail] = useState(existing?.email ?? "");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name: name.trim(), commission_type: type, commission_value: type === "none" ? 0 : Math.max(0, Number(value) || 0) };
      let id = existing?.id;
      if (existing) {
        const { error } = await supabase.from("employees").update(payload).eq("id", existing.id);
        if (error) throw new Error(error.message);
      } else {
        const { data, error } = await supabase.from("employees").insert({ ...payload, user_id: bizId, email: email.trim() || null }).select("id").single();
        if (error) throw new Error(error.message);
        id = data.id;
      }
      if (isOwner && id && password) {
        if (!existing?.member_id && !email.trim()) throw new Error("Enter an email for the login.");
        await saveLogin({ data: { employeeId: id, ...(email.trim() ? { email: email.trim() } : {}), password } });
      }
      toast.success("Instructor saved");
      onSaved(); onClose();
    } catch (err) {
      toast.error(err instanceof Response ? await err.text() : err instanceof Error ? err.message : "Could not save");
    }
    setSaving(false);
  };

  const dropLogin = async () => {
    if (!existing) return;
    setSaving(true);
    try {
      await removeLogin({ data: { employeeId: existing.id } });
      toast.success("Login removed");
      onSaved(); onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove the login");
    }
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="glass-strong max-w-md">
        <DialogHeader>
          <DialogTitle>{existing ? existing.name : "Add instructor"}</DialogTitle>
          <DialogDescription>Commission and sign-in for this instructor.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="in-name">Name</Label><Input id="in-name" required value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Commission</Label>
              <Select value={type} onValueChange={(v) => setType(v as Instructor["commission_type"])}>
                <SelectTrigger className="rounded-xl" aria-label="Commission type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="percent">Percentage</SelectItem>
                  <SelectItem value="fixed">Fixed per class</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {type !== "none" && (
              <div className="space-y-1.5">
                <Label htmlFor="in-val">{type === "percent" ? "Percent (%)" : "Amount per class taught"}</Label>
                <Input id="in-val" type="number" min={0} max={type === "percent" ? 100 : undefined} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} className="rounded-xl" />
              </div>
            )}
          </div>
          {isOwner ? (
            <div className="rounded-xl border border-border p-3 space-y-3">
              <p className="text-sm font-medium flex items-center gap-2"><KeyRound className="h-4 w-4" /> {existing?.member_id ? "Instructor login" : "Give this instructor a login (optional)"}</p>
              <div className="space-y-1.5"><Label htmlFor="in-email">Email</Label><Input id="in-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" /></div>
              <div className="space-y-1.5"><Label htmlFor="in-pw">{existing?.member_id ? "New password (leave blank to keep)" : "Password"}</Label><Input id="in-pw" type="text" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" className="rounded-xl" /></div>
              {existing?.member_id && <Button type="button" size="sm" variant="outline" className="rounded-lg text-destructive" disabled={saving} onClick={dropLogin}>Remove login</Button>}
            </div>
          ) : <p className="text-xs text-muted-foreground">Only the business owner can create or change instructor logins.</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
    if (error) return toast.error(error.message);
    onSaved(); onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="glass-strong max-w-md">
        <DialogHeader><DialogTitle>{existing ? "Edit room" : "Add room"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="rm-name">Room name</Label><Input id="rm-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Reformer room" className="rounded-xl" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rm-cap">Capacity</Label><Input id="rm-cap" type="number" min={1} max={1000} required value={capacity} onChange={(e) => setCapacity(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-1.5"><Label htmlFor="rm-eq">Equipment (optional)</Label><Input id="rm-eq" maxLength={200} value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder="reformer beds" className="rounded-xl" /></div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
