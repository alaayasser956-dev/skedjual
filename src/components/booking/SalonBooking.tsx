import { useEffect, useMemo, useState, type FormEvent } from "react";
import { addDays, format, startOfDay } from "date-fns";
import { TZDate } from "@date-fns/tz";
import { Check, CheckCircle2, ChevronDown, Clock, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { publicSupabase as supabase } from "@/lib/data-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { BookingProgress, BookingStage, type BookingStep } from "@/components/booking/BookingStage";
import { PhoneInput } from "@/components/booking/PhoneInput";
import { fullPhone } from "@/lib/phone";
import { nowIn, timeZoneLabel } from "@/lib/availability";
import type { BookingTemplate } from "@/lib/booking-templates";
import { formatMoney } from "@/lib/currency";
import { lengthLabel, visitError, type PlannedService, type VisitTime } from "@/lib/salon";

interface SalonService {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_cents: number;
  location_id?: string | null;
  category_id?: string | null;
  staff_members?: { id: string; name: string }[] | null;
}
interface Place { id: string; name: string; address?: string | null; maps_url?: string | null }

interface Props {
  business: { id: string; business_name: string | null; currency: string; show_booking_codes: boolean; location_address: string | null; google_maps_url: string | null };
  services: SalonService[];
  locations: Place[];
  categories: { id: string; name: string; location_sort?: Record<string, number> | null }[];
  timeZone: string;
  template: BookingTemplate;
}

const MAX_SERVICES = 8;
const DAYS = 14;

/** Public booking for a salon: several services in one visit, a person for each (or anyone free), then one time. */
export function SalonBooking({ business, services, locations, categories, timeZone, template }: Props) {
  const [step, setStep] = useState<BookingStep>(locations.length > 1 ? "location" : "service");
  const [place, setPlace] = useState<Place | null>(locations.length === 1 ? locations[0] : null);
  const [picked, setPicked] = useState<string[]>([]);
  const [staff, setStaff] = useState<Record<string, string>>({});
  // null until the first open day is known.
  const [day, setDay] = useState<string | null>(null);
  const [times, setTimes] = useState<VisitTime[] | null>(null);
  const [version, setVersion] = useState(0);
  const [time, setTime] = useState<VisitTime | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [countryCode, setCountryCode] = useState("+20");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ code: string | null; qr: string; ticket: string; plan: PlannedService[] } | null>(null);

  const menu = useMemo(() => {
    const here = services.filter((s) => !s.location_id || s.location_id === place?.id);
    const order = (id: string, index: number) => (place && categories.find((c) => c.id === id)?.location_sort?.[place.id]) ?? 100000 + index;
    const groups = categories
      .map((c, i) => ({ id: c.id, name: c.name, sort: order(c.id, i), items: here.filter((s) => s.category_id === c.id) }))
      .filter((g) => g.items.length > 0)
      .sort((a, b) => a.sort - b.sort);
    const rest = here.filter((s) => !groups.some((g) => g.id === s.category_id));
    return rest.length ? [...groups, { id: "other", name: groups.length ? "Other services" : "", sort: Infinity, items: rest }] : groups;
  }, [services, categories, locations.length, place]);

  const chosen = picked.flatMap((id) => services.find((s) => s.id === id) ?? []);
  const minutes = chosen.reduce((sum, s) => sum + s.duration_minutes, 0);
  const price = chosen.reduce((sum, s) => sum + s.price_cents, 0);
  const totals = [lengthLabel(minutes), price > 0 && formatMoney(price, business.currency)].filter(Boolean).join(" · ");
  const items = chosen.map((s) => ({ service_id: s.id, staff_id: staff[s.id] || null }));
  const itemsKey = JSON.stringify(items);

  const clock = (iso: string, pattern = "h:mm a") => format(new TZDate(iso, timeZone), pattern);
  const visitorZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zoneNote = visitorZone !== timeZone && (
    <p className="mt-3 text-center text-xs text-muted-foreground">Times are shown in the salon's local time ({timeZoneLabel(timeZone)}).</p>
  );

  // The database works out when the whole visit fits, so the page and the final check always agree.
  useEffect(() => {
    if (step !== "slot") return;
    let stale = false;
    setTimes(null);
    const today = format(nowIn(timeZone), "yyyy-MM-dd");
    void supabase
      .rpc("salon_visit_times", { p_business_id: business.id, p_items: JSON.parse(itemsKey), p_day: day ?? today, p_search: day ? 0 : DAYS - 1 })
      .then(({ data, error }) => {
        if (stale) return;
        if (error) toast.error(visitError(error.message));
        const list = (data ?? []) as unknown as VisitTime[];
        setTimes(list);
        if (!day) setDay(list[0] ? format(new TZDate(list[0].starts_at, timeZone), "yyyy-MM-dd") : today);
      });
    return () => { stale = true; };
    // Settling on the first open day must not fetch it a second time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, itemsKey, version]);
  const pickDay = (value: string) => { setDay(value); setVersion((v) => v + 1); };

  const toggle = (id: string) => {
    if (!picked.includes(id) && picked.length >= MAX_SERVICES) return void toast.error(`You can pick up to ${MAX_SERVICES} services in one visit.`);
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    setDay(null);
  };
  const pickStaff = (serviceId: string, staffId: string) => { setStaff((s) => ({ ...s, [serviceId]: staffId })); setDay(null); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!time || saving) return;
    const number = fullPhone(countryCode, phone);
    if (!number) return void toast.error("Please enter a valid phone number.");
    setSaving(true);
    // Whoever was shown for each service is asked for by name, so the client gets the people they saw.
    const { data, error } = await supabase.rpc("salon_book_visit", {
      p_business_id: business.id,
      p_items: time.plan.map((p) => ({ service_id: p.service_id, staff_id: p.staff_id })),
      p_starts_at: time.starts_at, p_name: name, p_email: email, p_phone: number, p_notes: notes,
    });
    setSaving(false);
    const row = data?.[0];
    if (error || !row) {
      toast.error(visitError(error?.message));
      if (error?.message.includes("SLOT_FULL")) { setVersion((v) => v + 1); setStep("slot"); }
      return;
    }
    setDone({
      code: row.booking_code,
      qr: encodeBookingQR(row.booking_id, row.confirmation_token),
      ticket: `${window.location.origin}/ticket?b=${row.booking_id}&t=${row.confirmation_token}`,
      plan: row.plan as unknown as PlannedService[],
    });
    setStep("done");
    void import("@/lib/booking-emails.functions").then(({ sendBookingConfirmation }) =>
      sendBookingConfirmation({ data: { bookingId: row.booking_id, confirmationToken: row.confirmation_token } }).catch(() => {}));
  };

  const restart = () => {
    setPicked([]); setStaff({}); setDay(null); setTime(null); setNotes(""); setDone(null);
    setStep(locations.length > 1 ? "location" : "service");
  };

  const planList = (plan: PlannedService[]) => (
    <ol className="space-y-2 text-sm">
      {plan.map((p) => (
        <li key={p.service_id} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-2">
          <span className="text-muted-foreground">{clock(p.starts_at)}</span>
          <span><span className="font-medium">{p.name}</span>{p.staff_name && <span className="text-muted-foreground"> with {p.staff_name}</span>}</span>
        </li>
      ))}
    </ol>
  );
  const back = (label: string, to: BookingStep) => (
    <button type="button" onClick={() => setStep(to)} className="min-h-9 text-sm text-muted-foreground hover:text-foreground">← {label}</button>
  );

  const mapsUrl = place?.maps_url || business.google_maps_url
    || (place?.address || business.location_address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place?.address || business.location_address || "")}` : null);

  let screen;
  if (step === "done" && done && time) {
    screen = (
      <div className="glass-strong rounded-2xl p-6 text-center sm:p-8">
        <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-success" />
        <h2 className="text-2xl font-semibold">Booking received!</h2>
        <p className="mt-2 text-muted-foreground">
          We sent a confirmation to <span className="text-foreground">{email}</span>. {business.business_name || "The salon"} will confirm your visit shortly.
        </p>
        <div className="glass mt-6 space-y-3 rounded-xl p-4 text-left">
          <p className="font-medium">{clock(time.starts_at, "EEEE, MMM d")}</p>
          {planList(done.plan)}
          <p className="border-t border-border pt-3 text-sm text-muted-foreground">{totals}{place ? ` · ${place.name}` : ""}</p>
          {business.show_booking_codes && done.code && <p className="text-sm"><span className="text-muted-foreground">Reference:</span> <span className="font-mono font-medium">{done.code}</span></p>}
        </div>
        <div className="glass mt-4 flex flex-col items-center rounded-xl p-4">
          <div className="rounded-xl bg-white p-3"><BookingQRCode value={done.qr} size={180} /></div>
          <p className="mt-3 text-xs text-muted-foreground">Show this QR code on arrival. It covers the whole visit.</p>
        </div>
        <div className="mt-6 space-y-3">
          <Button asChild variant="outline" className="h-11 w-full rounded-xl"><a href={done.ticket}>View or cancel visit</a></Button>
          {mapsUrl && <Button asChild variant="outline" className="h-11 w-full rounded-xl"><a href={mapsUrl} target="_blank" rel="noopener noreferrer"><MapPin className="mr-2 h-4 w-4" /> Open in Google Maps</a></Button>}
          <Button onClick={restart} className="h-11 w-full rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">Book another visit</Button>
        </div>
      </div>
    );
  } else if (services.length === 0) {
    screen = <div className="glass-strong rounded-2xl p-8 text-center"><p className="font-medium">No services available yet</p><p className="mt-1 text-sm text-muted-foreground">Please check back later.</p></div>;
  } else if (step === "location") {
    screen = (
      <div className="space-y-3">
        <p className="text-center text-sm text-muted-foreground">Choose a location to continue.</p>
        {locations.map((l) => (
          <button key={l.id} type="button" onClick={() => { if (l.id !== place?.id) { setPicked([]); setStaff({}); setDay(null); } setPlace(l); setStep("service"); }}
            className="glass-strong w-full rounded-2xl p-5 text-left transition-all hover:ring-glow">
            <h3 className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4" /> {l.name}</h3>
            {l.address && <p className="mt-1 text-sm text-muted-foreground">{l.address}</p>}
          </button>
        ))}
      </div>
    );
  } else if (step === "service") {
    screen = (
      <div>
        {locations.length > 1 && <div className="mb-2 flex items-center justify-between">{back("Locations", "location")}<p className="text-sm font-medium">{place?.name}</p></div>}
        <div className="space-y-7">
          {menu.map((g) => (
            <section key={g.id} aria-label={g.name || "Services"}>
              {g.name && <h2 className="mb-2.5 px-1 text-sm font-semibold">{g.name}</h2>}
              <div className="space-y-2.5">
                {g.items.map((s) => {
                  const on = picked.includes(s.id);
                  return (
                    <button key={s.id} type="button" aria-pressed={on} onClick={() => toggle(s.id)}
                      className={`glass-strong flex w-full items-center gap-4 rounded-2xl p-4 text-left transition-all sm:p-5 ${on ? "ring-2 ring-foreground" : "hover:ring-glow"}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{s.name}</span>
                        {s.description && <span className="mt-1 block text-sm text-muted-foreground">{s.description}</span>}
                        <span className="mt-1.5 flex items-center gap-3 text-sm text-muted-foreground">
                          <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {lengthLabel(s.duration_minutes)}</span>
                          {s.price_cents > 0 && <span className="font-medium text-foreground">{formatMoney(s.price_cents, business.currency)}</span>}
                        </span>
                      </span>
                      <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${on ? "border-foreground bg-foreground text-background" : "border-muted-foreground/40"}`}>
                        {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        {picked.length > 0 && (
          <div className="sticky bottom-4 z-20 mt-6 flex items-center justify-between gap-3 rounded-2xl border border-border bg-background/95 p-3 pl-5 shadow-lg backdrop-blur-xl">
            <div className="min-w-0" aria-live="polite">
              <p className="text-sm font-semibold">{picked.length} service{picked.length === 1 ? "" : "s"}</p>
              <p className="truncate text-xs text-muted-foreground">{totals}</p>
            </div>
            <Button onClick={() => setStep("slot")} className="h-11 shrink-0 rounded-xl px-6">Choose a time</Button>
          </div>
        )}
      </div>
    );
  } else if (step === "slot") {
    const today = startOfDay(nowIn(timeZone));
    screen = (
      <div className="glass-strong rounded-2xl p-5 sm:p-6">
        <div className="mb-3 flex items-center justify-between gap-3">{back("Services", "service")}<p className="text-sm font-medium">{totals}</p></div>
        <ul className="mb-5 divide-y divide-border rounded-xl border border-border">
          {chosen.map((s) => {
            const team = s.staff_members ?? [];
            return (
              <li key={s.id} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
                <span className="min-w-0 truncate text-sm font-medium">{s.name}</span>
                {team.length > 1 ? (
                  <span className="relative shrink-0">
                    <select aria-label={`Who does ${s.name}`} value={staff[s.id] ?? ""} onChange={(e) => pickStaff(s.id, e.target.value)}
                      className="h-10 max-w-[11rem] appearance-none rounded-lg border border-border bg-background pl-3 pr-8 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <option value="">Anyone free</option>
                      {team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-3 h-4 w-4 text-muted-foreground" />
                  </span>
                ) : team[0] && <span className="shrink-0 text-sm text-muted-foreground">{team[0].name}</span>}
              </li>
            );
          })}
        </ul>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-3">
          {Array.from({ length: DAYS }, (_, i) => {
            const d = addDays(today, i);
            const value = format(d, "yyyy-MM-dd");
            const on = day === value;
            return (
              <button key={value} type="button" aria-pressed={on} aria-label={format(d, "EEEE, MMMM d")} onClick={() => pickDay(value)}
                ref={on ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" }) : undefined}
                className={`w-16 shrink-0 rounded-xl border border-transparent py-2 text-center transition-colors ${on ? "bg-gradient-primary text-primary-foreground shadow-glow" : "bg-secondary/40 text-foreground/80 hover:bg-secondary/70"}`}>
                <span className="block text-xs opacity-80">{format(d, "EEE")}</span>
                <span className="block font-semibold">{format(d, "d")}</span>
              </button>
            );
          })}
        </div>
        {times === null ? (
          <div className="flex justify-center py-10"><Loader2 aria-label="Finding times" className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : times.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No time fits {chosen.length > 1 ? "all your services" : "this service"} on this day. Try another day{chosen.some((s) => staff[s.id]) ? " or anyone free" : ""}.</p>
        ) : (
          <>
            <p className="mb-3 mt-2 text-sm text-muted-foreground">{clock(times[0].starts_at, "EEEE, MMMM d")}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {times.map((t) => (
                <button key={t.starts_at} type="button" onClick={() => { setTime(t); setStep("details"); }}
                  className="min-h-11 rounded-lg border border-transparent bg-secondary/40 text-sm text-foreground/80 transition-colors hover:border-border hover:bg-secondary/80 hover:text-foreground">
                  {clock(t.starts_at)}
                </button>
              ))}
            </div>
            {zoneNote}
          </>
        )}
      </div>
    );
  } else if (step === "details" && time) {
    screen = (
      <form onSubmit={submit} className="glass-strong space-y-4 rounded-2xl p-5 md:p-6">
        {back("Times", "slot")}
        <div className="space-y-3 rounded-xl border border-border p-4">
          <p className="font-medium">{clock(time.starts_at, "EEEE, MMM d")} · {clock(time.starts_at)} to {clock(time.ends_at)}</p>
          {planList(time.plan)}
          {price > 0 && <p className="flex justify-between border-t border-border pt-3 text-sm font-medium"><span>Total</span><span>{formatMoney(price, business.currency)}</span></p>}
        </div>
        <div className="space-y-2"><Label htmlFor="sb-name">Your name</Label><Input id="sb-name" required maxLength={200} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" /></div>
        <div className="space-y-2"><Label htmlFor="sb-email">Email</Label><Input id="sb-email" type="email" required maxLength={320} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" /></div>
        <div className="space-y-2"><Label htmlFor="sb-phone">Phone</Label><PhoneInput id="sb-phone" code={countryCode} onCode={setCountryCode} phone={phone} onPhone={setPhone} /></div>
        <div className="space-y-2"><Label htmlFor="sb-notes">Notes (optional)</Label><Textarea id="sb-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" /></div>
        <Button type="submit" disabled={saving} className="h-11 w-full rounded-xl bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm booking"}
        </Button>
      </form>
    );
  }

  return (
    <>
      <BookingProgress step={step} hasLocations={locations.length > 1} hasCategories={false} hasStaff={false} hasSchedule />
      <BookingStage template={template} step={step}>{screen}</BookingStage>
    </>
  );
}
