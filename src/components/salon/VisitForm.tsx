import { useEffect, useMemo, useState, type FormEvent } from "react";
import { addDays, format } from "date-fns";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Chip } from "@/components/Chip";
import { ClientPicker, useClientPicker } from "@/components/ClientPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatMoney } from "@/lib/currency";
import { lengthLabel, visitError, type PlannedService, type Visit, type VisitRow, type VisitTime } from "@/lib/salon";
import { sendBookingRescheduleConfirmation } from "@/lib/booking-emails.functions";
import { sendTeamBookingEvent } from "@/lib/team-booking-events.functions";
import { bizDate } from "@/lib/business-clock";

interface ServiceRow {
  id: string;
  name: string;
  duration_minutes: number;
  price_cents: number;
  is_active: boolean;
  location_id: string | null;
  category_id: string | null;
  staff_members: { id: string }[] | null;
}
interface Named { id: string; name: string }
interface Line { key: string; serviceId: string; staffId: string; minutes: string }

export interface VisitFormRow extends VisitRow {
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  notes: string | null;
  service_id: string | null;
  staff_id: string | null;
}

interface Props {
  /** The visit to change; leave out to add one. */
  visit?: Visit<VisitFormRow>;
  /** Where the salon tapped in the calendar. */
  start?: { at?: Date; staffId?: string };
  /** The day open in the calendar (yyyy-MM-dd). */
  day?: string;
  onClose: () => void;
  onSaved: () => void;
}

const line = (serviceId: string, staffId: string, minutes: number): Line => ({ key: crypto.randomUUID(), serviceId, staffId, minutes: String(minutes) });
const toMinutes = (v: string) => Math.max(5, Math.min(480, parseInt(v) || 30));
const NO_PLACE = "none";

