import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus, Trash2, Upload, UserRound } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { DAY_LABELS, DEFAULT_WORKING_HOURS, type WorkingHours } from "@/lib/availability";
import { fetchEmployees, syncEmployeeIntoServices, removeEmployeeFromServices, type Employee } from "@/lib/employees";

export function EmployeesManager() {
  const { user, businessId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const [rows, setRows] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [ownSchedule, setOwnSchedule] = useState(false);
  const [hours, setHours] = useState<WorkingHours>(DEFAULT_WORKING_HOURS);
  const [saving, setSaving] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const load = async () => {
    if (!bizId) return;
    setLoading(true);
    setRows(await fetchEmployees(bizId));
    setLoading(false);
  };
  useEffect(() => { void load(); /* eslint-disable-next-line */ }, [bizId]);

  const openForm = (e: Employee | null) => {
    setEditing(e);
    setName(e?.name ?? "");
    setEmail(e?.email ?? "");
    setImageUrl(e?.image_url ?? null);
    setOwnSchedule(!!e?.has_own_schedule);
    setHours(structuredClone(e?.working_hours ?? DEFAULT_WORKING_HOURS));
    setIsActive(e?.is_active ?? true);
    setOpen(true);
  };

  const upload = async (file: File) => {
    if (!user) return;
    if (file.size > 2 * 1024 * 1024) return toast.error("Image must be under 2MB");
    const ext = file.name.split(".").pop() ?? "png";
    const path = `${user.id}/staff/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("business-assets").upload(path, file, { upsert: true });
    if (error) return toast.error(error.message);
    setImageUrl(supabase.storage.from("business-assets").getPublicUrl(path).data.publicUrl);
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!name.trim()) return toast.error("Add a name");
    setSaving(true);
    const payload = {
      user_id: bizId,
      name: name.trim(),
      email: email.trim() || null,
      image_url: imageUrl,
      has_own_schedule: ownSchedule,
      working_hours: ownSchedule ? JSON.parse(JSON.stringify(hours)) : null,
      is_active: isActive,
    };
    const res = editing
      ? await supabase.from("employees").update(payload).eq("id", editing.id).select().single()
      : await supabase.from("employees").insert(payload).select().single();
    if (res.error) { setSaving(false); return toast.error(res.error.message); }
    if (editing) await syncEmployeeIntoServices(bizId, res.data as unknown as Employee);
    setSaving(false);
    toast.success(editing ? "Employee updated" : "Employee added");
    setOpen(false);
    void load();
  };

  const remove = async (e: Employee) => {
    if (!confirm(`Remove ${e.name}? They will be taken off every service.`)) return;
    const { error } = await supabase.from("employees").delete().eq("id", e.id);
    if (error) return toast.error(error.message);
    await removeEmployeeFromServices(bizId, e.id);
    toast.success("Employee removed");
    void load();
  };

  return (
    <section className="glass-strong rounded-2xl p-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 mb-5">
        <div className="min-w-0">
          <h2 className="font-semibold flex items-center gap-2"><UserRound className="h-4 w-4" /> Employees</h2>
          <p className="text-xs text-muted-foreground mt-1">Add your team once, then pick who provides each service.</p>
        </div>
        <Button type="button" size="sm" onClick={() => openForm(null)} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">
          <Plus className="h-4 w-4 mr-1" /> Add employee
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No employees yet.</p>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
          {rows.map((e) => (
            <div key={e.id} className={`glass rounded-xl p-3 grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 ${!e.is_active ? "opacity-60" : ""}`}>
              {e.image_url ? (
                <img src={e.image_url} alt={e.name} className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <div className="h-10 w-10 rounded-full bg-gradient-primary flex items-center justify-center text-sm font-semibold text-primary-foreground">
                  {e.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{e.name}</p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {e.email || "No email"} · {e.has_own_schedule ? "Custom schedule" : "Service schedule"}{!e.is_active && " · Inactive"}
                </p>
              </div>
              <Switch
                checked={e.is_active}
                aria-label={`${e.is_active ? "Deactivate" : "Activate"} ${e.name}`}
                onCheckedChange={async (checked) => {
                  const { data, error } = await supabase
                    .from("employees")
                    .update({ is_active: checked })
                    .eq("id", e.id)
                    .select()
                    .single();
                  if (error) return toast.error(error.message);
                  await syncEmployeeIntoServices(bizId, data as unknown as Employee);
                  toast.success(checked ? "Employee activated" : "Employee deactivated");
                  void load();
                }}
              />
              <div className="flex items-center">
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => openForm(e)}><Pencil className="h-4 w-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => remove(e)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="glass-strong max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Edit employee" : "New employee"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="flex items-center gap-3">
              <label className="shrink-0 cursor-pointer">
                {imageUrl ? (
                  <img src={imageUrl} alt="" className="h-14 w-14 rounded-full object-cover" />
                ) : (
                  <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center"><Upload className="h-4 w-4 text-muted-foreground" /></div>
                )}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
              </label>
              <div className="flex-1 space-y-2">
                <Label htmlFor="empname">Name</Label>
                <Input id="empname" required value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="empemail">Email (optional)</Label>
              <Input id="empemail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
              <p className="text-[11px] text-muted-foreground">They get an email when a customer books or cancels with them.</p>
            </div>
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center justify-between pb-3 border-b border-border/50">
                <div>
                  <p className="text-sm font-medium">Active status</p>
                  <p className="text-[11px] text-muted-foreground">If off, they won't show up for public bookings.</p>
                </div>
                <Switch checked={isActive} onCheckedChange={setIsActive} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Custom schedule</p>
                  <p className="text-[11px] text-muted-foreground">If off, they follow each service's schedule.</p>
                </div>
                <Switch checked={ownSchedule} onCheckedChange={setOwnSchedule} />
              </div>
              {ownSchedule && (
                <div className="space-y-1.5">
                  {DAY_LABELS.map(({ key, label }) => {
                    const d = hours[key] ?? DEFAULT_WORKING_HOURS[key];
                    const set = (patch: Partial<typeof d>) => setHours((h) => ({ ...h, [key]: { ...d, ...patch } }));
                    return (
                      <div key={key} className="flex items-center gap-2 text-sm">
                        <Switch checked={d.enabled} onCheckedChange={(v) => set({ enabled: v })} />
                        <span className="w-20 text-muted-foreground">{label}</span>
                        <Input type="time" value={d.open} disabled={!d.enabled} onChange={(e) => set({ open: e.target.value })} className="rounded-lg h-8 text-xs flex-1" />
                        <Input type="time" value={d.close} disabled={!d.enabled} onChange={(e) => set({ close: e.target.value })} className="rounded-lg h-8 text-xs flex-1" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? "Save" : "Add employee"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
