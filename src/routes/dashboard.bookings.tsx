import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Calendar as CalendarIcon, CheckCircle2, ExternalLink, Mail, MessageCircle, MoreHorizontal, Pencil, Plus, QrCode, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { BookingForm } from "@/components/BookingForm";
import { VisitForm } from "@/components/salon/VisitForm";
import { collapseVisits, joinNames, lengthLabel, visitSummary, type Visit } from "@/lib/salon";
import { BookingStatusBadge } from "@/components/BookingStatusBadge";
import { BOOKING_RANGES, BOOKING_STATUSES, dayLabel, groupByDay, listBookings, type BookingRange, type BookingStatusFilter } from "@/lib/booking-list";
import { useBookingStatus } from "@/lib/use-booking-status";
import { endOfDay, format } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { toast } from "sonner";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { LEAD_MEETING_NOTE } from "@/lib/booking-ticket";
import { useServerFn } from "@tanstack/react-start";
import { sendBookingReminder, sendBookingCancellation, sendBookingRescheduleConfirmation } from "@/lib/booking-emails.functions";
import { whatsAppNumber } from "@/lib/phone";
import { demoAware, isDemoDashboard } from "@/lib/demo/demo-mode";
import { demoActions } from "@/lib/demo/mock-supabase";
import { sendTeamBookingEvent } from "@/lib/team-booking-events.functions";
import { bizDate, fromPicker, toPicker } from "@/lib/business-clock";


export const Route = createFileRoute("/dashboard/bookings")({
  // Links from the Today screen: one booking, a status to start on, or the Add booking form.
  validateSearch: (s: Record<string, unknown>): { booking?: string; status?: BookingStatusFilter; add?: boolean } => ({
    ...(typeof s.booking === "string" ? { booking: s.booking } : {}),
    ...(BOOKING_STATUSES.includes(s.status as BookingStatusFilter) ? { status: s.status as BookingStatusFilter } : {}),
    ...(s.add === true ? { add: true } : {}),
  }),
  component: BookingsPage,
});

interface Booking {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  starts_at: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
  reminder_sent_at: string | null;
  reminder_confirmed_at: string | null;
  service_id: string | null;
  confirmation_token: string;
  image_url: string | null;
  booking_code: string | null;
  staff_id: string | null;
  staff_name: string | null;
  location_id: string | null;
  class_session_id?: string | null;
  class_sessions?: { name: string } | null;
  visit_id?: string | null;
  client_ref?: string | null;
}
/** A booking as listed: a salon visit is one entry with every service in `parts`. */
type Entry = Visit<Booking>;

interface StaffMemberLite { id: string; name: string; is_active?: boolean }
interface LocationLite { id: string; name: string }
interface ServiceLite {
  id: string;
  name: string;
  duration_minutes: number;
  location_id?: string | null;
  category_id?: string | null;
  has_duration?: boolean;
  has_time?: boolean;
  has_schedule?: boolean;
  staff_members?: StaffMemberLite[] | null;
}



const STATUS_LABELS: Record<BookingStatusFilter, string> = {
  active: "Not cancelled", pending: "Pending", confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled", all: "Any status",
};
/** Long lists are drawn in steps so busy businesses stay fast. */
const PAGE = 60;

