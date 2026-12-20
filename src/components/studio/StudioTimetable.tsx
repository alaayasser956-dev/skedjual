import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { CheckCircle2, Clock, Loader2, MapPin, User } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { publicSupabase as supabase } from "@/lib/data-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { studioErrorMessage } from "@/lib/studio";
import { requestStudioCustomerLink } from "@/lib/studio.functions";
import { sendBookingConfirmation } from "@/lib/booking-emails.functions";

export interface TimetableClass {
  id: string;
  name: string;
  description: string | null;
  class_type: string | null;
  kind: string;
  instructor_id: string | null;
  instructor_name: string | null;
  instructor_image: string | null;
  room_name: string | null;
  location_id: string | null;
  location_name: string | null;
  starts_at: string;
  duration_minutes: number;
  capacity: number;
  spots_left: number;
  price_cents: number;
}

const ALL = "all";

/** Public class timetable for Studios businesses: browse, filter, book, and ask for a "My classes" link. */
export function StudioTimetable({ businessId, showCodes, requirePackage, cancelCutoffHours }: {
  businessId: string; showCodes: boolean; requirePackage: boolean; cancelCutoffHours: number;
}) {
  const requestLink = useServerFn(requestStudioCustomerLink);
  const confirmEmail = useServerFn(sendBookingConfirmation);
  const [classes, setClasses] = useState<TimetableClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [weekStart, setWeekStart] = useState(() => startOfDay(new Date()));
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [instructorFilter, setInstructorFilter] = useState(ALL);
  const [picked, setPicked] = useState<TimetableClass | null>(null);
  const [mode, setMode] = useState<"list" | "mine">("list");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ cls: TimetableClass; code: string | null; qr: string; ticket: string } | null>(null);
  const [linkEmail, setLinkEmail] = useState("");
  const [linkSent, setLinkSent] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("get_studio_timetable", {
      p_business_id: businessId, p_from: weekStart.toISOString(), p_to: addDays(weekStart, 7).toISOString(),
    });
    if (error) toast.error("We couldn't load the timetable. Please refresh and try again.");
    setClasses((data ?? []) as unknown as TimetableClass[]);
    setLoading(false);
  }, [businessId, weekStart]);
  useEffect(() => { void load(); }, [load]);

  const types = useMemo(() => [...new Set(classes.map((c) => c.class_type).filter((t): t is string => !!t))].sort(), [classes]);
  const instructors = useMemo(() => {
    const m = new Map<string, string>();
    classes.forEach((c) => { if (c.instructor_id && c.instructor_name) m.set(c.instructor_id, c.instructor_name); });
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [classes]);
  const visible = classes.filter((c) => (typeFilter === ALL || c.class_type === typeFilter) && (instructorFilter === ALL || c.instructor_id === instructorFilter));
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const isThisWeek = isSameDay(weekStart, startOfDay(new Date()));

  const book = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked) return;
    setSubmitting(true);
    const { data, error } = await supabase.rpc("studio_book_class", {
      p_session_id: picked.id, p_name: name.trim(), p_email: email.trim(), p_phone: phone.trim(), p_notes: notes.trim(),
    });
    setSubmitting(false);
    const row = (data as unknown as Array<{ booking_id: string; confirmation_token: string; booking_code: string | null }> | null)?.[0];
    if (error || !row) {
      toast.error(studioErrorMessage(error));
      if (error?.message.includes("class_full")) { setPicked(null); void load(); }
      return;
    }
    setDone({
      cls: picked, code: row.booking_code, qr: encodeBookingQR(row.booking_id, row.confirmation_token),
      ticket: `${window.location.origin}/ticket?b=${row.booking_id}&t=${row.confirmation_token}`,
    });
    setPicked(null);
    void confirmEmail({ data: { bookingId: row.booking_id, confirmationToken: row.confirmation_token } }).catch(() => {});
  };

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try { await requestLink({ data: { businessId, email: linkEmail.trim() } }); setLinkSent(true); }
    catch { toast.error("We couldn't send the link. Please try again."); }
    setSubmitting(false);
  };

  if (done) {
    return (
      <div className="glass-strong rounded-2xl p-8 text-center">
        <CheckCircle2 className="h-10 w-10 text-success mx-auto mb-3" />
        <h2 className="text-xl font-semibold">You're booked!</h2>
        <p className="text-sm text-muted-foreground mt-1">{done.cls.name} · {format(new Date(done.cls.starts_at), "EEE, MMM d · h:mm a")}</p>
        {showCodes && done.code && <p className="mt-3 text-sm">Booking code <span className="font-mono font-semibold">{done.code}</span></p>}
        <div className="mt-5 flex justify-center"><BookingQRCode value={done.qr} /></div>
        <p className="text-xs text-muted-foreground mt-4">
          We've emailed your confirmation. {cancelCutoffHours > 0 ? `You can cancel or move this class up to ${cancelCutoffHours} hour${cancelCutoffHours === 1 ? "" : "s"} before it starts.` : "You can cancel or move this class until it starts."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button asChild variant="outline" className="rounded-xl"><a href={done.ticket}>View or cancel booking</a></Button>
          <Button className="rounded-xl" onClick={() => { setDone(null); void load(); }}>Book another class</Button>
        </div>
      </div>
    );
  }

  if (picked) {
    return (
      <form onSubmit={book} className="glass-strong rounded-2xl p-5 md:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => setPicked(null)} className="text-sm text-muted-foreground hover:text-foreground">← Timetable</button>
          <p className="text-sm text-right">{picked.name} · {format(new Date(picked.starts_at), "EEE, MMM d · h:mm a")}</p>
        </div>
        {requirePackage && <p className="text-xs rounded-lg bg-secondary/70 px-3 py-2">This studio needs an active package to book. Use the email your package is under.</p>}
        <div className="space-y-2"><Label htmlFor="st-n">Your name</Label><Input id="st-n" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" /></div>
        <div className="space-y-2"><Label htmlFor="st-e">Email</Label><Input id="st-e" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" /></div>
        <div className="space-y-2"><Label htmlFor="st-p">Phone (with country code)</Label><Input id="st-p" type="tel" required maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+20 100 000 0000" className="rounded-xl" /></div>
        <div className="space-y-2"><Label htmlFor="st-notes">Notes (optional)</Label><Textarea id="st-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" /></div>
        <Button type="submit" disabled={submitting} className="w-full rounded-xl bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90 h-11">
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Book this class"}
        </Button>
      </form>
    );
  }

  if (mode === "mine") {
    return (
      <div className="glass-strong rounded-2xl p-5 md:p-6 space-y-4">
        <button type="button" onClick={() => { setMode("list"); setLinkSent(false); }} className="text-sm text-muted-foreground hover:text-foreground">← Timetable</button>
        <h2 className="text-lg font-semibold">My classes</h2>
        {linkSent ? (
          <p className="text-sm text-muted-foreground">If we have bookings or a package under that email, a link is on its way. Open it to see your upcoming classes and remaining sessions.</p>
        ) : (
          <form onSubmit={sendLink} className="space-y-3">
            <p className="text-sm text-muted-foreground">Enter the email you book with and we'll send you a private link to your upcoming classes and remaining sessions.</p>
            <div className="space-y-2"><Label htmlFor="st-le">Email</Label><Input id="st-le" type="email" required value={linkEmail} onChange={(e) => setLinkEmail(e.target.value)} className="rounded-xl" /></div>
            <Button type="submit" disabled={submitting} className="w-full rounded-xl h-11">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Email me my link"}</Button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass-strong rounded-2xl p-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="rounded-lg" disabled={isThisWeek} onClick={() => setWeekStart((d) => { const p = addDays(d, -7); const t = startOfDay(new Date()); return p.getTime() < t.getTime() ? t : p; })}>← Earlier</Button>
        <p className="text-sm font-medium">{format(weekStart, "MMM d")} – {format(addDays(weekStart, 6), "MMM d")}</p>
        <Button variant="outline" size="sm" className="rounded-lg" onClick={() => setWeekStart((d) => addDays(d, 7))}>Later →</Button>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {types.length > 0 && (
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="rounded-lg h-9 w-[140px]" aria-label="Class type"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={ALL}>All types</SelectItem>{types.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          )}
          {instructors.length > 0 && (
            <Select value={instructorFilter} onValueChange={setInstructorFilter}>
              <SelectTrigger className="rounded-lg h-9 w-[160px]" aria-label="Instructor"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={ALL}>All instructors</SelectItem>{instructors.map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Button variant="ghost" size="sm" className="rounded-lg" onClick={() => setMode("mine")}>My classes</Button>
        </div>
      </div>

      {loading ? <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      : visible.length === 0 ? <div className="glass-strong rounded-2xl p-8 text-center text-sm text-muted-foreground">No classes scheduled for these dates.</div>
      : days.map((d) => {
        const list = visible.filter((c) => isSameDay(new Date(c.starts_at), d));
        if (list.length === 0) return null;
        return (
          <section key={d.toISOString()}>
            <h2 className="text-sm font-semibold mb-2 px-1">{format(d, "EEEE, MMM d")}</h2>
            <div className="space-y-2">
              {list.map((c) => {
                const full = c.spots_left <= 0;
                return (
                  <button key={c.id} disabled={full} onClick={() => setPicked(c)}
                    className="tpl-card w-full text-left glass-strong rounded-2xl p-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center disabled:opacity-60 hover:shadow-glow transition-shadow">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{c.name}{c.kind === "private" && <span className="ml-2 text-xs font-normal px-1.5 py-0.5 rounded-md bg-secondary">Private</span>}</p>
                      <p className="text-xs text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{format(new Date(c.starts_at), "h:mm a")} · {c.duration_minutes} min</span>
                        {c.instructor_name && <span className="flex items-center gap-1"><User className="h-3 w-3" />{c.instructor_name}</span>}
                        {(c.location_name || c.room_name) && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{[c.location_name, c.room_name].filter(Boolean).join(" · ")}</span>}
                      </p>
                      {c.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{c.description}</p>}
                    </div>
                    <span className={`shrink-0 text-xs px-2 py-1 rounded-md ${full ? "bg-destructive/15 text-destructive" : c.spots_left <= 2 ? "bg-warning/15 text-warning" : "bg-success/15 text-success"}`}>
                      {full ? "Full" : `${c.spots_left} spot${c.spots_left === 1 ? "" : "s"} left`}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
