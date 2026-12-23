import { useMemo, useState, type FormEvent } from "react";
import { Check, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { Chip } from "@/components/Chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { currencySymbol } from "@/lib/currency";
import { toStaffSnapshot, type Employee } from "@/lib/employees";
import { SALON_MENU } from "@/lib/salon";
import { startingHours, summarizeHours } from "@/lib/service-hours";
import type { BusinessLocation, Service, ServiceCategory } from "@/lib/services";

interface Row { key: string; category: string; name: string; minutes: string; price: string; on: boolean; own: boolean }

interface Props {
  bizId: string;
  currency: string;
  timeZone: string;
  services: Service[];
  locations: BusinessLocation[];
  categories: ServiceCategory[];
  employees: Employee[];
  onClose: () => void;
  onSaved: () => void;
}

/** Builds a salon's menu in one go: tick common services or type your own, with a price and length for each. */
export function AddServicesDialog({ bizId, currency, timeZone, services, locations, categories, employees, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<Row[]>(() =>
    SALON_MENU.flatMap((g) => g.items.map(([name, minutes]) => ({ key: name, category: g.category, name, minutes: String(minutes), price: "", on: false, own: false }))));
  const [placeId, setPlaceId] = useState(locations[0]?.id ?? "");
  const [staffIds, setStaffIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const here = services.filter((s) => (s.location_id ?? "") === placeId);
  const taken = new Set(here.map((s) => s.name.trim().toLowerCase()));
  const hours = useMemo(() => startingHours(services, placeId || null, timeZone), [services, placeId, timeZone]);
  const active = employees.filter((e) => e.is_active);
  const isTaken = (r: Row) => !r.own && taken.has(r.name.toLowerCase());
  const picked = rows.filter((r) => r.on && r.name.trim() && !isTaken(r));
  const change = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addOwn = (category: string) => setRows((all) => [...all, { key: crypto.randomUUID(), category, name: "", minutes: "30", price: "", on: true, own: true }]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || picked.length === 0) return;
    setSaving(true);
    const fail = (message: string) => { setSaving(false); toast.error(message); };
    // Use the salon's own category of that name when it has one at this location.
    const ids = new Map<string, string>();
    for (const name of new Set(picked.map((r) => r.category))) {
      const found = categories.find((c) => c.name.trim().toLowerCase() === name.toLowerCase() && (c.location_ids.length === 0 || c.location_ids.includes(placeId)));
      if (found) { ids.set(name, found.id); continue; }
      const { data, error } = await supabase.from("service_categories").insert({ user_id: bizId, name, description: null, location_ids: placeId ? [placeId] : [] }).select("id").single();
      if (error) return fail(error.message);
      ids.set(name, data.id);
    }
    const staff = JSON.parse(JSON.stringify(employees.filter((x) => staffIds.includes(x.id)).map(toStaffSnapshot)));
    const { error } = await supabase.from("services").insert(picked.map((r) => ({
      user_id: bizId,
      name: r.name.trim(),
      duration_minutes: Math.max(5, Math.min(480, parseInt(r.minutes) || 30)),
      price_cents: Math.max(0, Math.round((parseFloat(r.price) || 0) * 100)),
      slot_interval_minutes: 30,
      slot_capacity: 1,
      location_id: placeId || null,
      category_id: ids.get(r.category) ?? null,
      staff_members: staff,
      working_hours: JSON.parse(JSON.stringify(hours.hours)),
    })));
    if (error) return fail(error.message);
    toast.success(`${picked.length} service${picked.length === 1 ? "" : "s"} added`);
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="glass-strong flex max-h-[92dvh] max-w-2xl flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left sm:px-6">
          <DialogTitle>Add several services</DialogTitle>
          <DialogDescription>Tick what you offer, then set the price and length. You can change everything later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-6">
            {locations.length > 1 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Where?</legend>
                <div className="flex flex-wrap gap-2">{locations.map((l) => <Chip key={l.id} selected={placeId === l.id} onClick={() => setPlaceId(l.id)}><span className="truncate">{l.name}</span></Chip>)}</div>
              </fieldset>
            )}
            {active.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Who does these?</legend>
                <div className="flex flex-wrap gap-2">
                  {active.map((m) => {
                    const on = staffIds.includes(m.id);
                    return <Chip key={m.id} selected={on} onClick={() => setStaffIds((ids) => (on ? ids.filter((x) => x !== m.id) : [...ids, m.id]))}>{on && <Check className="h-3.5 w-3.5" />}<span className="truncate">{m.name}</span></Chip>;
                  })}
                </div>
                <p className="text-xs text-muted-foreground">For everything you add now. Add hair first, then come back for nails, if different people do them.</p>
              </fieldset>
            )}
            {SALON_MENU.map((g) => (
              <section key={g.category} aria-label={g.category}>
                <h3 className="mb-1 text-sm font-semibold">{g.category}</h3>
                <ul className="divide-y divide-border">
                  {rows.filter((r) => r.category === g.category).map((r) => {
                    const have = isTaken(r);
                    const label = r.name || "New service";
                    return (
                      <li key={r.key} className="py-1.5">
                        <div className="flex min-h-11 items-center gap-3">
                          <button type="button" role="checkbox" aria-checked={have || r.on} aria-label={label} disabled={have} onClick={() => change(r.key, { on: !r.on })} className={`flex min-h-11 items-center gap-3 text-left disabled:opacity-50 ${r.own ? "" : "min-w-0 flex-1"}`}>
                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${have || r.on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}>{(have || r.on) && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
                            {!r.own && <span className="min-w-0 truncate text-sm">{r.name}{have && <span className="text-muted-foreground"> · added</span>}</span>}
                          </button>
                          {r.own && <Input autoFocus maxLength={120} aria-label="Service name" value={r.name} onChange={(e) => change(r.key, { name: e.target.value })} placeholder="Service name" className="h-10 min-w-0 flex-1 rounded-xl" />}
                          {r.on && !have && (
                            <span className="flex shrink-0 gap-2">
                              <span className="relative"><Input type="number" inputMode="numeric" min={5} max={480} aria-label={`Minutes for ${label}`} value={r.minutes} onChange={(e) => change(r.key, { minutes: e.target.value })} className="h-10 w-24 rounded-xl pr-10 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" /><span className="pointer-events-none absolute right-3 top-2.5 text-xs leading-5 text-muted-foreground">min</span></span>
                              <Input type="number" inputMode="decimal" min={0} step="0.01" aria-label={`Price of ${label}`} value={r.price} onChange={(e) => change(r.key, { price: e.target.value })} placeholder={currencySymbol(currency)} className="h-10 w-20 rounded-xl" />
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <button type="button" onClick={() => addOwn(g.category)} className="flex min-h-10 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"><Plus className="h-4 w-4" /> Something else</button>
              </section>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
            <p className="min-w-0 text-xs text-muted-foreground">Hours: {summarizeHours(hours.hours)}</p>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="ghost" onClick={onClose} className="hidden rounded-xl sm:inline-flex">Cancel</Button>
              <Button type="submit" disabled={saving || picked.length === 0} className="rounded-xl">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{picked.length ? `Add ${picked.length}` : "Add"}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
