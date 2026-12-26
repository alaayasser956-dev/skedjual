import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { addDays, format, isSameDay, isToday, isTomorrow, isYesterday, startOfDay } from "date-fns";
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, MessageCircle, Pencil, Phone, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { BookingStatusBadge } from "@/components/BookingStatusBadge";
import { Chip } from "@/components/Chip";
import { VisitForm, type VisitFormRow } from "@/components/salon/VisitForm";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/auth-context";
import type { WorkingHours } from "@/lib/availability";
import { sendBookingCancellation } from "@/lib/booking-emails.functions";
import { whatsAppNumber } from "@/lib/phone";
import { formatMoney } from "@/lib/currency";
import { supabase } from "@/lib/data-client";
import { fetchEmployees, type Employee } from "@/lib/employees";
import { collapseVisits, layoutLanes, lengthLabel, type Visit } from "@/lib/salon";
import { useBookingStatus } from "@/lib/use-booking-status";
import { bizDate, fromPicker, toPicker } from "@/lib/business-clock";

export const Route = createFileRoute("/dashboard/calendar")({
  validateSearch: (s: Record<string, unknown>): { date?: string } => (typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? { date: s.date } : {}),
  component: CalendarPage,
});

interface Row extends VisitFormRow { staff_name: string | null; location_id: string | null }
interface ServiceRow { id: string; name: string; price_cents: number; location_id: string | null; working_hours: WorkingHours | null; staff_members: { id: string }[] | null; is_active: boolean }

const HOUR = 72;
/** Taps land on the quarter hour they are in. */
const STEP = 15;
const UNASSIGNED = "none";
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const BLOCKS: Record<string, string> = {
  confirmed: "border-primary bg-primary/10",
  pending: "border-orange-500 bg-orange-500/10",
  completed: "border-muted-foreground/40 bg-muted text-muted-foreground",
};

