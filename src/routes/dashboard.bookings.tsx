import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Calendar as CalendarIcon, CheckCircle2, ExternalLink, Mail, MessageCircle, Pencil, Plus, QrCode, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format, startOfDay, endOfDay } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { hasFeature } from "@/lib/tiers";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { LEAD_MEETING_NOTE } from "@/lib/booking-ticket";
import { useServerFn } from "@tanstack/react-start";
import { sendReviewRequest } from "@/lib/review-email.functions";
import { sendBookingReminder, sendBookingCancellation } from "@/lib/booking-emails.functions";
import { demoAware, isDemoDashboard } from "@/lib/demo/demo-mode";
import { demoActions } from "@/lib/demo/mock-supabase";


export const Route = createFileRoute("/dashboard/bookings")({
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
}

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
  staff_members?: StaffMemberLite[] | null;
}



const TABS = ["all", "pending", "confirmed", "cancelled", "completed"] as const;
type Tab = typeof TABS[number];

function BookingsPage() {
  const { user, subscription, profile, businessId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const [tab, setTab] = useState<Tab>("all");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [services, setServices] = useState<ServiceLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [manualOpen, setManualOpen] = useState(false);
  const [leadBookingIds, setLeadBookingIds] = useState<Set<string>>(new Set());
  const [qrBooking, setQrBooking] = useState<Booking | null>(null);
  const [editBooking, setEditBooking] = useState<Booking | null>(null);
  const [fromDate, setFromDate] = useState<Date | undefined>(undefined);
  const [toDate, setToDate] = useState<Date | undefined>(undefined);
  const [locations, setLocations] = useState<LocationLite[]>([]);
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const multiLocation = profile?.features?.multi_location_enabled !== false;


  const tier = subscription?.tier ?? "starter";
  const canRemind = hasFeature(tier, "emailReminders");
  const qrEnabled = profile?.features?.qr_enabled !== false;
  const emailRemindersEnabled = profile?.features?.email_reminders_enabled !== false;


  const load = async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await fetchAllRows((from, to) => {
      let q = supabase
        .from("bookings")
        .select("id, customer_name, customer_email, customer_phone, starts_at, duration_minutes, status, notes, reminder_sent_at, reminder_confirmed_at, service_id, confirmation_token, image_url, booking_code, staff_id, staff_name, location_id")
        .eq("user_id", bizId);
      if (tab !== "all") q = q.eq("status", tab as "pending" | "confirmed" | "cancelled" | "completed");
      return q.order("starts_at", { ascending: false }).order("id").range(from, to);
    });
    setBookings((data ?? []) as unknown as Booking[]);

    const { data: svcs } = await supabase.from("services").select("id, name, duration_minutes, has_duration, has_time, staff_members, location_id, category_id").eq("user_id", bizId);
    setServices((svcs ?? []) as unknown as ServiceLite[]);
    const { data: locs } = await supabase.from("locations").select("id, name").eq("user_id", bizId).order("name");
    setLocations((locs ?? []) as unknown as LocationLite[]);
    const { data: leads } = await fetchAllRows((from, to) =>
      supabase.from("lead_submissions").select("booking_id").eq("owner_id", bizId).order("id").range(from, to));
    setLeadBookingIds(new Set(((leads ?? []) as { booking_id: string | null }[]).flatMap((l) => l.booking_id ?? [])));
    setLoading(false);

  };


  useEffect(() => { load(); /* eslint-disable-next-line */ }, [bizId, tab]);
  // Refresh when coming back to this tab, e.g. after scanning a QR code on the scan page.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
    // eslint-disable-next-line
  }, [bizId, tab]);

  const sendReview = demoAware(useServerFn(sendReviewRequest), () => ({ sent: false }));
  const sendReminderFn = demoAware(useServerFn(sendBookingReminder), (options?: { data?: { bookingId?: string } }) => demoActions.markReminderSent(options?.data?.bookingId ?? ""));
  const sendCancellationFn = demoAware(useServerFn(sendBookingCancellation), () => ({ sent: false }));

  const sendCancellationWhatsApp = (b: Booking) => {
    if (!b.customer_phone) return;
    const phone = b.customer_phone.replace(/\D/g, "");
    if (!phone) return;
    const biz = profile?.business_name || "We";
    const when = format(new Date(b.starts_at), "EEE, MMM d 'at' h:mm a");
    const svc = serviceName(b.service_id);
    const lines = [
      `Hi ${b.customer_name}, this is ${biz}.`,
      ``,
      `Your appointment on ${when}${svc ? ` for ${svc}` : ""} has been cancelled.`,
      profile?.show_booking_codes && b.booking_code ? `Reference: ${b.booking_code}` : null,
      ``,
      `Reply here if you'd like to reschedule.`,
    ].filter(Boolean).join("\n");
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(lines)}`;
    const a = document.createElement("a");
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };

  const updateStatus = async (id: string, status: "confirmed" | "cancelled" | "completed") => {
    const b = bookings.find((x) => x.id === id);
    const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`Booking ${status}`);
    if (status === "completed") {
      sendReview({ data: { bookingId: id } }).catch(() => { /* silent */ });
    }
    if (status === "cancelled" && b) {
      sendCancellationFn({ data: { bookingId: id } })
        .then((r) => {
          if (r?.sent) toast.success(`Cancellation email sent to ${b.customer_email}`);
        })
        .catch(() => { /* silent */ });
      if (b.customer_phone) {
        // Open WhatsApp with prefilled cancellation message
        sendCancellationWhatsApp(b);
      }
    }
    load();
  };


  const deleteBooking = async (id: string) => {
    if (!confirm("Delete this booking? This cannot be undone.")) return;
    const { error } = await supabase.from("bookings").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Booking deleted");
    load();
  };

  const sendReminder = async (b: Booking) => {
    if (!canRemind) {
      toast.error("Email reminders are a Pro feature. Upgrade your plan to enable them.");
      return;
    }
    try {
      const res = await sendReminderFn({ data: { bookingId: b.id } });
      if (!res?.sent) {
        const why: Record<string, string> = {
          suppressed: `Emails to ${b.customer_email} bounced before, so this address is blocked. Check it for typos and update the booking's email.`,
          invalid_email: `${b.customer_email} is not a valid email address.`,
          cancelled: "This booking is cancelled.",
          upgrade_required: "Manual reminders are a Pro feature.",
          forbidden: "Only the business owner can send reminders for this booking.",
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

  const buildWhatsAppText = (b: Booking, kind: "confirmation" | "reminder") => {
    const biz = profile?.business_name || "We";
    const when = format(new Date(b.starts_at), "EEE, MMM d 'at' h:mm a");
    const svc = serviceName(b.service_id);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const ticketUrl = `${origin}/ticket?b=${b.id}&t=${b.confirmation_token}`;
    const header = kind === "reminder"
      ? `Hi ${b.customer_name}, friendly reminder from ${biz} about your upcoming appointment.`
      : `Hi ${b.customer_name}, this is ${biz} confirming your appointment.`;
    const footer = kind === "reminder" ? `See you soon!` : `See you then.`;
    return [
      header,
      ``,
      `Date: ${when}`,
      svc ? `Service: ${svc}` : null,
      `Duration: ${b.duration_minutes} min`,
      profile?.show_booking_codes && b.booking_code ? `Reference: ${b.booking_code}` : null,
      ``,
      isLeadMeeting(b) ? `View your booking:` : `View your booking & check-in QR:`,
      ticketUrl,
      ``,
      footer,
    ].filter(Boolean).join("\n");
  };

  const openWhatsApp = (b: Booking, kind: "confirmation" | "reminder") => {
    if (!b.customer_phone) {
      toast.error("This booking has no phone number.");
      return;
    }
    const phone = b.customer_phone.replace(/\D/g, "");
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

  const sendWhatsApp = (b: Booking) => openWhatsApp(b, "confirmation");
  const sendWhatsAppReminder = (b: Booking) => openWhatsApp(b, "reminder");


  const serviceName = (id: string | null) => services.find((s) => s.id === id)?.name;

  const bookingLocationId = (b: Booking) =>
    b.location_id ?? services.find((s) => s.id === b.service_id)?.location_id ?? null;

  const filteredBookings = useMemo(() => {
    const from = fromDate ? startOfDay(fromDate) : null;
    const to = toDate ? endOfDay(toDate) : null;
    return bookings.filter((b) => {
      const d = new Date(b.starts_at);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (locationFilter !== "all" && bookingLocationId(b) !== locationFilter) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, services, fromDate, toDate, locationFilter]);


  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-7 md:mb-10">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Bookings</h1>
          <p className="text-sm text-muted-foreground mt-1">Manage every appointment.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto">
          <Button onClick={() => setManualOpen(true)} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 shadow-glow flex-1 sm:flex-none">
            <Plus className="h-4 w-4 mr-1" /> Add booking
          </Button>
          {user && (
            <Button asChild variant="outline" className="rounded-xl flex-1 sm:flex-none">
              <Link to="/book/$businessId" params={{ businessId: profile?.slug || bizId }} target="_blank">
                <span className="hidden sm:inline">Public page</span><span className="sm:hidden">Share</span> <ExternalLink className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mb-6">
        <TabsList className="bg-secondary/60 w-full sm:w-auto overflow-x-auto flex">
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t} className="capitalize flex-1 sm:flex-none">{t}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="rounded-2xl border border-border bg-card/70 p-3 md:p-4 mb-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:flex gap-2 min-w-0">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn("w-full xl:w-auto justify-start text-left font-normal rounded-xl", !fromDate && "text-muted-foreground")}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {fromDate ? format(fromDate, "PPP") : "From date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={fromDate} onSelect={setFromDate} initialFocus className="p-3 pointer-events-auto" />
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn("w-full xl:w-auto justify-start text-left font-normal rounded-xl", !toDate && "text-muted-foreground")}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {toDate ? format(toDate, "PPP") : "To date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={toDate} onSelect={setToDate} initialFocus className="p-3 pointer-events-auto" />
            </PopoverContent>
          </Popover>

          {multiLocation && locations.length > 0 && (
            <Select value={locationFilter} onValueChange={setLocationFilter}>
              <SelectTrigger className="rounded-xl w-full xl:w-[200px]"><SelectValue placeholder="All locations" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All locations</SelectItem>
                {locations.map((l) => (
                  <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {(fromDate || toDate || locationFilter !== "all") && (
            <Button variant="ghost" onClick={() => { setFromDate(undefined); setToDate(undefined); setLocationFilter("all"); }} className="rounded-xl">
              Clear
            </Button>
          )}

        </div>
        <p className="text-sm text-muted-foreground lg:text-right whitespace-nowrap">
          {filteredBookings.length} booking{filteredBookings.length !== 1 ? "s" : ""}
        </p>
      </div>

      {loading ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading...</div>
      ) : filteredBookings.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <CalendarIcon className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">No bookings to show</p>
          <p className="text-sm text-muted-foreground mt-1">Add one manually or share your booking link.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((b) => (
            <div key={b.id} className="glass-strong rounded-2xl p-4 md:p-5">
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  {b.image_url ? (
                    <a href={b.image_url} target="_blank" rel="noreferrer" className="shrink-0">
                      <img src={b.image_url} alt="" className="h-12 w-12 md:h-14 md:w-14 rounded-xl object-cover" />
                    </a>
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-gradient-primary flex items-center justify-center text-sm font-semibold text-primary-foreground shrink-0">
                      {b.customer_name.split(" ").map(n => n[0]).slice(0, 2).join("")}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium">{b.customer_name}</p>
                      <StatusBadge status={b.status} />
                      {profile?.show_booking_codes && b.booking_code && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                          {b.booking_code}
                        </span>
                      )}
                      {b.reminder_confirmed_at && (
                        <span className="text-xs px-2 py-0.5 rounded-md bg-accent/20 text-accent flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Customer confirmed
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5 break-all">{b.customer_email}{b.customer_phone ? ` · ${b.customer_phone}` : ""}</p>
                    <p className="text-sm mt-1">
                      {format(new Date(b.starts_at), services.find((x) => x.id === b.service_id)?.has_time === false ? "EEE, MMM d" : "EEE, MMM d · h:mm a")} · {b.duration_minutes} min
                      {b.service_id && serviceName(b.service_id) && ` · ${serviceName(b.service_id)}`}
                      {` · with ${b.staff_name || "Anyone"}`}
                    </p>
                    {b.notes && <p className="text-sm text-muted-foreground mt-1 italic">"{b.notes}"</p>}

                  </div>
                </div>
                <div className="flex flex-wrap gap-2 xl:justify-end">
                  {b.status === "pending" && (
                    <Button size="sm" onClick={() => updateStatus(b.id, "confirmed")} className="rounded-lg bg-success text-success-foreground hover:opacity-90">
                      <CheckCircle2 className="h-4 w-4 mr-1" /> Confirm
                    </Button>
                  )}
                  {b.status === "confirmed" && emailRemindersEnabled && (
                    <Button size="sm" variant="outline" onClick={() => sendReminder(b)} className="rounded-lg" title={canRemind ? "Send a reminder email" : "Pro feature"}>
                      <Mail className="h-4 w-4 mr-1" /> {b.reminder_sent_at ? "Resend reminder" : "Send reminder"}
                    </Button>
                  )}
                  {b.status === "confirmed" && (
                    <Button size="sm" variant="outline" onClick={() => updateStatus(b.id, "completed")} className="rounded-lg">Mark done</Button>
                  )}
                  {b.status === "pending" && b.customer_phone && (
                    <Button size="sm" variant="outline" onClick={() => { sendWhatsApp(b); updateStatus(b.id, "confirmed"); }} className="rounded-lg" title="Confirm via WhatsApp">
                      <MessageCircle className="h-4 w-4 mr-1" /> WhatsApp confirm
                    </Button>
                  )}
                  {b.status === "confirmed" && b.customer_phone && (
                    <Button size="sm" variant="outline" onClick={() => sendWhatsAppReminder(b)} className="rounded-lg" title="Send WhatsApp reminder">
                      <MessageCircle className="h-4 w-4 mr-1" /> WhatsApp reminder
                    </Button>
                  )}
                  {b.status !== "cancelled" && b.status !== "completed" && (
                    <Button size="sm" variant="ghost" onClick={() => updateStatus(b.id, "cancelled")} className="rounded-lg text-destructive">
                      <X className="h-4 w-4 mr-1" /> Cancel
                    </Button>
                  )}
                  {qrEnabled && !isLeadMeeting(b) && (
                    <Button size="sm" variant="ghost" onClick={() => setQrBooking(b)} className="rounded-lg" title="Show check-in QR">
                      <QrCode className="h-4 w-4" />
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setEditBooking(b)} className="rounded-lg" title="Edit booking">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteBooking(b.id)} className="rounded-lg">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}


      <EditBookingDialog booking={editBooking} services={services} onClose={() => setEditBooking(null)} onSaved={load} />

      <ManualBookingDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        services={services}
        onCreated={load}
      />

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


function ManualBookingDialog({
  open,
  onOpenChange,
  services,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  services: ServiceLite[];
  onCreated: () => void;
}) {
  const { user, businessId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceId, setServiceId] = useState<string>("none");
  const [staffId, setStaffId] = useState<string>("anyone");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState<string>("30");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<"pending" | "confirmed">("confirmed");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [clients, setClients] = useState<{ id: string; name: string; email: string | null; phone: string | null; client_code: string | null }[]>([]);
  const [clientId, setClientId] = useState<string>("new");
  const [clientSearch, setClientSearch] = useState("");
  const [locFilter, setLocFilter] = useState("all");
  const [catFilter, setCatFilter] = useState("all");
  const [allEmployees, setAllEmployees] = useState<{ id: string; name: string; is_active: boolean }[]>([]);
  const [locs, setLocs] = useState<{ id: string; name: string }[]>([]);
  const [cats, setCats] = useState<{ id: string; name: string; location_ids: string[] }[]>([]);
  const visibleCats = cats.filter((c) => locFilter === "all" || (c.location_ids ?? []).length === 0 || c.location_ids.includes(locFilter));
  const visibleServices = services.filter((s) =>
    (locFilter === "all" || s.location_id === locFilter) && (catFilter === "all" || s.category_id === catFilter));

  useEffect(() => {
    if (!open) return;
    setName(""); setEmail(""); setPhone(""); setServiceId("none"); setStaffId("anyone");
    setDate(""); setTime(""); setDuration("30"); setNotes(""); setStatus("confirmed");
    setImageFile(null); setClientId("new"); setClientSearch(""); setLocFilter("all"); setCatFilter("all");
    if (!bizId) return;
    void supabase.from("locations").select("id, name").eq("user_id", bizId).order("name").then(({ data }) => setLocs(data ?? []));
    void supabase.from("service_categories").select("id, name, location_ids").eq("user_id", bizId).order("sort_order").then(({ data }) => setCats((data ?? []) as typeof cats));
    void supabase.from("employees").select("id, name, is_active").eq("user_id", bizId).order("name").then(({ data }) => setAllEmployees((data ?? []) as typeof allEmployees));
    (async () => {
      const all: { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }[] = [];
      let from = 0;
      for (;;) {
        const { data } = await supabase
          .from("imported_clients")
          .select("id, name, email, phone, client_code")
          .eq("user_id", bizId)
          .order("client_seq", { ascending: true })
          .range(from, from + 999);
        if (!data || data.length === 0) break;
        all.push(...(data as typeof all));
        if (data.length < 1000) break;
        from += 1000;
      }
      setClients(all);
    })();
  }, [open, bizId]);

  const pickClient = (id: string) => {
    setClientId(id);
    if (id === "new") return;
    const c = clients.find((x) => x.id === id);
    if (!c) return;
    setName(c.name);
    setEmail(c.email ?? "");
    setPhone(c.phone ?? "");
  };

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      (c.name + " " + (c.email ?? "") + " " + (c.phone ?? "") + " " + (c.client_code ?? "")).toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);


  useEffect(() => {
    if (serviceId !== "none") {
      const s = services.find((x) => x.id === serviceId);
      if (s) setDuration(String(s.duration_minutes));
    }
  }, [serviceId, services]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!date || !time) {
      toast.error("Pick a date and time");
      return;
    }
    setSubmitting(true);
    let imageUrl: string | null = null;
    if (imageFile) {
      const ext = imageFile.name.split(".").pop() || "jpg";
      const path = `${user.id}/booking-images/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage.from("business-assets").upload(path, imageFile, { upsert: false });
      if (upErr) { setSubmitting(false); return toast.error(upErr.message); }
      imageUrl = supabase.storage.from("business-assets").getPublicUrl(path).data.publicUrl;
    }
    const startsAt = new Date(`${date}T${time}`);
    const svc = services.find((x) => x.id === serviceId);
    const staff = svc?.staff_members?.find((m) => m.id === staffId)
      ?? allEmployees.find((e) => e.id === staffId)
      ?? null;
    const { data: addedBooking, error } = await supabase.from("bookings").insert({
      user_id: bizId,
      client_ref: clientId === "new" ? null : clientId,
      customer_name: name,
      customer_email: email,
      customer_phone: phone || null,
      service_id: serviceId === "none" ? null : serviceId,
      starts_at: startsAt.toISOString(),
      duration_minutes: Math.max(5, Math.min(480, parseInt(duration) || 30)),
      notes: notes || null,
      status,
      image_url: imageUrl,
      staff_id: staff?.id ?? null,
      staff_name: staff?.name ?? null,
      location_id: svc?.location_id ?? (locFilter !== "all" ? locFilter : null),
    }).select("id").single();

    setSubmitting(false);
    if (error) return toast.error(error.message);
    if (addedBooking) {
      if (!isDemoDashboard()) void import("@/lib/team-booking-events.functions").then(({ sendTeamBookingEvent }) =>
        sendTeamBookingEvent({ data: { bookingId: addedBooking.id, kind: "created" } }).catch(() => {})
      );
    }
    toast.success("Booking added");
    onOpenChange(false);
    onCreated();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a booking</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label>Client</Label>
            <Select value={clientId} onValueChange={pickClient}>
              <SelectTrigger className="rounded-xl"><SelectValue placeholder="New customer" /></SelectTrigger>
              <SelectContent>
                <div className="p-1">
                  <Input
                    placeholder="Search clients…"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className="h-8 rounded-lg"
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                </div>
                <SelectItem value="new">New customer</SelectItem>
                {filteredClients.slice(0, 200).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}{c.client_code ? ` · ${c.client_code}` : ""}{c.phone ? ` · ${c.phone}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {clientId !== "new" && (
              <p className="text-xs text-muted-foreground">Details filled from this client's profile — the booking will be added to their history.</p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="mn">Customer name</Label>
              <Input id="mn" required value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="me">Email</Label>
              <Input id="me" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mp">Phone (optional)</Label>
            <Input id="mp" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl" />
          </div>
          <div className="rounded-xl border border-border p-3 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {locs.length > 1 && (
                <div className="space-y-2">
                  <Label>Location</Label>
                  <Select value={locFilter} onValueChange={(v) => { setLocFilter(v); setCatFilter("all"); setServiceId("none"); setStaffId("anyone"); }}>
                    <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All locations</SelectItem>
                      {locs.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {visibleCats.length > 0 && (
                <div className="space-y-2">
                  <Label>Category</Label>
                  <Select value={catFilter} onValueChange={(v) => { setCatFilter(v); setServiceId("none"); setStaffId("anyone"); }}>
                    <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All categories</SelectItem>
                      {visibleCats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Service</Label>
              <Select value={serviceId} onValueChange={(v) => { setServiceId(v); setStaffId("anyone"); }}>
                <SelectTrigger className="rounded-xl"><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No service</SelectItem>
                  {visibleServices.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name}{s.has_duration !== false ? ` (${s.duration_minutes} min)` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {visibleServices.length === 0 && <p className="text-[11px] text-muted-foreground">No services match these filters.</p>}
            </div>
          </div>
          {(() => {
            const svc = services.find((x) => x.id === serviceId);
            const svcStaff = (svc?.staff_members ?? []).filter((m) => m.is_active !== false);
            const options = svc && svcStaff.length > 0 ? svcStaff : allEmployees.filter((e) => e.is_active !== false);
            if (options.length === 0) return null;
            return (
              <div className="space-y-2">
                <Label>Employee (optional)</Label>
                <Select value={staffId} onValueChange={setStaffId}>
                  <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="anyone">No specific employee</SelectItem>
                    {options.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })()}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label htmlFor="md">Date</Label>
              <Input id="md" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl" />
            </div>

            <div className="space-y-2">
              <Label htmlFor="mt">Time</Label>
              <Input id="mt" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mdur">Minutes</Label>
              <Input id="mdur" type="number" min={5} max={480} required value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-xl" />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as "pending" | "confirmed")}>
              <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="confirmed">Confirmed</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mimg">Image (optional)</Label>
            <Input
              id="mimg"
              type="file"
              accept="image/*"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
              className="rounded-xl"
            />
            {imageFile && <p className="text-xs text-muted-foreground">Selected: {imageFile.name}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="mnotes">Notes (optional)</Label>
            <Textarea id="mnotes" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" rows={2} />
          </div>
          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting} className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90">
              {submitting ? "Adding..." : "Add booking"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    confirmed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    pending: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
    cancelled: "bg-destructive/15 text-destructive",
    completed: "bg-muted text-muted-foreground",
  };
  return <span className={`text-xs px-2 py-0.5 rounded-md capitalize ${styles[status] ?? styles.pending}`}>{status}</span>;
}


function EditBookingDialog({ booking, services, onClose, onSaved }: {
  booking: Booking | null;
  services: ServiceLite[];
  onClose: () => void;
  onSaved: () => void;
}) {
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
    const d = new Date(booking.starts_at);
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
    const staff = staffList.find((m) => m.id === staffId) ?? null;
    setSaving(true);
    const newStart = new Date(`${date}T${time}`).toISOString();
    const moved = new Date(booking.starts_at).getTime() !== new Date(newStart).getTime();
    const { error } = await supabase.from("bookings").update({
      ...(moved ? { reminder_sent_at: null, reminder_confirmed_at: null } : {}),
      customer_name: name,
      customer_email: email,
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
      if (!isDemoDashboard()) void import("@/lib/booking-emails.functions").then(({ sendBookingRescheduleConfirmation }) =>
        sendBookingRescheduleConfirmation({ data: { bookingId: booking.id } }).catch(() => {})
      );
    }
    if (!moved && booking.status !== "cancelled") {
      if (!isDemoDashboard()) void import("@/lib/team-booking-events.functions").then(({ sendTeamBookingEvent }) =>
        sendTeamBookingEvent({ data: { bookingId: booking.id, kind: "updated" } }).catch(() => {})
      );
    }
    toast.success(moved ? "Booking updated — customer emailed the new time" : "Booking updated");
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
            <div className="space-y-2"><Label>Email</Label><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-2">
              <Label>Service</Label>
              <Select value={serviceId} onValueChange={(v) => { if (!v) return; setServiceId(v); setStaffId("none"); const s = services.find((x) => x.id === v); if (s) setDuration(String(s.duration_minutes)); }}>
                <SelectTrigger className="rounded-xl"><SelectValue placeholder="Service" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No service</SelectItem>
                  {services.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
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
