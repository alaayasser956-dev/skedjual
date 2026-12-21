import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, Plus } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { currencySymbol } from "@/lib/currency";
import { DAY_LABELS, DEFAULT_WORKING_HOURS, type WorkingHours } from "@/lib/availability";
import { toStaffSnapshot, type Employee } from "@/lib/employees";
import { startingHours, summarizeHours } from "@/lib/service-hours";
import type { BusinessLocation, Service, ServiceCategory } from "@/lib/services";

/** What the form was opened for. `copy` starts a new service from an existing one. */
export type ServiceFormTarget =
  | { mode: "new"; locationId?: string; categoryId?: string }
  | { mode: "edit" | "copy"; service: Service };

interface Props {
  target: ServiceFormTarget;
  bizId: string;
  currency: string;
  timeZone: string;
  multiLocation: boolean;
  services: Service[];
  locations: BusinessLocation[];
  categories: ServiceCategory[];
  employees: Employee[];
  onCategoryAdded: (c: ServiceCategory) => void;
  onEmployeeAdded: (e: Employee) => void;
  onClose: () => void;
  onSaved: (saved: { locationId: string | null; categoryId: string | null }[]) => void;
}

const UNLIMITED = 1000000;
const DURATIONS = [15, 30, 45, 60, 90];
const durationLabel = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

type BookingMode = "time" | "date" | "none";
const BOOKING_MODES: { id: BookingMode; label: string; hint: string }[] = [
  { id: "time", label: "Date and time", hint: "Clients choose a day and a time." },
  { id: "date", label: "Date only", hint: "Clients choose a day, with no set time." },
  { id: "none", label: "No date", hint: "Clients book straight away, without a date." },
];

function Chip({ selected, onClick, children, label }: { selected: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={`inline-flex min-h-10 max-w-full items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-secondary"
      }`}
    >
      {children}
    </button>
  );
}

/** "+ New" chip that turns into a small text field, so nobody has to leave the form. */
function InlineAdd({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (name: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (busy) return;
    if (!value.trim()) return setOpen(false);
    setBusy(true);
    const ok = await onAdd(value.trim());
    setBusy(false);
    if (ok) { setValue(""); setOpen(false); }
  };
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-border px-4 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground">
        <Plus className="h-3.5 w-3.5" /> {label}
      </button>
    );
  }
  return (
    <div className="flex w-full items-center gap-2">
      <Input
        autoFocus
        aria-label={placeholder}
        value={value}
        placeholder={placeholder}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); void add(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }}
        className="min-w-0 flex-1 rounded-xl"
      />
      <Button type="button" variant="outline" disabled={busy} onClick={() => void add()} className="rounded-xl">{busy ? "Adding…" : "Add"}</Button>
    </div>
  );
}