function BookingsPage() {
  const { user, profile, businessId, isStudio, isSalon } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const params = Route.useSearch();
  const navigate = Route.useNavigate();
  const [range, setRange] = useState<BookingRange>("upcoming");
  const [status, setStatus] = useState<BookingStatusFilter>(params.status ?? "active");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(PAGE);
  const [cancelling, setCancelling] = useState<Entry | null>(null);
  const [cancelWhatsApp, setCancelWhatsApp] = useState(true);
  const [rows, setBookings] = useState<Booking[]>([]);
  const bookings = useMemo(() => collapseVisits(rows), [rows]);
  const [services, setServices] = useState<ServiceLite[]>([]);
  const [loading, setLoading] = useState(true);
  // Kept in the address, so the + button works from any page and Back closes the form.
  const showAdd = (add: boolean) => void navigate({ search: ({ add: _add, ...rest }) => (add ? { ...rest, add } : rest), replace: !add });
  const [leadBookingIds, setLeadBookingIds] = useState<Set<string>>(new Set());
  const [qrBooking, setQrBooking] = useState<Booking | null>(null);
  const [editBooking, setEditBooking] = useState<Entry | null>(null);
  const [fromDate, setFromDate] = useState<Date | undefined>(undefined);
  const [toDate, setToDate] = useState<Date | undefined>(undefined);
  const [locations, setLocations] = useState<LocationLite[]>([]);
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const multiLocation = profile?.features?.multi_location_enabled !== false;


  const qrEnabled = profile?.features?.qr_enabled !== false;
  const emailRemindersEnabled = profile?.features?.email_reminders_enabled !== false;


  const load = async () => {
    if (!user) return;
    const { data } = await fetchAllRows((from, to) =>
      supabase
        .from("bookings")
        .select("id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, status, notes, reminder_sent_at, reminder_confirmed_at, service_id, confirmation_token, image_url, booking_code, staff_id, staff_name, location_id, client_ref, visit_id" + (isStudio ? ", class_session_id, class_sessions(name)" : ""))
        .eq("user_id", bizId)
        .order("starts_at", { ascending: false }).order("id").range(from, to));
    setBookings((data ?? []) as unknown as Booking[]);

    const { data: svcs } = await supabase.from("services").select("id, name, duration_minutes, has_duration, has_time, has_schedule, staff_members, location_id, category_id").eq("user_id", bizId);
    setServices((svcs ?? []) as unknown as ServiceLite[]);
    const { data: locs } = await supabase.from("locations").select("id, name").eq("user_id", bizId).order("name");
    setLocations((locs ?? []) as unknown as LocationLite[]);
    const { data: leads } = await fetchAllRows((from, to) =>
      supabase.from("lead_submissions").select("booking_id").eq("owner_id", bizId).order("id").range(from, to));
    setLeadBookingIds(new Set(((leads ?? []) as { booking_id: string | null }[]).flatMap((l) => l.booking_id ?? [])));
    setLoading(false);

  };


  useEffect(() => { load(); /* eslint-disable-next-line */ }, [bizId, isStudio]);
  // Refresh when coming back to this tab, e.g. after scanning a QR code on the scan page.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line
  }, [bizId]);

  const saveStatus = useBookingStatus();
  const sendReminderFn = demoAware(useServerFn(sendBookingReminder), (options?: { data?: { bookingId?: string } }) => demoActions.markReminderSent(options?.data?.bookingId ?? ""));
  const sendCancellationFn = demoAware(useServerFn(sendBookingCancellation), () => ({ sent: false }));

  const sendCancellationWhatsApp = (b: Entry) => {
    if (!b.customer_phone) return;
    const phone = whatsAppNumber(b.customer_phone);
    if (!phone) return;
    const biz = profile?.business_name || "We";
    const when = whenText(b);
    const svc = bookedName(b);
    const lines = [
      `Hi ${b.customer_name}, this is ${biz}.`,
      ``,
      `Your appointment${when ? ` on ${when}` : ""}${svc ? ` for ${svc}` : ""} has been cancelled.`,
      profile?.show_booking_codes && b.booking_code ? `Reference: ${b.booking_code}` : null,
      ``,
      `Reply here if you'd like to reschedule.`,
    ].filter((line) => line !== null).join("\n");
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(lines)}`;
    const a = document.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };

  const updateStatus = async (b: Entry, next: "confirmed" | "completed") => {
    if (await saveStatus(b.id, next, b.visit_id)) void load();
  };

  const askToCancel = (b: Entry) => { setCancelWhatsApp(true); setCancelling(b); };
  const cancelBooking = async (b: Entry) => {
    if (!(await saveStatus(b.id, "cancelled", b.visit_id))) return;
    sendCancellationFn({ data: { bookingId: b.id } })
      .then((r) => {
        if (r?.sent) toast.success(`Cancellation email sent to ${b.customer_email}`);
      })
      .catch(() => { /* silent */ });
    if (b.customer_phone && cancelWhatsApp) sendCancellationWhatsApp(b);
    void load();
  };

  const deleteBooking = async (b: Entry) => {
    if (!confirm("Delete this booking? This cannot be undone.")) return;
    const { error } = await (b.visit_id ? supabase.from("bookings").delete().eq("visit_id", b.visit_id) : supabase.from("bookings").delete().eq("id", b.id));
    if (error) return toast.error(error.message);
    toast.success("Booking deleted");
    load();
  };

  const sendReminder = async (b: Entry) => {
    try {
      const res = await sendReminderFn({ data: { bookingId: b.id } });
      if (!res?.sent) {
        const why: Record<string, string> = {
          suppressed: `Emails to ${b.customer_email} bounced before, so this address is blocked. Check it for typos and update the booking's email.`,
          invalid_email: `${b.customer_email} is not a valid email address.`,
          cancelled: "This booking is cancelled.",
          turned_off: "Email reminders are turned off for your account.",
          forbidden: "You don't have access to send reminders for this booking.",
          not_found: "This booking has no customer email.",
        };
        toast.error(why[res?.reason ?? ""] ?? `Could not send reminder${res?.reason ? `: ${res.reason}` : ""}`);
        return;
      }
      toast.success(`Reminder sent to ${b.customer_email}`);
      load();
    } catch (e: any) {
      toast.error(e?.message || "Failed to send reminder");
    }
  };


  /** Lead form meetings have no check-in QR code. */
  const isLeadMeeting = (b: Booking) => b.notes === LEAD_MEETING_NOTE || leadBookingIds.has(b.id);

  const buildWhatsAppText = (b: Entry, kind: "confirmation" | "reminder") => {
    const biz = profile?.business_name || "We";
    const when = whenText(b);
    const svc = bookedName(b);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const ticketUrl = `${origin}/ticket?b=${b.id}&t=${b.confirmation_token}`;
    const header = kind === "reminder"
      ? `Hi ${b.customer_name}, friendly reminder from ${biz} about your upcoming appointment.`
      : `Hi ${b.customer_name}, this is ${biz} confirming your appointment.`;
    const footer = kind === "reminder" ? `See you soon!` : `See you then.`;
    return [
      header,
      ``,
      when ? `Date: ${when}` : null,
      svc ? `${b.class_session_id ? "Class" : "Service"}: ${svc}` : null,
      services.find((s) => s.id === b.service_id)?.has_duration === false ? null : `Duration: ${b.duration_minutes} min`,
      profile?.show_booking_codes && b.booking_code ? `Reference: ${b.booking_code}` : null,
      ``,
      isLeadMeeting(b) ? `View your booking:` : `View your booking & check-in QR:`,
      ticketUrl,
      ``,
      footer,
    ].filter((line) => line !== null).join("\n");
  };

  const openWhatsApp = (b: Entry, kind: "confirmation" | "reminder") => {
    if (!b.customer_phone) {
      toast.error("This booking has no phone number.");
      return;
    }
    const phone = whatsAppNumber(b.customer_phone);
    if (!phone) {
      toast.error("Phone number is invalid.");
      return;
    }
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(buildWhatsAppText(b, kind))}`;
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const sendWhatsApp = (b: Entry) => openWhatsApp(b, "confirmation");
  const sendWhatsAppReminder = (b: Entry) => openWhatsApp(b, "reminder");


  const serviceName = (id: string | null) => services.find((s) => s.id === id)?.name;
  /** What the booking is for: a service, or a class in a studio. */
  /** The date and time for a WhatsApp message, or "" for a service without a date. */
  const whenText = (b: Entry) => {
    const service = services.find((s) => s.id === b.service_id);
    if (service?.has_schedule === false) return "";
    return format(bizDate(b.starts_at), service?.has_time === false ? "EEE, MMM d" : "EEE, MMM d 'at' h:mm a");
  };

  const bookedName = (b: Entry) =>
    b.parts.length > 1 ? joinNames(b.parts.map((p) => serviceName(p.service_id) ?? "Service")) : serviceName(b.service_id) ?? b.class_sessions?.name;
  /** The same, with who does it. */
  const bookedFor = (b: Entry) =>
    b.parts.length > 1
      ? visitSummary(b.parts.map((p) => ({ name: serviceName(p.service_id) ?? "Service", staff: p.staff_name })))
      : [bookedName(b), b.staff_name && `with ${b.staff_name}`].filter(Boolean).join(" ") || "No service";

  const bookingLocationId = (b: Booking) =>
    b.location_id ?? services.find((s) => s.id === b.service_id)?.location_id ?? null;

  const now = bizDate();
  const locationMatches = (b: Booking) => locationFilter === "all" || bookingLocationId(b) === locationFilter;
  const shown = params.booking
    ? bookings.filter((b) => b.parts.some((p) => p.id === params.booking))
    : listBookings(bookings, { range, status, search, from: fromDate, to: toDate }, now).filter(locationMatches);
  const filtered = range !== "upcoming" || status !== "active" || !!search || !!fromDate || locationFilter !== "all";
  const clearDates = () => { setFromDate(undefined); setToDate(undefined); };
  const clearFilters = () => { setRange("upcoming"); setStatus("active"); setSearch(""); clearDates(); setLocationFilter("all"); };
  useEffect(() => { setVisible(PAGE); }, [range, status, search, fromDate, toDate, locationFilter]);

  /** The one thing most likely to be needed next; everything else is in the menu. */
  const mainAction = (b: Entry) => {
    if (b.status === "pending") {
      return <Button size="sm" onClick={() => void updateStatus(b, "confirmed")} className="rounded-lg"><CheckCircle2 className="mr-1 h-4 w-4" /> Confirm</Button>;
    }
    if (b.status !== "confirmed") return null;
    if (bizDate(b.starts_at) <= endOfDay(now)) {
      return <Button size="sm" variant="outline" onClick={() => void updateStatus(b, "completed")} className="rounded-lg"><CheckCircle2 className="mr-1 h-4 w-4" /> Mark done</Button>;
    }
    if (emailRemindersEnabled && b.customer_email && !b.reminder_sent_at) {
      return <Button size="sm" variant="outline" onClick={() => void sendReminder(b)} className="rounded-lg"><Mail className="mr-1 h-4 w-4" /> Send reminder</Button>;
    }
    return null;
  };

  const moreActions = (b: Entry) => {
    const open = b.status === "pending" || b.status === "confirmed";
    const doneIsMain = bizDate(b.starts_at) <= endOfDay(now);
    const remindIsMain = !doneIsMain && !b.reminder_sent_at;
    const canEmail = emailRemindersEnabled && !!b.customer_email;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" className="h-9 w-9 rounded-lg" aria-label={`More actions for ${b.customer_name}`}><MoreHorizontal className="h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {b.class_session_id
            ? <DropdownMenuItem onSelect={() => void navigate({ to: "/dashboard/studio/classes", search: { view: "day", date: format(bizDate(b.starts_at), "yyyy-MM-dd") } })}><CalendarIcon className="mr-2 h-4 w-4" /> See in schedule</DropdownMenuItem>
            : <DropdownMenuItem onSelect={() => setEditBooking(b)}><Pencil className="mr-2 h-4 w-4" /> Edit or reschedule</DropdownMenuItem>}
          {b.status === "pending" && b.customer_phone && (
            <DropdownMenuItem onSelect={() => { sendWhatsApp(b); void updateStatus(b, "confirmed"); }}><MessageCircle className="mr-2 h-4 w-4" /> Confirm on WhatsApp</DropdownMenuItem>
          )}
          {b.status === "confirmed" && !doneIsMain && (
            <DropdownMenuItem onSelect={() => void updateStatus(b, "completed")}><CheckCircle2 className="mr-2 h-4 w-4" /> Mark done</DropdownMenuItem>
          )}
          {b.status === "confirmed" && canEmail && !remindIsMain && (
            <DropdownMenuItem onSelect={() => void sendReminder(b)}><Mail className="mr-2 h-4 w-4" /> {b.reminder_sent_at ? "Resend reminder" : "Send reminder"}</DropdownMenuItem>
          )}
          {b.status === "confirmed" && b.customer_phone && (
            <DropdownMenuItem onSelect={() => sendWhatsAppReminder(b)}><MessageCircle className="mr-2 h-4 w-4" /> WhatsApp reminder</DropdownMenuItem>
          )}
          {qrEnabled && !isLeadMeeting(b) && (
            <DropdownMenuItem onSelect={() => setQrBooking(b)}><QrCode className="mr-2 h-4 w-4" /> Check-in QR</DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {open && (
            <DropdownMenuItem onSelect={() => askToCancel(b)} className="text-destructive focus:text-destructive"><X className="mr-2 h-4 w-4" /> Cancel booking</DropdownMenuItem>
          )}
          {/* A class booking holds attendance and used sessions, so it is cancelled, never deleted. */}
          {!b.class_session_id && <DropdownMenuItem onSelect={() => void deleteBooking(b)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const bookingCard = (b: Entry) => {
    const at = bizDate(b.starts_at);
    const service = services.find((x) => x.id === b.service_id);
    const hasTime = service?.has_time !== false && service?.has_schedule !== false;
    return (
      <div key={b.id} className={`glass-strong rounded-2xl p-4 md:px-5 ${b.status === "cancelled" ? "opacity-70" : ""}`}>
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-3 sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:items-center">
          <div className="self-start sm:self-center">
            <p className="whitespace-nowrap text-sm font-semibold">{hasTime ? format(at, "h:mm a") : "Any time"}</p>
            {service?.has_duration !== false && <p className="mt-0.5 text-xs text-muted-foreground">{lengthLabel(b.duration_minutes)}</p>}
          </div>
          <div className="flex min-w-0 items-start gap-3">
            {b.image_url && (
              <a href={b.image_url} target="_blank" rel="noreferrer" className="shrink-0"><img src={b.image_url} alt="" className="h-12 w-12 rounded-xl object-cover" /></a>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium">{b.customer_name}</p>
                <BookingStatusBadge status={b.status} />
                {b.reminder_confirmed_at && <span className="flex items-center gap-1 text-xs text-muted-foreground"><CheckCircle2 className="h-3 w-3" /> Client confirmed</span>}
              </div>
              <p className="mt-0.5 text-sm">{bookedFor(b)}</p>
              <p className="mt-0.5 break-words text-xs text-muted-foreground">
                {[b.customer_phone, b.customer_email.endsWith("@skedjual.local") ? null : b.customer_email, profile?.show_booking_codes && b.booking_code].filter(Boolean).join(" · ")}
              </p>
              {b.notes && <p className="mt-1 text-sm italic text-muted-foreground">"{b.notes}"</p>}
            </div>
          </div>
          <div className="col-start-2 flex items-center gap-1 sm:col-start-3 sm:justify-end">{mainAction(b)}{moreActions(b)}</div>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-7 md:mb-10">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">{isStudio ? "All bookings" : "Bookings"}</h1>
          <p className="text-sm text-muted-foreground mt-1">{isStudio ? "Everyone booked into your classes." : "Manage every appointment."}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto">
          {isStudio
            ? <Button asChild variant="outline" className="rounded-xl"><Link to="/dashboard/studio/classes"><CalendarIcon className="mr-2 h-4 w-4" /> Back to schedule</Link></Button>
            : <Button onClick={() => showAdd(true)} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow flex-1 sm:flex-none">
                <Plus className="h-4 w-4 mr-1" /> Add booking
              </Button>}
          {user && (
            <Button asChild variant="outline" className="rounded-xl flex-1 sm:flex-none">
              <Link to="/book/$businessId" params={{ businessId: profile?.slug || bizId }} target="_blank">
                <span className="hidden sm:inline">Public page</span><span className="sm:hidden">Share</span> <ExternalLink className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      {params.booking ? (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/70 p-3 pl-4 text-sm">
          <span>Showing one booking</span>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => void navigate({ search: {} })}>Show all bookings</Button>
        </div>
      ) : (
        <div className="mb-6 space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:flex">
            <div className="relative col-span-2 min-w-0 lg:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" aria-label="Search bookings" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, email or code" className="rounded-xl pl-9" />
            </div>
            <Select value={status} onValueChange={(v) => setStatus(v as BookingStatusFilter)}>
              <SelectTrigger aria-label="Status" className="rounded-xl lg:w-40"><SelectValue /></SelectTrigger>
              <SelectContent>{BOOKING_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
            {multiLocation && locations.length > 0 && (
              <Select value={locationFilter} onValueChange={setLocationFilter}>
                <SelectTrigger aria-label="Location" className="rounded-xl lg:w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All locations</SelectItem>
                  {locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className={`-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 ${search.trim() ? "opacity-50" : ""}`}>
            {BOOKING_RANGES.map((r) => {
              const on = !fromDate && range === r.id;
              return (
                <button key={r.id} type="button" aria-pressed={on} onClick={() => { clearDates(); setSearch(""); setRange(r.id); }}
                  className={`h-9 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"}`}>
                  {r.label}
                </button>
              );
            })}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors ${fromDate ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"}`}>
                  <CalendarIcon className="h-4 w-4" />
                  {fromDate ? `${format(fromDate, "MMM d")}${toDate && toDate.getTime() !== fromDate.getTime() ? ` to ${format(toDate, "MMM d")}` : ""}` : "Pick dates"}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="range" today={toPicker(now)} selected={{ from: toPicker(fromDate), to: toPicker(toDate) }} onSelect={(r) => { setSearch(""); setFromDate(fromPicker(r?.from)); setToDate(fromPicker(r?.to)); }} className="p-3" />
              </PopoverContent>
            </Popover>
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>{loading ? "" : `${shown.length} booking${shown.length !== 1 ? "s" : ""}${search.trim() ? " found across all dates" : ""}`}</span>
            {filtered && <Button size="sm" variant="ghost" onClick={clearFilters} className="rounded-lg">Clear filters</Button>}
          </div>
        </div>
      )}

      {loading ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading...</div>
      ) : shown.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <CalendarIcon className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">{params.booking ? "This booking is no longer here" : search.trim() ? `Nothing found for "${search.trim()}"` : filtered ? "No bookings match" : "No upcoming bookings"}</p>
          <p className="text-sm text-muted-foreground mt-1">{filtered || params.booking ? "Try another date, status or search." : "Add one yourself or share your booking link."}</p>
        </div>
      ) : (
        <div className="space-y-7">
          {groupByDay(shown.slice(0, visible)).map((g) => (
            <section key={g.day.getTime()}>
              <h2 className="mb-2.5 text-sm font-semibold">{dayLabel(g.day, now)}</h2>
              <div className="space-y-2.5">{g.items.map(bookingCard)}</div>
            </section>
          ))}
          {shown.length > visible && (
            <div className="text-center"><Button variant="outline" className="rounded-xl" onClick={() => setVisible((v) => v + PAGE)}>Show more ({shown.length - visible} left)</Button></div>
          )}
        </div>
      )}

      <AlertDialog open={!!cancelling} onOpenChange={(v) => { if (!v) setCancelling(null); }}>
        <AlertDialogContent className="glass-strong rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {cancelling?.customer_name}'s booking?</AlertDialogTitle>
            <AlertDialogDescription>
              {cancelling && format(bizDate(cancelling.starts_at), "EEEE, MMM d 'at' h:mm a")}.
              {cancelling?.customer_email ? ` We'll email ${cancelling.customer_email} to say it's cancelled.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {cancelling?.customer_phone && (
            <label className="flex items-center gap-3 text-sm"><Switch checked={cancelWhatsApp} onCheckedChange={setCancelWhatsApp} /> Also open a WhatsApp message to send them</label>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Keep booking</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { if (cancelling) void cancelBooking(cancelling); }}>Cancel booking</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EditBookingDialog booking={isSalon && editBooking?.visit_id ? null : editBooking} services={services} onClose={() => setEditBooking(null)} onSaved={load} />

      {isSalon && (editBooking?.visit_id || (params.add && !editBooking)) && !loading && (
        <VisitForm visit={editBooking ?? undefined} onClose={() => (editBooking ? setEditBooking(null) : showAdd(false))}
          onSaved={() => { if (editBooking) setEditBooking(null); else showAdd(false); void load(); }} />
      )}
      {params.add && !loading && !isStudio && !isSalon && (
        <BookingForm services={services} locations={locations} onClose={() => showAdd(false)} onCreated={() => { showAdd(false); void load(); }} />
      )}

      <Dialog open={!!qrBooking} onOpenChange={(v) => !v && setQrBooking(null)}>
        <DialogContent className="glass-strong max-w-sm">
          <DialogHeader>
            <DialogTitle>Check-in QR</DialogTitle>
          </DialogHeader>
          {qrBooking && (
            <div className="flex flex-col items-center gap-3">
              <div className="rounded-2xl bg-white p-4">
                <BookingQRCode value={encodeBookingQR(qrBooking.id, qrBooking.confirmation_token)} size={240} />
              </div>
              <p className="text-sm font-medium">{qrBooking.customer_name}</p>
              <p className="text-xs text-muted-foreground text-center">
                Scan from the dashboard's QR scanner to check this booking in and mark it complete.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}


function EditBookingDialog({ booking, services, onClose, onSaved }: {
  booking: Booking | null;
  services: ServiceLite[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { ownStaffId } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceId, setServiceId] = useState("none");
  const [staffId, setStaffId] = useState("none");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState("30");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!booking) return;
    const d = bizDate(booking.starts_at);
    setName(booking.customer_name);
    setEmail(booking.customer_email);
    setPhone(booking.customer_phone ?? "");
    setServiceId(booking.service_id ?? "none");
    setStaffId(booking.staff_id ?? "none");
    setDate(format(d, "yyyy-MM-dd"));
    setTime(format(d, "HH:mm"));
    setDuration(String(booking.duration_minutes));
    setNotes(booking.notes ?? "");
  }, [booking]);

  const svc = services.find((x) => x.id === serviceId);
  const staffOptions = (svc?.staff_members ?? []).filter((m) => m.is_active !== false || m.id === staffId);
  const staffList = staffOptions.some((m) => m.id === staffId) || staffId === "none" || !booking?.staff_name
    ? staffOptions
    : [...staffOptions, { id: staffId, name: booking.staff_name }];

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    if (!date || !time) return toast.error("Pick a date and time");
    const staff = ownStaffId
      ? { id: ownStaffId, name: booking.staff_name }
      : staffList.find((m) => m.id === staffId) ?? null;
    setSaving(true);
    const newStart = bizDate(`${date}T${time}`).toISOString();
    const moved = Date.parse(booking.starts_at) !== bizDate(newStart).getTime();
    const { error } = await supabase.from("bookings").update({
      ...(moved ? { reminder_sent_at: null, reminder_confirmed_at: null } : {}),
      customer_name: name,
      customer_email: email.trim(),
      customer_phone: phone || null,
      service_id: serviceId === "none" ? null : serviceId,
      staff_id: staff?.id ?? null,
      staff_name: staff?.name ?? null,
      starts_at: newStart,
      duration_minutes: Math.max(5, Math.min(480, parseInt(duration) || 30)),
      notes: notes || null,
      ...(svc?.location_id ? { location_id: svc.location_id } : {}),
    }).eq("id", booking.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    if (moved && booking.status !== "cancelled") {
      if (!isDemoDashboard()) void sendBookingRescheduleConfirmation({ data: { bookingId: booking.id } }).catch(() => {});
    }
    if (!moved && booking.status !== "cancelled") {
      if (!isDemoDashboard()) void sendTeamBookingEvent({ data: { bookingId: booking.id, kind: "updated" } }).catch(() => {});
    }
    toast.success(moved && booking.status !== "cancelled" && email.trim() ? "Booking updated. We're emailing the client the new time." : "Booking updated");
    onClose();
    onSaved();
  };

  return (
    <Dialog open={!!booking} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="glass-strong max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Edit booking</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2 sm:col-span-2"><Label>Customer name</Label><Input required value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2"><Label>Email (optional)</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2">
              <Label>Service</Label>
              <Select value={serviceId} onValueChange={(v) => { if (!v) return; setServiceId(v); setStaffId(ownStaffId ?? "none"); const s = services.find((x) => x.id === v); if (s) setDuration(String(s.duration_minutes)); }}>
                <SelectTrigger className="rounded-xl"><SelectValue placeholder="Service" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No service</SelectItem>
                  {services.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {/* Someone who only sees their own bookings can't hand one to a colleague. */}
            <div className={`space-y-2 ${ownStaffId ? "hidden" : ""}`}>
              <Label>Employee (optional)</Label>
              <Select value={staffId} onValueChange={(v) => v && setStaffId(v)}>
                <SelectTrigger className="rounded-xl"><SelectValue placeholder="Employee" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No specific employee</SelectItem>
                  {staffList.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Date</Label><Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2"><Label>Time</Label><Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2"><Label>Duration (min)</Label><Input type="number" min={5} max={480} value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2 sm:col-span-2"><Label>Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" rows={3} /></div>
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">{saving ? "Saving..." : "Save changes"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