function CalendarPage() {
  const { user, businessId, profile, isSalon, ownStaffId, loading: authLoading } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const currency = profile?.currency ?? "USD";
  const params = Route.useSearch();
  const navigate = Route.useNavigate();
  const dayKey = params.date ?? format(bizDate(), "yyyy-MM-dd");
  const day = useMemo(() => startOfDay(bizDate(`${dayKey}T12:00`)), [dayKey]);
  const [rows, setRows] = useState<Row[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [team, setTeam] = useState<Employee[]>([]);
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [placeId, setPlaceId] = useState("");
  const [loadedDay, setLoadedDay] = useState("");
  const [setupLoaded, setSetupLoaded] = useState(false);
  const [picking, setPicking] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [form, setForm] = useState<{ visit?: Visit<Row>; start?: { at?: Date; staffId?: string } } | null>(null);
  const [cancelling, setCancelling] = useState<Visit<Row> | null>(null);
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => bizDate());
  const scroller = useRef<HTMLDivElement>(null);
  const saveStatus = useBookingStatus();
  const sendCancellation = useServerFn(sendBookingCancellation);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    if (!bizId || !isSalon) return;
    void Promise.all([
      fetchEmployees(bizId),
      supabase.from("services").select("id, name, price_cents, location_id, working_hours, staff_members, is_active").eq("user_id", bizId),
      supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
    ]).then(([e, s, l]) => {
      setTeam(e);
      setServices((s.data ?? []) as unknown as ServiceRow[]);
      setPlaces(l.data ?? []);
      setSetupLoaded(true);
    });
  }, [bizId, isSalon]);

  useEffect(() => {
    if (!bizId || !isSalon) return;
    let stale = false;
    void (async () => {
      const cols = "id, visit_id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, status, notes, service_id, staff_id, staff_name, location_id";
      // From the evening before, so a visit that runs past midnight still shows.
      const { data } = await supabase.from("bookings").select(cols).eq("user_id", bizId)
        .gte("starts_at", bizDate(day.getTime() - 8 * 3_600_000).toISOString()).lt("starts_at", addDays(day, 1).toISOString()).order("starts_at").order("id");
      if (stale) return;
      setRows((data ?? []) as unknown as Row[]);
      setLoadedDay(dayKey);
    })();
    return () => { stale = true; };
  }, [bizId, isSalon, day, dayKey, version]);

  // New online bookings show up without a refresh.
  useEffect(() => {
    const tick = window.setInterval(() => { setNow(bizDate()); if (document.visibilityState === "visible") reload(); }, 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") { setNow(bizDate()); reload(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(tick); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  const visits = useMemo(() => collapseVisits(rows), [rows]);
  const opened = openKey ? visits.find((v) => (v.visit_id ?? v.id) === openKey) : undefined;
  const service = (id: string | null) => services.find((s) => s.id === id);
  const placeOf = (r: Row) => r.location_id ?? service(r.service_id)?.location_id ?? null;
  const inPlace = (id: string | null) => !placeId || !id || id === placeId;
  const live = rows.filter((r) => r.status !== "cancelled" && inPlace(placeOf(r)) && Date.parse(r.starts_at) + r.duration_minutes * 60_000 > day.getTime());

  const dow = String(day.getDay());
  const menu = services.filter((s) => s.is_active && inPlace(s.location_id));
  /** When someone works this day: their own hours, or those of the services they do. Null on a day off. */
  const hoursOf = (e: Employee): [number, number] | null => {
    const days = e.has_own_schedule && e.working_hours
      ? [e.working_hours[dow]]
      : menu.filter((s) => s.staff_members?.some((m) => m.id === e.id)).map((s) => s.working_hours?.[dow]);
    const open = days.filter((d) => d?.enabled);
    return open.length ? [Math.min(...open.map((d) => toMin(d!.open))), Math.max(...open.map((d) => toMin(d!.close) || 1440))] : null;
  };
  const booked = new Set(live.map((r) => r.staff_id ?? UNASSIGNED));
  const columns = [
    ...team
      .filter((e) => booked.has(e.id) || (e.is_active && (!ownStaffId || e.id === ownStaffId) && (!placeId || menu.some((s) => s.staff_members?.some((m) => m.id === e.id)))))
      .map((e) => ({ id: e.id, name: e.name, image: e.image_url, hours: hoursOf(e) })),
    // People who left the team, and services nobody was set for.
    ...[...booked].filter((id) => !team.some((e) => e.id === id))
      .map((id) => ({ id, name: id === UNASSIGNED ? "No one set" : live.find((r) => r.staff_id === id)?.staff_name ?? "Former staff", image: null, hours: [0, 1440] as [number, number] })),
  ];
  const startMin = (r: Row) => (Date.parse(r.starts_at) - day.getTime()) / 60_000;
  const shift = columns.flatMap((c) => (c.hours && c.hours[1] - c.hours[0] < 1440 ? [c.hours] : []));
  const from = Math.max(0, Math.floor(Math.min(...(shift.length ? shift.map((h) => h[0]) : [540]), ...live.map(startMin)) / 60));
  const to = Math.min(24, Math.ceil(Math.max(...(shift.length ? shift.map((h) => h[1]) : [1080]), ...live.map((r) => startMin(r) + r.duration_minutes)) / 60));
  const top = (min: number) => ((min - from * 60) / 60) * HOUR;
  const height = (to - from) * HOUR;
  const today = isSameDay(day, now);
  const nowMin = (now.getTime() - day.getTime()) / 60_000;
  const ready = setupLoaded && loadedDay === dayKey;

  // Open the day at the current time instead of the first hour.
  useEffect(() => {
    if (ready && today && scroller.current) scroller.current.scrollTop = Math.max(0, top(nowMin) - 140);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, dayKey]);

  if (!authLoading && !isSalon) return <Navigate to="/dashboard" replace />;

  const goTo = (d: Date) => { setPicking(false); void navigate({ search: isSameDay(d, bizDate()) ? {} : { date: format(d, "yyyy-MM-dd") }, replace: true }); };
  const tapSlot = (e: MouseEvent<HTMLElement>, staffId: string) => {
    // A keyboard press has no position; the form then starts without a time.
    const min = e.detail === 0 ? null : from * 60 + Math.floor((((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR) * 60) / STEP) * STEP;
    const at = bizDate(day);
    if (min !== null) at.setHours(0, min, 0, 0);
    setForm({ start: { staffId: staffId === UNASSIGNED ? undefined : staffId, ...(min !== null ? { at } : {}) } });
  };
  const setStatus = async (v: Visit<Row>, status: "confirmed" | "completed") => {
    if (await saveStatus(v.id, status, v.visit_id)) { setOpenKey(null); reload(); }
  };
  const cancel = async (v: Visit<Row>) => {
    if (!(await saveStatus(v.id, "cancelled", v.visit_id))) return;
    void sendCancellation({ data: { bookingId: v.id } }).catch(() => { /* the visit is cancelled either way */ });
    setOpenKey(null);
    reload();
  };

  const dayVisits = collapseVisits(live);
  const title = isToday(day) ? "Today" : isTomorrow(day) ? "Tomorrow" : isYesterday(day) ? "Yesterday" : format(day, "EEEE");
  const total = opened?.parts.reduce((sum, p) => sum + (service(p.service_id)?.price_cents ?? 0), 0) ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl xl:text-4xl">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{format(day, "d MMMM yyyy")}{ready && ` · ${dayVisits.length} visit${dayVisits.length === 1 ? "" : "s"}`}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-border bg-card">
            <Button variant="ghost" size="icon" className="rounded-xl" aria-label="Previous day" onClick={() => goTo(addDays(day, -1))}><ChevronLeft className="h-4 w-4" /></Button>
            <Popover open={picking} onOpenChange={setPicking}>
              <PopoverTrigger asChild><Button variant="ghost" size="icon" className="rounded-xl" aria-label="Pick a day"><CalendarDays className="h-4 w-4" /></Button></PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end"><Calendar mode="single" today={toPicker(now)} selected={toPicker(day)} defaultMonth={toPicker(day)} onSelect={(d) => { if (d) goTo(fromPicker(d)); }} className="p-3" /></PopoverContent>
            </Popover>
            <Button variant="ghost" size="icon" className="rounded-xl" aria-label="Next day" onClick={() => goTo(addDays(day, 1))}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          {!today && <Button variant="outline" className="rounded-xl" onClick={() => goTo(bizDate())}>Today</Button>}
          <Button className="hidden rounded-xl md:inline-flex" onClick={() => setForm({})}><Plus className="mr-1 h-4 w-4" /> Add visit</Button>
        </div>
      </div>

      {places.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <Chip selected={!placeId} onClick={() => setPlaceId("")}>All locations</Chip>
          {places.map((p) => <Chip key={p.id} selected={placeId === p.id} onClick={() => setPlaceId(p.id)}><span className="truncate">{p.name}</span></Chip>)}
        </div>
      )}

      {!ready ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading...</div>
      ) : columns.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <p className="font-medium">{places.length > 1 && placeId ? "No one works here yet" : "Add your team first"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Each person gets their own column here, once they are set on a service.</p>
          <Button asChild className="mt-4 rounded-xl"><Link to="/dashboard/settings">Add people in Settings</Link></Button>
        </div>
      ) : (
        <div ref={scroller} className="relative max-h-[calc(100dvh-13rem)] min-h-80 overflow-auto overscroll-contain rounded-2xl border border-border bg-card">
          <div className="grid min-w-full" style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(9.5rem, 1fr))`, width: "max-content" }}>
            <div className="sticky left-0 top-0 z-30 border-b border-border bg-card" />
            {columns.map((c) => (
              <div key={c.id} className="sticky top-0 z-20 flex h-16 min-w-0 items-center gap-2.5 border-b border-l border-border bg-card px-3">
                {c.image ? <img src={c.image} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">{c.id === UNASSIGNED ? "?" : initials(c.name)}</span>}
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  {!c.hours && <p className="text-xs text-muted-foreground">Day off</p>}
                </div>
              </div>
            ))}

            <div className="sticky left-0 z-10 bg-card" style={{ height }}>
              {Array.from({ length: to - from }, (_, i) => (
                <span key={i} className={`absolute right-2 text-xs tabular-nums text-muted-foreground ${i ? "-translate-y-1/2" : "pt-1"}`} style={{ top: i * HOUR }}>{format(bizDate(2000, 0, 1, from + i), "h a")}</span>
              ))}
            </div>
            {columns.map((c) => (
              <div key={c.id} className="relative border-l border-border" style={{ height }}>
                {/* Time off is shaded, but can still be booked by the salon. */}
                {(c.hours ? [[from * 60, c.hours[0]], [c.hours[1], to * 60]] : [[from * 60, to * 60]]).map(([a, b], i) => b > a && (
                  <div key={i} aria-hidden className="absolute inset-x-0 bg-muted/60" style={{ top: Math.max(0, top(a)), height: top(b) - Math.max(0, top(a)) }} />
                ))}
                {Array.from({ length: to - from }, (_, i) => i > 0 && <div key={i} aria-hidden className="absolute inset-x-0 border-t border-border/70" style={{ top: i * HOUR }} />)}
                <button type="button" aria-label={`Add a visit with ${c.name}`} onClick={(e) => tapSlot(e, c.id)} className="absolute inset-0 w-full cursor-cell focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" />
                {layoutLanes(live.filter((r) => (r.staff_id ?? UNASSIGNED) === c.id)).map(({ item: r, lane, lanes }) => {
                  const begins = Math.max(startMin(r), from * 60);
                  const tall = Math.max(24, top(Math.min(startMin(r) + r.duration_minutes, to * 60)) - top(begins) - 2);
                  const what = service(r.service_id)?.name ?? "No service";
                  const at = format(bizDate(r.starts_at), "h:mm a");
                  return (
                    <button key={r.id} type="button" onClick={() => setOpenKey(r.visit_id ?? r.id)} aria-label={`${r.customer_name}, ${what}, ${at}`}
                      className={`absolute flex flex-col items-stretch justify-start overflow-hidden rounded-lg border-l-[3px] px-2 text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tall < 40 ? "py-0.5" : "py-1.5"} ${BLOCKS[r.status] ?? BLOCKS.pending}`}
                      style={{ top: top(begins) + 1, height: tall, left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)` }}>
                      <span className="block truncate text-xs font-semibold leading-4">{r.customer_name}{tall < 40 && <span className="font-normal"> · {what}</span>}</span>
                      {tall >= 40 && <span className="block truncate text-xs leading-4">{what}</span>}
                      {tall >= 58 && <span className="block truncate text-xs leading-4 text-muted-foreground">{at}</span>}
                    </button>
                  );
                })}
                {today && nowMin >= from * 60 && nowMin <= to * 60 && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[5] border-t-2 border-red-500" style={{ top: top(nowMin) }} />}
              </div>
            ))}
          </div>
        </div>
      )}

      <Dialog open={!!opened && !form && !cancelling} onOpenChange={(v) => { if (!v) setOpenKey(null); }}>
        {opened && (
          <DialogContent className="glass-strong max-w-md">
            <DialogHeader className="text-left">
              <DialogTitle className="flex items-center gap-2.5 pr-6"><span className="min-w-0 truncate">{opened.customer_name}</span><BookingStatusBadge status={opened.status} /></DialogTitle>
              <DialogDescription>{format(bizDate(opened.starts_at), "EEEE, d MMMM 'at' h:mm a")}</DialogDescription>
            </DialogHeader>
            <ol className="divide-y divide-border rounded-2xl border border-border px-4">
              {opened.parts.map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0"><p className="font-medium">{service(p.service_id)?.name ?? "No service"}</p><p className="text-muted-foreground">{p.staff_name ?? "No one set"}</p></div>
                  <p className="shrink-0 text-right text-muted-foreground">{format(bizDate(p.starts_at), "h:mm a")}<span className="block text-xs">{lengthLabel(p.duration_minutes)}</span></p>
                </li>
              ))}
              <li className="flex justify-between gap-3 py-3 text-sm font-semibold"><span>{lengthLabel(opened.duration_minutes)}</span>{total > 0 && <span>{formatMoney(total, currency)}</span>}</li>
            </ol>
            {opened.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{opened.notes}</p>}
            {opened.customer_phone && (
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm" className="rounded-lg"><a href={`tel:${opened.customer_phone.replace(/[^\d+]/g, "")}`}><Phone className="mr-1.5 h-4 w-4" /> Call</a></Button>
                <Button asChild variant="outline" size="sm" className="rounded-lg"><a href={`https://wa.me/${whatsAppNumber(opened.customer_phone)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp</a></Button>
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {opened.status === "pending" && <Button className="rounded-xl" onClick={() => void setStatus(opened, "confirmed")}><CheckCircle2 className="mr-1.5 h-4 w-4" /> Confirm</Button>}
              {opened.status === "confirmed" && <Button className="rounded-xl" onClick={() => void setStatus(opened, "completed")}><CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark done</Button>}
              {opened.visit_id
                ? <Button variant="outline" className="rounded-xl" onClick={() => setForm({ visit: opened })}><Pencil className="mr-1.5 h-4 w-4" /> Change</Button>
                : <Button asChild variant="outline" className="rounded-xl"><Link to="/dashboard/bookings" search={{ booking: opened.id }}>Open booking</Link></Button>}
              {["pending", "confirmed"].includes(opened.status) && <Button variant="ghost" className="rounded-xl text-destructive hover:text-destructive" onClick={() => setCancelling(opened)}>Cancel visit</Button>}
            </div>
          </DialogContent>
        )}
      </Dialog>

      <AlertDialog open={!!cancelling} onOpenChange={(v) => { if (!v) setCancelling(null); }}>
        <AlertDialogContent className="glass-strong rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {cancelling?.customer_name}'s visit?</AlertDialogTitle>
            <AlertDialogDescription>{cancelling && cancelling.parts.length > 1 ? `All ${cancelling.parts.length} services will be cancelled.` : "The time opens up again."}{cancelling?.customer_email ? ` We'll email ${cancelling.customer_email} to say it's cancelled.` : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Keep visit</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { if (cancelling) void cancel(cancelling); }}>Cancel visit</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {form && <VisitForm visit={form.visit} start={form.start} day={form.visit ? undefined : dayKey} onClose={() => setForm(null)} onSaved={() => { setForm(null); setOpenKey(null); reload(); }} />}
    </div>
  );
}