/** Add, edit or duplicate a service. Mount it fresh for each opening: its fields start from `target`. */
export function ServiceForm({
  target, bizId, currency, timeZone, multiLocation, services, locations, categories, employees,
  onCategoryAdded, onEmployeeAdded, onClose, onSaved,
}: Props) {
  const source = target.mode === "new" ? null : target.service;
  const editing = target.mode === "edit";

  const [name, setName] = useState(source ? (editing ? source.name : `${source.name} copy`) : "");
  const [price, setPrice] = useState(source?.price_cents ? String(source.price_cents / 100) : "");
  const [duration, setDuration] = useState(String(source?.duration_minutes ?? 30));
  const [hasDuration, setHasDuration] = useState(source ? source.has_duration !== false : true);
  const [customDuration, setCustomDuration] = useState(!!source && source.has_duration !== false && !DURATIONS.includes(source.duration_minutes));
  const [locIds, setLocIds] = useState<string[]>(() => {
    const id = source ? source.location_id : (target.mode === "new" && target.locationId) || locations[0]?.id;
    return id ? [id] : [];
  });
  const [categoryId, setCategoryId] = useState((source ? source.category_id : target.mode === "new" && target.categoryId) || "");
  const [staffIds, setStaffIds] = useState<string[]>(
    () => (source?.staff_members ?? []).map((m) => m.id).filter((id) => employees.some((e) => e.id === id)),
  );
  const [ownHours, setOwnHours] = useState<WorkingHours | null>(source?.working_hours ? structuredClone(source.working_hours) : null);
  const [hoursOpen, setHoursOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<BookingMode>(source?.has_schedule === false ? "none" : source?.has_time === false ? "date" : "time");
  const [slotInterval, setSlotInterval] = useState(String(source?.slot_interval_minutes ?? 30));
  const [unlimited, setUnlimited] = useState((source?.slot_capacity ?? 1) >= UNLIMITED);
  const [capacity, setCapacity] = useState(String((source?.slot_capacity ?? 1) >= UNLIMITED ? 1 : source?.slot_capacity ?? 1));
  const [description, setDescription] = useState(source?.description ?? "");
  const [saving, setSaving] = useState(false);

  const start = useMemo(() => startingHours(services, locIds[0] ?? null, timeZone), [services, locIds, timeZone]);
  const hours = ownHours ?? start.hours;

  const availableAt = (c: ServiceCategory, locId: string | null) =>
    c.location_ids.length === 0 || (!!locId && c.location_ids.includes(locId));
  const categoryOptions = categories.filter((c) => (locIds.length ? locIds : [null]).some((id) => availableAt(c, id)));

  // An existing service lives in one place; a new one can be added to several at once.
  const manyLocations = multiLocation && !editing;
  const showLocations = locations.length > 1 || (locations.length === 1 && !!source && source.location_id !== locations[0].id);
  const toggleLocation = (id: string) => {
    const next = locIds.includes(id) ? locIds.filter((x) => x !== id) : manyLocations ? [...locIds, id] : [id];
    setLocIds(next);
    const cat = categories.find((c) => c.id === categoryId);
    if (cat && !(next.length ? next : [null]).some((l) => availableAt(cat, l))) setCategoryId("");
  };

  const addCategory = async (newName: string) => {
    const existing = categoryOptions.find((c) => c.name.toLowerCase() === newName.toLowerCase());
    if (existing) { setCategoryId(existing.id); return true; }
    const { data, error } = await supabase
      .from("service_categories")
      .insert({ user_id: bizId, name: newName, description: null, location_ids: locIds })
      .select("id, name, description, location_ids, sort_order, location_sort")
      .single();
    if (error) { toast.error(error.message); return false; }
    const added = data as unknown as ServiceCategory;
    onCategoryAdded({ ...added, location_ids: added.location_ids ?? [] });
    setCategoryId(added.id);
    return true;
  };

  const addEmployee = async (newName: string) => {
    const { data, error } = await supabase
      .from("employees")
      .insert({ user_id: bizId, name: newName, has_own_schedule: false, is_active: true })
      .select("id, name, email, image_url, has_own_schedule, working_hours, is_active")
      .single();
    if (error) { toast.error(error.message); return false; }
    const added = data as unknown as Employee;
    onEmployeeAdded(added);
    setStaffIds((ids) => [...ids, added.id]);
    return true;
  };

  const setDay = (key: string, patch: Partial<WorkingHours[string]>) =>
    setOwnHours({ ...hours, [key]: { ...(hours[key] ?? DEFAULT_WORKING_HOURS[key]), ...patch } });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) return toast.error("Give the service a name");
    const minutes = (v: string) => Math.max(5, Math.min(480, parseInt(v) || 30));
    const payload = {
      user_id: bizId,
      name: name.trim(),
      description: description.trim() || null,
      duration_minutes: minutes(hasDuration ? duration : slotInterval),
      has_duration: hasDuration,
      has_schedule: bookingMode !== "none",
      // Kept as it was while there is no date to pick, so switching back restores it.
      has_time: bookingMode === "none" ? source?.has_time !== false : bookingMode === "time",
      price_cents: Math.max(0, Math.round((parseFloat(price) || 0) * 100)),
      slot_interval_minutes: minutes(slotInterval),
      slot_capacity: unlimited ? UNLIMITED : Math.max(1, Math.min(100, parseInt(capacity) || 1)),
      staff_members: JSON.parse(JSON.stringify(staffIds.flatMap((id) => employees.find((x) => x.id === id) ?? []).map(toStaffSnapshot))),
      working_hours: JSON.parse(JSON.stringify(hours)),
    };
    setSaving(true);
    if (editing && source) {
      const row = { ...payload, location_id: locIds[0] ?? null, category_id: categoryId || null };
      const { error } = await supabase.from("services").update(row).eq("id", source.id);
      setSaving(false);
      if (error) return toast.error(error.message);
      toast.success("Service saved");
      return onSaved([{ locationId: row.location_id, categoryId: row.category_id }]);
    }
    // One independent copy per location; the category follows only where it is offered.
    const cat = categories.find((c) => c.id === categoryId);
    const rows = (locIds.length ? locIds : [null]).map((locId) => ({
      ...payload,
      location_id: locId,
      category_id: cat && availableAt(cat, locId) ? cat.id : null,
    }));
    const { error } = await supabase.from("services").insert(rows);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(rows.length > 1 ? `${payload.name} added to ${rows.length} locations` : `${payload.name} added`);
    onSaved(rows.map((r) => ({ locationId: r.location_id, categoryId: r.category_id })));
  };

  const modeHint = BOOKING_MODES.find((m) => m.id === bookingMode)?.hint;

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="glass-strong flex max-h-[92dvh] flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left sm:px-6">
          <DialogTitle>{editing ? "Edit service" : target.mode === "copy" ? "Duplicate service" : "New service"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-6">
            <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3">
              <div className="space-y-2">
                <Label htmlFor="svc-name">Name</Label>
                <Input id="svc-name" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="Haircut" className="rounded-xl" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="svc-price">Price ({currencySymbol(currency)})</Label>
                <Input id="svc-price" type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Optional" className="rounded-xl" />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">How long does it take?</legend>
              <div className="flex flex-wrap gap-2">
                {DURATIONS.map((m) => (
                  <Chip key={m} selected={hasDuration && !customDuration && duration === String(m)} onClick={() => { setHasDuration(true); setCustomDuration(false); setDuration(String(m)); }}>
                    {durationLabel(m)}
                  </Chip>
                ))}
                <Chip selected={hasDuration && customDuration} onClick={() => { setHasDuration(true); setCustomDuration(true); }}>Other</Chip>
                <Chip selected={!hasDuration} onClick={() => { setHasDuration(false); setCustomDuration(false); }}>No duration</Chip>
              </div>
              {hasDuration && customDuration && (
                <div className="flex items-center gap-2 pt-1">
                  <Input aria-label="Duration in minutes" type="number" inputMode="numeric" min={5} max={480} required value={duration} onChange={(e) => setDuration(e.target.value)} className="w-28 rounded-xl" />
                  <span className="text-sm text-muted-foreground">minutes</span>
                </div>
              )}
            </fieldset>

            {showLocations && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Where?</legend>
                <div className="flex flex-wrap gap-2">
                  {locations.map((l) => (
                    <Chip key={l.id} selected={locIds.includes(l.id)} onClick={() => toggleLocation(l.id)}>
                      {locIds.includes(l.id) && <Check className="h-3.5 w-3.5 shrink-0" />}<span className="truncate">{l.name}</span>
                    </Chip>
                  ))}
                </div>
                {locIds.length === 0 && <p className="text-xs text-muted-foreground">No location picked, so it shows for every client.</p>}
                {locIds.length > 1 && <p className="text-xs text-muted-foreground">Each location gets its own copy that you can edit separately.</p>}
              </fieldset>
            )}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Category <span className="font-normal text-muted-foreground">(optional)</span></legend>
              <div className="flex flex-wrap gap-2">
                {categoryOptions.map((c) => (
                  <Chip key={c.id} selected={categoryId === c.id} onClick={() => setCategoryId(categoryId === c.id ? "" : c.id)}>
                    <span className="truncate">{c.name}</span>
                  </Chip>
                ))}
                <InlineAdd label="New category" placeholder="Category name" onAdd={addCategory} />
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Who does it? <span className="font-normal text-muted-foreground">(optional)</span></legend>
              <div className="flex flex-wrap gap-2">
                {employees.filter((e) => e.is_active || staffIds.includes(e.id)).map((e) => {
                  const on = staffIds.includes(e.id);
                  return (
                    <Chip key={e.id} selected={on} onClick={() => setStaffIds((ids) => (on ? ids.filter((x) => x !== e.id) : [...ids, e.id]))}>
                      {on ? <Check className="h-3.5 w-3.5 shrink-0" /> : e.image_url ? <img src={e.image_url} alt="" className="-ml-2 h-6 w-6 rounded-full object-cover" /> : null}
                      <span className="truncate">{e.name}{e.is_active ? "" : " (inactive)"}</span>
                    </Chip>
                  );
                })}
                <InlineAdd label="New employee" placeholder="Employee name" onAdd={addEmployee} />
              </div>
            </fieldset>

            {bookingMode !== "none" && (
              <div className="rounded-2xl border border-border">
                <button type="button" aria-expanded={hoursOpen} onClick={() => setHoursOpen((o) => !o)} className="flex w-full items-center gap-3 p-4 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{bookingMode === "time" ? "Hours" : "Days"}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{summarizeHours(hours, bookingMode === "time")}</span>
                    {!ownHours && start.inherited && <span className="mt-0.5 block text-xs text-muted-foreground">Same as your other services</span>}
                  </span>
                  <span className="text-sm font-medium">{hoursOpen ? "Done" : "Change"}</span>
                </button>
                {hoursOpen && (
                  <div className="space-y-2 border-t border-border p-4">
                    {DAY_LABELS.map(({ key, label }) => {
                      const d = hours[key] ?? DEFAULT_WORKING_HOURS[key];
                      return (
                        <div key={key} className="flex min-h-9 items-center gap-2 text-sm">
                          <Switch checked={d.enabled} onCheckedChange={(v) => setDay(key, { enabled: v })} aria-label={label} />
                          <span className={`w-10 shrink-0 sm:w-24 ${d.enabled ? "" : "text-muted-foreground"}`}><span className="sm:hidden">{label.slice(0, 3)}</span><span className="hidden sm:inline">{label}</span></span>
                          {bookingMode === "time" && (d.enabled ? (
                            <>
                              <Input type="time" aria-label={`${label} opens`} value={d.open} onChange={(e) => setDay(key, { open: e.target.value })} className="h-9 min-w-0 flex-1 rounded-lg px-2 text-xs" />
                              <Input type="time" aria-label={`${label} closes`} value={d.close} onChange={(e) => setDay(key, { close: e.target.value })} className="h-9 min-w-0 flex-1 rounded-lg px-2 text-xs" />
                            </>
                          ) : <span className="text-xs text-muted-foreground">Closed</span>)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div>
              <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)} className="flex min-h-10 items-center gap-1.5 text-sm font-medium">
                More options <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              </button>
              {moreOpen && (
                <div className="mt-3 space-y-6">
                  <div className="space-y-2">
                    <Label htmlFor="svc-desc">Description</Label>
                    <Textarea id="svc-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Shown to clients on your booking page" className="rounded-xl" rows={2} />
                  </div>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">What do clients choose?</legend>
                    <div className="flex flex-wrap gap-2">
                      {BOOKING_MODES.map((m) => <Chip key={m.id} selected={bookingMode === m.id} onClick={() => setBookingMode(m.id)}>{m.label}</Chip>)}
                    </div>
                    <p className="text-xs text-muted-foreground">{modeHint}</p>
                  </fieldset>
                  {bookingMode !== "none" && (
                    <div className="space-y-2">
                      <Label htmlFor="svc-cap">{bookingMode === "time" ? "Clients at the same time" : "Bookings per day"}</Label>
                      <div className="flex items-center gap-4">
                        <Input id="svc-cap" type="number" inputMode="numeric" min={1} max={100} required={!unlimited} disabled={unlimited} value={unlimited ? "" : capacity} placeholder="No limit" onChange={(e) => setCapacity(e.target.value)} className="w-28 rounded-xl" />
                        <label className="flex items-center gap-2 text-sm"><Switch checked={unlimited} onCheckedChange={setUnlimited} /> No limit</label>
                      </div>
                    </div>
                  )}
                  {bookingMode === "time" && (
                    <div className="space-y-2">
                      <Label htmlFor="svc-int">Offer a start time every</Label>
                      <div className="flex items-center gap-2">
                        <Input id="svc-int" type="number" inputMode="numeric" min={5} max={480} required value={slotInterval} onChange={(e) => setSlotInterval(e.target.value)} className="w-28 rounded-xl" />
                        <span className="text-sm text-muted-foreground">minutes</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border px-5 py-4 sm:px-6">
            <Button type="button" variant="ghost" onClick={onClose} className="rounded-xl">Cancel</Button>
            <Button type="submit" disabled={saving} className="flex-1 rounded-xl sm:flex-none">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editing ? "Save" : "Add service"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