/** Add or change a visit: a client, one or more services one after the other, and who does each. */
export function VisitForm({ visit, start, day, onClose, onSaved }: Props) {
  const { user, businessId, profile, ownStaffId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const currency = profile?.currency ?? "USD";
  const picker = useClientPicker(bizId, visit && { name: visit.customer_name, email: visit.customer_email, phone: visit.customer_phone ?? "" });
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [employees, setEmployees] = useState<(Named & { is_active: boolean })[]>([]);
  const [places, setPlaces] = useState<Named[]>([]);
  const [categories, setCategories] = useState<Named[]>([]);
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState<Line[]>(() => visit?.parts.filter((p) => p.service_id).map((p) => line(p.service_id!, p.staff_id ?? "", p.duration_minutes)) ?? []);
  const [placeId, setPlaceId] = useState("");
  const from = visit ? bizDate(visit.starts_at) : start?.at;
  const [date, setDate] = useState(() => (from ? format(from, "yyyy-MM-dd") : day ?? format(bizDate(), "yyyy-MM-dd")));
  const [time, setTime] = useState(() => (from ? format(from, "HH:mm") : ""));
  const [notes, setNotes] = useState(visit?.notes ?? "");
  const [pending, setPending] = useState(visit?.status === "pending");
  const [moreOpen, setMoreOpen] = useState(!!visit?.notes);
  const [saving, setSaving] = useState(false);
  // undefined while checking; null when the visit does not fit as it is.
  const [plan, setPlan] = useState<PlannedService[] | null | undefined>(undefined);
  const [busy, setBusy] = useState<number[]>([]);
  const [free, setFree] = useState<VisitTime[]>([]);

  useEffect(() => {
    if (!bizId) return;
    void Promise.all([
      supabase.from("services").select("id, name, duration_minutes, price_cents, is_active, location_id, category_id, staff_members").eq("user_id", bizId).order("created_at"),
      supabase.from("employees").select("id, name, is_active").eq("user_id", bizId).order("name"),
      supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
      supabase.from("service_categories").select("id, name").eq("user_id", bizId).order("sort_order").order("created_at"),
    ]).then(([s, e, l, c]) => {
      const list = (s.data ?? []) as unknown as ServiceRow[];
      setServices(list);
      setEmployees(e.data ?? []);
      setPlaces(l.data ?? []);
      setCategories(c.data ?? []);
      setPlaceId(list.find((x) => x.id === visit?.service_id)?.location_id ?? l.data?.[0]?.id ?? NO_PLACE);
      setLoading(false);
    });
    // The form is mounted fresh for each visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bizId]);

  const service = (id: string) => services.find((s) => s.id === id);
  const teamOf = (s?: ServiceRow) => (s?.staff_members ?? []).map((m) => m.id);
  const canDo = (s: ServiceRow) => !ownStaffId || teamOf(s).length === 0 || teamOf(s).includes(ownStaffId);
  const choices = services.filter((s) => s.is_active && canDo(s) && !lines.some((l) => l.serviceId === s.id) && (places.length < 2 || !s.location_id || s.location_id === placeId));
  const groups = [...categories, { id: "", name: categories.length ? "Other" : "" }]
    .map((c) => ({ ...c, items: choices.filter((s) => (categories.some((x) => x.id === s.category_id) ? s.category_id === c.id : c.id === "")) }))
    .filter((g) => g.items.length > 0);
  const staffFor = (l: Line) => {
    const team = teamOf(service(l.serviceId));
    return employees.filter((e) => e.id === l.staffId || (e.is_active && (team.length === 0 || team.includes(e.id)) && (!ownStaffId || e.id === ownStaffId)));
  };

  const addService = (id: string) => {
    const s = service(id);
    if (!s) return;
    // Keep the person whose calendar was tapped, when they do this service.
    const wanted = ownStaffId ?? start?.staffId ?? "";
    setLines((all) => [...all, line(id, wanted && (teamOf(s).length === 0 || teamOf(s).includes(wanted)) ? wanted : "", s.duration_minutes)]);
  };
  const change = (key: string, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const at = date && time ? bizDate(`${date}T${time}`) : null;
  const startsAt = at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
  const itemsKey = JSON.stringify(lines.map((l) => ({ service_id: l.serviceId, staff_id: l.staffId || null, minutes: toMinutes(l.minutes) })));
  const total = lines.reduce((sum, l) => sum + toMinutes(l.minutes), 0);
  const price = lines.reduce((sum, l) => sum + (service(l.serviceId)?.price_cents ?? 0), 0);
  const starts = useMemo(() => {
    const items = JSON.parse(itemsKey) as { minutes: number }[];
    let t = startsAt ? Date.parse(startsAt) : 0;
    return items.map((i) => { const s = bizDate(t); t += i.minutes * 60_000; return s; });
  }, [itemsKey, startsAt]);

  // Who is free at this time. When it doesn't fit, each service is checked alone to point at the problem.
  useEffect(() => {
    if (!startsAt || itemsKey === "[]") { setPlan(undefined); setBusy([]); return; }
    let stale = false;
    setPlan(undefined);
    const items = JSON.parse(itemsKey) as { minutes: number }[];
    const check = (list: typeof items, when: string) => supabase.rpc("salon_check_visit", { p_items: list, p_starts_at: when, ...(visit?.visit_id ? { p_visit_id: visit.visit_id } : {}) });
    const timer = window.setTimeout(async () => {
      const { data, error } = await check(items, startsAt);
      if (stale || error) return;
      const found = data as unknown as PlannedService[] | null;
      const alone = found ? [] : await Promise.all(items.map((item, i) => check([item], starts[i].toISOString())));
      if (stale) return;
      setBusy(alone.flatMap((r, i) => (r.data || r.error ? [] : [i])));
      setPlan(found);
    }, 250);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [itemsKey, startsAt, starts, visit?.visit_id]);

  // Open times on the picked day, for a new visit.
  useEffect(() => {
    if (visit || itemsKey === "[]" || !date) return setFree([]);
    let stale = false;
    const timer = window.setTimeout(async () => {
      const { data } = await supabase.rpc("salon_visit_times", { p_business_id: bizId, p_items: JSON.parse(itemsKey), p_day: date });
      if (!stale) setFree((data ?? []) as unknown as VisitTime[]);
    }, 250);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [itemsKey, date, bizId, visit]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!picker.ready) return toast.error("Add the client's name");
    if (lines.length === 0) return toast.error("Add at least one service");
    if (!startsAt) return toast.error("Pick a date and time");
    setSaving(true);
    const fail = (message: string) => { setSaving(false); toast.error(message); };
    // A visit being changed keeps its client unless another one was picked.
    const owner = visit && !picker.client ? { id: null } : await picker.findClient();
    if ("error" in owner && owner.error) return fail(owner.error);
    const { data: leadId, error } = await supabase.rpc("salon_save_visit", {
      p_owner: bizId,
      p_visit_id: visit?.visit_id ?? null,
      p_starts_at: startsAt,
      p_items: lines.map((l, i) => ({ service_id: l.serviceId, staff_id: l.staffId || plan?.[i]?.staff_id || null, minutes: toMinutes(l.minutes) })),
      p_customer: { ...picker.contact, client_ref: owner.id, notes },
      p_status: visit && !["pending", "confirmed"].includes(visit.status) ? visit.status : pending ? "pending" : "confirmed",
    });
    if (error) return fail(visitError(error.message));
    const moved = !!visit && Date.parse(visit.starts_at) !== Date.parse(startsAt);
    const live = !visit || visit.status !== "cancelled";
    if (moved && live) {
      void sendBookingRescheduleConfirmation({ data: { bookingId: leadId } }).catch(() => {});
    } else if (live) {
      void sendTeamBookingEvent({ data: { bookingId: leadId, kind: visit ? "updated" : "created" } }).catch(() => {});
    }
    toast.success(!visit ? "Visit added" : moved && live && picker.contact.email ? "Visit updated. We're emailing the client the new time." : "Visit updated");
    onSaved();
  };

  const name = (id: string | null | undefined) => employees.find((e) => e.id === id)?.name;
  const now = () => { const d = bizDate(); setDate(format(d, "yyyy-MM-dd")); setTime(format(d, "HH:mm")); };
  const dayChips = [0, 1].map((n) => ({ label: n ? "Tomorrow" : "Today", value: format(addDays(bizDate(), n), "yyyy-MM-dd") }));

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent aria-describedby={undefined} className="glass-strong flex max-h-[92dvh] flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left sm:px-6"><DialogTitle>{visit ? "Change visit" : "Add visit"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-5 py-5 sm:px-6">
            <ClientPicker picker={picker} />

            {places.length > 1 && (
              <fieldset className="min-w-0 space-y-2">
                <legend className="text-sm font-medium">Where?</legend>
                <div className="flex flex-wrap gap-2">
                  {places.map((p) => <Chip key={p.id} selected={placeId === p.id} onClick={() => { if (p.id !== placeId) { setPlaceId(p.id); setLines((all) => all.filter((l) => !service(l.serviceId)?.location_id)); } }}><span className="truncate">{p.name}</span></Chip>)}
                </div>
              </fieldset>
            )}

            <fieldset className="min-w-0 space-y-2">
              <legend className="text-sm font-medium">Services</legend>
              {lines.length > 0 && (
                <ol className="divide-y divide-border rounded-2xl border border-border">
                  {lines.map((l, i) => {
                    const s = service(l.serviceId);
                    const staff = staffFor(l);
                    return (
                      <li key={l.key} className="space-y-2.5 p-3 pl-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 truncate text-sm font-medium">{s?.name ?? (loading ? "…" : "Deleted service")}</p>
                          <span className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
                            {startsAt && format(starts[i], "h:mm a")}
                            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 rounded-lg" aria-label={`Remove ${s?.name ?? "service"}`} onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}><X className="h-4 w-4" /></Button>
                          </span>
                        </div>
                        <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                          <Select value={l.staffId || "anyone"} onValueChange={(v) => { if (v) change(l.key, { staffId: v === "anyone" ? "" : v }); }}>
                            <SelectTrigger aria-label={`Who does ${s?.name ?? "it"}`} className="rounded-xl"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {!ownStaffId && <SelectItem value="anyone">{plan?.[i]?.staff_name ? `Anyone (${plan[i].staff_name})` : staff.length ? "Anyone free" : "No one set"}</SelectItem>}
                              {staff.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <span className="relative">
                            <Input type="number" inputMode="numeric" min={5} max={480} required aria-label={`Minutes for ${s?.name ?? "it"}`} value={l.minutes} onChange={(e) => change(l.key, { minutes: e.target.value })} className="rounded-xl pr-11" />
                            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">min</span>
                          </span>
                        </div>
                        {busy.includes(i) && <p className="text-xs text-orange-700 dark:text-orange-400">{name(l.staffId) ? `${name(l.staffId)} is busy or off then` : "No one is free then"}</p>}
                      </li>
                    );
                  })}
                </ol>
              )}
              {groups.length > 0 && lines.length < 12 ? (
                <Select value="" onValueChange={(v) => { if (v) addService(v); }}>
                  <SelectTrigger aria-label="Add a service" className="rounded-xl"><div className="flex items-center gap-2"><Plus className="h-4 w-4" /> {lines.length ? "Add another service" : "Add a service"}</div></SelectTrigger>
                  <SelectContent>
                    {groups.map((g) => (
                      <SelectGroup key={g.id}>
                        {g.name && <SelectLabel>{g.name}</SelectLabel>}
                        {g.items.map((s) => <SelectItem key={s.id} value={s.id}>{s.name} · {lengthLabel(s.duration_minutes)}{s.price_cents > 0 ? ` · ${formatMoney(s.price_cents, currency)}` : ""}</SelectItem>)}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              ) : !loading && lines.length === 0 && <p className="text-sm text-muted-foreground">No services here yet. Add them in Services first.</p>}
            </fieldset>

            <fieldset className="min-w-0 space-y-2">
              <legend className="text-sm font-medium">When</legend>
              <div className="flex flex-wrap gap-2">
                {!visit && <Chip selected={false} onClick={now}>Now</Chip>}
                {dayChips.map((d) => <Chip key={d.value} selected={date === d.value} onClick={() => setDate(d.value)}>{d.label}</Chip>)}
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <Input type="date" aria-label="Date" required value={date} onChange={(e) => setDate(e.target.value)} className="min-w-0 rounded-xl" />
                <Input type="time" aria-label="Time" required value={time} onChange={(e) => setTime(e.target.value)} className="min-w-0 rounded-xl" />
              </div>
              {free.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-muted-foreground">Free times</p>
                  <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6">
                    {free.map((f) => {
                      const value = format(bizDate(f.starts_at), "HH:mm");
                      return <span key={f.starts_at} className="shrink-0"><Chip selected={time === value} onClick={() => setTime(value)}>{format(bizDate(f.starts_at), "h:mm a")}</Chip></span>;
                    })}
                  </div>
                </div>
              )}
              {plan === null && <p role="status" className="rounded-xl bg-orange-500/10 px-3.5 py-2.5 text-sm text-orange-800 dark:text-orange-300">This doesn't fit everyone's hours or bookings. You can still save it.</p>}
            </fieldset>

            <div>
              <button type="button" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)} className="flex min-h-10 items-center gap-1.5 text-sm font-medium">
                More options <ChevronDown className={`h-4 w-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              </button>
              {moreOpen && (
                <div className="mt-3 space-y-6">
                  <div className="space-y-2">
                    <Label htmlFor="vf-notes">Notes</Label>
                    <Textarea id="vf-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" />
                  </div>
                  {(!visit || ["pending", "confirmed"].includes(visit.status)) && (
                    <fieldset className="min-w-0 space-y-2">
                      <legend className="text-sm font-medium">Status</legend>
                      <div className="flex gap-2">
                        <Chip selected={!pending} onClick={() => setPending(false)}>Confirmed</Chip>
                        <Chip selected={pending} onClick={() => setPending(true)}>Pending</Chip>
                      </div>
                    </fieldset>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
            <p className="min-w-0 text-sm" aria-live="polite">
              {lines.length > 0 && <><span className="font-semibold">{price > 0 ? formatMoney(price, currency) : `${lines.length} service${lines.length === 1 ? "" : "s"}`}</span><span className="block text-xs text-muted-foreground">{lengthLabel(total)}</span></>}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose} className="hidden rounded-xl sm:inline-flex">Cancel</Button>
              <Button type="submit" disabled={saving || loading} className="rounded-xl">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{visit ? "Save" : "Add visit"}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
