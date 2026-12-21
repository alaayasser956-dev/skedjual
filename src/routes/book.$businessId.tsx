import { createFileRoute, useParams } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Calendar, CheckCircle2, Clock, Loader2, MapPin } from "lucide-react";
import { publicSupabase as supabase } from "@/lib/data-client";
import { isDemoBookingPage } from "@/lib/demo/demo-mode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShaderBackground } from "@/components/ShaderBackground";
import { format, addDays, startOfDay } from "date-fns";
import { TZDate } from "@date-fns/tz";
import { toast } from "sonner";
import { formatMoney } from "@/lib/currency";
import { generateDaySlots, peakLoad, nowIn, DEFAULT_TIMEZONE, DEFAULT_WORKING_HOURS, type BusyBlock, type WorkingHours } from "@/lib/availability";
import { BookingQRCode, encodeBookingQR } from "@/components/BookingQRCode";
import { BookingStage, BookingProgress } from "@/components/booking/BookingStage";
import { StudioTimetable } from "@/components/studio/StudioTimetable";
import { LeadForm } from "@/components/booking/LeadForm";
import { parseLeadQuestions, parsePageMode, type PublicLeadForm } from "@/lib/lead-form";
import { parseBookingTemplate, type BookingTemplate } from "@/lib/booking-templates";

/** Plain UTC ISO string (zoned dates would otherwise print with an offset). */
function utcIso(date: Date) {
  return new Date(date.getTime()).toISOString();
}

/** "Africa/Cairo" -> "Cairo time" for the note under the times. */
function timeZoneLabel(timeZone: string) {
  const city = timeZone.split("/").pop()?.replace(/_/g, " ");
  return city ? `${city} time` : timeZone;
}

export const Route = createFileRoute("/book/$businessId")({
  head: () => ({
    meta: [
      { title: "Book an appointment" },
      { name: "description", content: "Schedule your appointment in seconds." },
      { property: "og:title", content: "Book an appointment" },
      { property: "og:description", content: "Schedule your appointment in seconds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicBookingPage,
});

interface ServiceLocation {
  id: string;
  name: string;
  address?: string | null;
  maps_url?: string | null;
}

interface Service {
  id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  has_duration?: boolean;
  has_schedule?: boolean;
  has_time?: boolean;
  price_cents: number;
  slot_interval_minutes: number | null;
  slot_capacity: number | null;
  staff_members?: StaffMember[] | null;
  location_id?: string | null;
  category_id?: string | null;
  working_hours: WorkingHours;
}

interface ServiceCategory {
  id: string;
  name: string;
  description?: string | null;
  location_ids: string[];
  sort_order: number;
  location_sort?: Record<string, number> | null;
}


interface Profile {
  id: string;
  business_name: string | null;
  logo_url: string | null;
  currency: string;
  slug: string | null;
  slot_interval_minutes: number;
  slot_capacity: number;
  show_booking_codes: boolean;
  brand_color: string | null;
  email_branding_enabled: boolean;
  google_review_url: string | null;
  location_address: string | null;
  google_maps_url: string | null;
  booking_theme: "light" | "dark" | "system";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COUNTRY_CODES: { code: string; flag: string; name: string }[] = [
  { code: "+20", flag: "🇪🇬", name: "Egypt" },
  { code: "+1", flag: "🇺🇸", name: "USA / Canada" },
  { code: "+44", flag: "🇬🇧", name: "United Kingdom" },
  { code: "+61", flag: "🇦🇺", name: "Australia" },
  { code: "+91", flag: "🇮🇳", name: "India" },
  { code: "+971", flag: "🇦🇪", name: "UAE" },
  { code: "+966", flag: "🇸🇦", name: "Saudi Arabia" },
  { code: "+33", flag: "🇫🇷", name: "France" },
  { code: "+49", flag: "🇩🇪", name: "Germany" },
  { code: "+34", flag: "🇪🇸", name: "Spain" },
  { code: "+39", flag: "🇮🇹", name: "Italy" },
  { code: "+31", flag: "🇳🇱", name: "Netherlands" },
  { code: "+351", flag: "🇵🇹", name: "Portugal" },
  { code: "+353", flag: "🇮🇪", name: "Ireland" },
  { code: "+46", flag: "🇸🇪", name: "Sweden" },
  { code: "+47", flag: "🇳🇴", name: "Norway" },
  { code: "+45", flag: "🇩🇰", name: "Denmark" },
  { code: "+358", flag: "🇫🇮", name: "Finland" },
  { code: "+41", flag: "🇨🇭", name: "Switzerland" },
  { code: "+43", flag: "🇦🇹", name: "Austria" },
  { code: "+32", flag: "🇧🇪", name: "Belgium" },
  { code: "+30", flag: "🇬🇷", name: "Greece" },
  { code: "+90", flag: "🇹🇷", name: "Turkey" },
  { code: "+7", flag: "🇷🇺", name: "Russia" },
  { code: "+48", flag: "🇵🇱", name: "Poland" },
  { code: "+420", flag: "🇨🇿", name: "Czechia" },
  { code: "+972", flag: "🇮🇱", name: "Israel" },
  { code: "+962", flag: "🇯🇴", name: "Jordan" },
  { code: "+961", flag: "🇱🇧", name: "Lebanon" },
  { code: "+974", flag: "🇶🇦", name: "Qatar" },
  { code: "+965", flag: "🇰🇼", name: "Kuwait" },
  { code: "+973", flag: "🇧🇭", name: "Bahrain" },
  { code: "+968", flag: "🇴🇲", name: "Oman" },
  { code: "+212", flag: "🇲🇦", name: "Morocco" },
  { code: "+27", flag: "🇿🇦", name: "South Africa" },
  { code: "+234", flag: "🇳🇬", name: "Nigeria" },
  { code: "+254", flag: "🇰🇪", name: "Kenya" },
  { code: "+52", flag: "🇲🇽", name: "Mexico" },
  { code: "+55", flag: "🇧🇷", name: "Brazil" },
  { code: "+54", flag: "🇦🇷", name: "Argentina" },
  { code: "+56", flag: "🇨🇱", name: "Chile" },
  { code: "+57", flag: "🇨🇴", name: "Colombia" },
  { code: "+51", flag: "🇵🇪", name: "Peru" },
  { code: "+81", flag: "🇯🇵", name: "Japan" },
  { code: "+82", flag: "🇰🇷", name: "South Korea" },
  { code: "+86", flag: "🇨🇳", name: "China" },
  { code: "+852", flag: "🇭🇰", name: "Hong Kong" },
  { code: "+886", flag: "🇹🇼", name: "Taiwan" },
  { code: "+65", flag: "🇸🇬", name: "Singapore" },
  { code: "+60", flag: "🇲🇾", name: "Malaysia" },
  { code: "+66", flag: "🇹🇭", name: "Thailand" },
  { code: "+62", flag: "🇮🇩", name: "Indonesia" },
  { code: "+63", flag: "🇵🇭", name: "Philippines" },
  { code: "+84", flag: "🇻🇳", name: "Vietnam" },
  { code: "+92", flag: "🇵🇰", name: "Pakistan" },
  { code: "+880", flag: "🇧🇩", name: "Bangladesh" },
  { code: "+64", flag: "🇳🇿", name: "New Zealand" },
];

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';

interface StaffMember {
  id: string;
  name: string;
  email?: string | null;
  image_url?: string | null;
  has_own_schedule?: boolean;
  working_hours?: WorkingHours | null;
  is_active?: boolean;
}



function PublicBookingPage() {
  const { businessId } = useParams({ from: "/book/$businessId" });
  const [profile, setProfile] = useState<Profile | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [locations, setLocations] = useState<ServiceLocation[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);

  const [busyBlocks, setBusyBlocks] = useState<BusyBlock[]>([]);
  // Times follow the business's clock, not the visitor's phone.
  const [timeZone, setTimeZone] = useState(DEFAULT_TIMEZONE);
  const [busyVersion, setBusyVersion] = useState(0);
  const [dayCount, setDayCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<"location" | "category" | "service" | "staff" | "slot" | "details" | "done">("service");
  const [service, setService] = useState<Service | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<Date | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [countryCode, setCountryCode] = useState("+20");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [bookingCode, setBookingCode] = useState<string | null>(null);
  const [qrPayload, setQrPayload] = useState<string | null>(null);
  const [ticketUrl, setTicketUrl] = useState<string | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [confirmToken, setConfirmToken] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<ServiceLocation | null>(null);
  const [pageDark, setPageDark] = useState(false);
  const [template, setTemplate] = useState<BookingTemplate>("classic");
  const [studio, setStudio] = useState<{ cutoff: number; requirePackage: boolean } | null>(null);
  const [leadForm, setLeadForm] = useState<PublicLeadForm | null>(null);
  const [view, setView] = useState<"book" | "lead">("book");



  // Apply the business's chosen booking-page theme (independent of the dashboard theme)
  useEffect(() => {
    if (!profile) return;
    const root = document.documentElement;
    const previous = root.classList.contains("dark");
    // Booking pages are always plain black and white, whatever color palette the
    // viewer picked for their own dashboard on this device.
    const previousPalette = root.getAttribute("data-palette");
    root.setAttribute("data-palette", "graphite");
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark =
        profile.booking_theme === "dark" ||
        (profile.booking_theme === "system" && media.matches);
      root.classList.toggle("dark", dark);
      setPageDark(dark);
    };
    apply();
    media.addEventListener("change", apply);
    return () => {
      media.removeEventListener("change", apply);
      root.classList.toggle("dark", previous);
      if (previousPalette) root.setAttribute("data-palette", previousPalette);
      else root.removeAttribute("data-palette");
    };
  }, [profile?.booking_theme, profile]);

  useEffect(() => {
    (async () => {
      // Resolve by uuid or slug
      const rpc = UUID_RE.test(businessId)
        ? await supabase.rpc("get_business_by_id", { p_id: businessId })
        : await supabase.rpc("get_business_by_slug", { p_slug: businessId });
      const row = rpc.data?.[0];
      if (!row) {
        setProfile(null);
        setLoading(false);
        return;
      }
      const prof: Profile = {
        id: row.id,
        business_name: row.business_name,
        logo_url: row.logo_url,
        currency: row.currency,
        slug: row.slug,
        slot_interval_minutes: row.slot_interval_minutes ?? 30,
        slot_capacity: row.slot_capacity ?? 1,
        show_booking_codes: (row as { show_booking_codes?: boolean }).show_booking_codes ?? true,
        brand_color: (row as { brand_color?: string | null }).brand_color ?? null,
        email_branding_enabled: (row as { email_branding_enabled?: boolean }).email_branding_enabled ?? false,
        google_review_url: (row as { google_review_url?: string | null }).google_review_url ?? null,
        location_address: (row as { location_address?: string | null }).location_address ?? null,
        google_maps_url: (row as { google_maps_url?: string | null }).google_maps_url ?? null,
        booking_theme: (() => {
          const t = (row as { booking_theme?: string }).booking_theme;
          return t === "light" || t === "dark" ? t : "system";
        })(),
      };
      setProfile(prof);

      const [{ data: svcs, error: servicesError }, { data: locs, error: locationsError }, { data: cats, error: categoriesError }, tplResult] = await Promise.all([
        supabase.rpc("get_active_services_for_business", { p_business_id: prof.id }),
        supabase.rpc("get_locations_for_business", { p_business_id: prof.id }),
        supabase.rpc("get_booking_categories_for_business", { p_business_id: prof.id }),
        supabase.rpc("get_booking_template_for_business", { p_business_id: prof.id }),
      ]);
      const { data: tz } = await supabase.rpc("get_business_timezone", { p_business_id: prof.id });
      setTimeZone(typeof tz === "string" && tz ? tz : DEFAULT_TIMEZONE);
      setTemplate(parseBookingTemplate(tplResult.data));
      // Skedjual Studios businesses show a class timetable instead of the service flow.
      const { data: studioInfo } = await supabase.rpc("get_studio_public_info", { p_business_id: prof.id });
      const info = (studioInfo as unknown as Array<{ is_studio: boolean; cancel_cutoff_hours: number; require_package: boolean }> | null)?.[0];
      setStudio(info?.is_studio ? { cutoff: info.cancel_cutoff_hours ?? 0, requirePackage: !!info.require_package } : null);
      // Lead form (only returned when the platform admin enabled it for this business).
      const { data: leadRows } = await supabase.rpc("get_lead_form_for_business", { p_business_id: prof.id });
      const lf = (leadRows as unknown as Array<Record<string, unknown>> | null)?.[0];
      if (lf) {
        const parsedForm: PublicLeadForm = {
          page_mode: parsePageMode(lf.page_mode),
          title: String(lf.title ?? "Talk to our team"),
          intro: String(lf.intro ?? ""),
          submit_label: String(lf.submit_label ?? "Send request"),
          success_message: String(lf.success_message ?? ""),
          ask_phone: lf.ask_phone !== false,
          ask_meeting_time: lf.ask_meeting_time === true,
          questions: parseLeadQuestions(lf.questions),
        };
        setLeadForm(parsedForm.page_mode === "booking" ? null : parsedForm);
        setView(parsedForm.page_mode === "lead" ? "lead" : "book");
      } else {
        setLeadForm(null);
        setView("book");
      }
      if (servicesError || locationsError || categoriesError) {
        toast.error("We couldn't load the booking options. Please refresh and try again.");
      }
      const list = ((svcs ?? []) as unknown as Service[]).map((s) => ({
        ...s,
        staff_members: (Array.isArray(s.staff_members) ? s.staff_members : []).filter((member) => member.is_active !== false),
      }));
      const locList = ((locs ?? []) as unknown as ServiceLocation[]).filter((l) =>
        list.some((s) => s.location_id === l.id),
      );
      setServices(list);
      setLocations(locList);
      setCategories(((cats ?? []) as ServiceCategory[]).map((c) => ({ ...c, location_ids: c.location_ids ?? [] })));
      const hasServiceCategories = list.some((s) => !!s.category_id);
      setStep(locList.length > 0 ? "location" : hasServiceCategories ? "category" : "service");

      setLoading(false);


    })();
  }, [businessId]);

  // Load the times already taken on the chosen day (business time zone)
  useEffect(() => {
    if (!profile) return;
    const from = startOfDay(addDays(nowIn(timeZone), day));
    const to = startOfDay(addDays(nowIn(timeZone), day + 1));
    let stale = false;
    supabase
      .rpc("get_busy_blocks", {
        p_business_id: profile.id,
        p_from: utcIso(from),
        p_to: utcIso(to),
      })
      .then(({ data }) => {
        if (!stale) setBusyBlocks((data ?? []) as unknown as BusyBlock[]);
      });
    return () => { stale = true; };
  }, [profile, day, step, timeZone, busyVersion]);

  // Date-only services: count this service's bookings for the whole day
  useEffect(() => {
    if (!profile || !service || service.has_time !== false) return;
    const from = startOfDay(addDays(nowIn(timeZone), day));
    const to = startOfDay(addDays(nowIn(timeZone), day + 1));
    supabase
      .rpc("get_service_day_count", { p_business_id: profile.id, p_service_id: service.id, p_from: utcIso(from), p_to: utcIso(to) })
      .then(({ data }) => setDayCount(Number(data ?? 0)));
  }, [profile, service, day, step, timeZone, busyVersion]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!service || !slot || !profile) return;

    // Validate phone: country code chosen from picker, local number required.
    const localDigits = phone.replace(/\D/g, "");
    if (localDigits.length < 5 || localDigits.length > 15) {
      toast.error("Please enter a valid phone number.");
      return;
    }
    const normalizedPhone = `${countryCode}${localDigits}`;

    setSubmitting(true);

    const noSchedule = service.has_schedule === false;
    // The database checks the slot is still free when the booking is saved.

    // Generate the row identifiers client-side so we don't need a SELECT-back
    // (anon doesn't have a SELECT policy on bookings).
    const bookingId = crypto.randomUUID();
    const confirmationToken = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "BK-";
    for (let i = 0; i < 5; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];

    const { error } = await supabase.from("bookings").insert({
      id: bookingId,
      user_id: profile.id,
      service_id: service.id,
      customer_name: name,
      customer_email: email,
      customer_phone: normalizedPhone,
      starts_at: utcIso(noSchedule ? new Date() : slot),
      duration_minutes: service.duration_minutes,
      notes: notes || null,
      status: "pending",
      booking_code: code,
      confirmation_token: confirmationToken,
      staff_id: selectedStaff?.id ?? null,
      staff_name: selectedStaff?.name ?? null,
      location_id: selectedLocation?.id ?? null,
      location_name: selectedLocation?.name ?? null,
      location_address: selectedLocation?.address || selectedLocation?.maps_url || null,


    });

    setSubmitting(false);
    if (error) {
      if (error.message.includes("SLOT_FULL")) {
        toast.error(error.message.replace(/^SLOT_FULL:\s*/, ""));
        setBusyVersion((v) => v + 1);
        setStep("slot");
        return;
      }
      return toast.error(error.message);
    }
    setBookingCode(code);
    setBookingId(bookingId);
    setConfirmToken(confirmationToken);
    setCancelled(false);
    setQrPayload(encodeBookingQR(bookingId, confirmationToken));
    // The demo's sample bookings live only in this browser, so the real ticket page can't open them.
    setTicketUrl(isDemoBookingPage() ? null : `${window.location.origin}/ticket?b=${bookingId}&t=${confirmationToken}`);
    setStep("done");
    // Fire-and-forget confirmation email (don't block UI)
    if (!isDemoBookingPage()) void import("@/lib/booking-emails.functions").then(({ sendBookingConfirmation }) =>
      sendBookingConfirmation({ data: { bookingId, confirmationToken } }).catch(() => {})
    );
  };


  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center">
          <h1 className="text-2xl font-semibold">Business not found</h1>
          <p className="text-muted-foreground mt-2">This booking link doesn't exist.</p>
        </div>
      </div>
    );
  }

  const visitorTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const businessName = profile.business_name || "Book an appointment";
  const capacity = service?.slot_capacity ?? profile.slot_capacity;
  const interval = service?.slot_interval_minutes ?? profile.slot_interval_minutes;
  const effectiveHours: WorkingHours =
    (selectedStaff?.has_own_schedule && selectedStaff.working_hours) || service?.working_hours || DEFAULT_WORKING_HOURS;

  const slotsForDay = service
    ? generateDaySlots(
        addDays(startOfDay(nowIn(timeZone)), day),
        effectiveHours,
        interval,
        service.duration_minutes,
        timeZone,
      )
    : [];

  const allLocations = locations;
  const hasLocations = allLocations.length > 0;
  const visibleServices = selectedLocation
    ? services.filter((s) => s.location_id === selectedLocation.id)
    : hasLocations
      ? services.filter((s) => !s.location_id)
      : services;
  const visibleCategories = categories
    .filter((category) => visibleServices.some((candidate) => candidate.category_id === category.id))
    .map((category, index) => ({ category, index }))
    .sort((a, b) => {
      const key = selectedLocation?.id;
      const av = key ? a.category.location_sort?.[key] : undefined;
      const bv = key ? b.category.location_sort?.[key] : undefined;
      return (av ?? 100000 + a.index) - (bv ?? 100000 + b.index);
    })
    .map(({ category }) => category);
  const hasUncategorisedServices = visibleServices.some((candidate) => !candidate.category_id);
  const servicesForSelectedCategory = selectedCategoryId === "uncategorised"
    ? visibleServices.filter((candidate) => !candidate.category_id)
    : selectedCategoryId
      ? visibleServices.filter((candidate) => candidate.category_id === selectedCategoryId)
      : visibleServices;

  // First day in the 14-day window that is open and, for timed services, still has a start time
  // left (so late in the day the page opens on tomorrow instead of an empty today).
  const firstAvailableDay = (hours: WorkingHours, svc: Service) => {
    for (let offset = 0; offset < 14; offset += 1) {
      const date = addDays(startOfDay(nowIn(timeZone)), offset);
      if (!hours[date.getDay().toString()]?.enabled) continue;
      if (svc.has_time === false) return offset;
      const slots = generateDaySlots(
        date,
        hours,
        svc.slot_interval_minutes ?? profile.slot_interval_minutes,
        svc.duration_minutes,
        timeZone,
      );
      if (slots.length > 0) return offset;
    }
    return 0;
  };





  const showLead = !!leadForm && view === "lead";

  return (
    <div
      className="booking-tpl relative min-h-screen pt-12 pb-20 px-4"
      data-tpl={template}
    >
      {template === "classic" && <ShaderBackground forceDark={pageDark} palette="graphite" />}
      <div className="tpl-content relative max-w-2xl mx-auto">


        <div className="tpl-header text-center mb-8">
          {profile.logo_url ? (
            <img src={profile.logo_url} alt={businessName} className="inline-block h-16 w-16 rounded-2xl object-cover shadow-glow mb-4" />
          ) : (
            <div className="inline-flex h-12 w-12 rounded-2xl bg-gradient-primary items-center justify-center shadow-glow mb-4">
              <Calendar className="h-6 w-6 text-primary-foreground" />
            </div>
          )}
          <h1 className="text-3xl font-semibold tracking-tight">{businessName}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{showLead ? "Leave your details and our team will get in touch." : studio ? "Pick a class to book your spot." : "Pick a service, then a time."}</p>
        </div>

        {leadForm?.page_mode === "both" && (
          <div role="tablist" aria-label="Choose what you'd like to do" className="glass rounded-2xl p-1 mb-6 grid grid-cols-2 gap-1">
            {(["book", "lead"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`rounded-xl h-10 text-sm font-medium transition-colors ${view === v ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {v === "book" ? (studio ? "Book a class" : "Book an appointment") : leadForm.title}
              </button>
            ))}
          </div>
        )}

        {showLead && leadForm ? (
          <LeadForm businessId={profile.id} form={leadForm} services={services} locations={locations} capacity={profile.slot_capacity} interval={profile.slot_interval_minutes} />
        ) : studio ? (
          <StudioTimetable businessId={profile.id} showCodes={profile.show_booking_codes} requirePackage={studio.requirePackage} cancelCutoffHours={studio.cutoff} />
        ) : (<>
        <BookingProgress
          step={step}
          hasLocations={hasLocations}
          hasCategories={visibleCategories.length > 0 || hasUncategorisedServices}
          hasStaff={(service?.staff_members ?? []).length > 0 || step === "staff"}
          hasSchedule={service ? service.has_schedule !== false : true}
        />

        <BookingStage template={template} step={step}>
        {step === "done" ? (
          <div className="glass-strong rounded-2xl p-8 text-center">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
            <h2 className="text-2xl font-semibold">Booking received!</h2>
            <p className="text-muted-foreground mt-2">
              We sent a confirmation to <span className="text-foreground">{email}</span>. {businessName} will confirm your appointment shortly.
            </p>
            {slot && service && (
              <div className="mt-6 glass rounded-xl p-4 text-left space-y-1">
                <p className="text-sm"><span className="text-muted-foreground">Service:</span> {service.name}</p>
                {service.has_schedule !== false && <p className="text-sm"><span className="text-muted-foreground">When:</span> {format(slot, service.has_time === false ? "EEE, MMM d" : "EEE, MMM d · h:mm a")}</p>}
                {selectedLocation && (
                  <p className="text-sm"><span className="text-muted-foreground">Location:</span> {selectedLocation.name}{selectedLocation.address ? ` — ${selectedLocation.address}` : ""}</p>
                )}

                {profile.show_booking_codes && bookingCode && (
                  <p className="text-sm"><span className="text-muted-foreground">Reference:</span> <span className="font-mono font-medium">{bookingCode}</span></p>
                )}
              </div>
            )}
            {qrPayload && (
              <div className="mt-6 glass rounded-xl p-4 flex flex-col items-center">
                <div className="rounded-xl bg-white p-3">
                  <BookingQRCode value={qrPayload} size={200} />
                </div>
                <p className="text-xs text-muted-foreground mt-3">Show this QR code on arrival to check in.</p>
              </div>
            )}
            {(selectedLocation?.maps_url || selectedLocation?.address || profile.google_maps_url || profile.location_address) && (
              <a
                href={
                  selectedLocation?.maps_url ||
                  (selectedLocation?.address
                    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedLocation.address)}`
                    : profile.google_maps_url ||
                      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(profile.location_address || "")}`)
                }

                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center justify-center gap-2 w-full rounded-xl bg-secondary/60 hover:bg-secondary h-11 px-4 text-sm font-medium transition-colors"
              >
                <MapPin className="h-4 w-4" /> Open in Google Maps
              </a>
            )}
            {ticketUrl && (
              <a
                href={ticketUrl}
                className="mt-3 inline-flex items-center justify-center gap-2 w-full rounded-xl border border-border hover:bg-secondary/40 h-11 px-4 text-sm font-medium transition-colors"
              >
                View ticket
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setService(null);
                setSelectedCategoryId(null);
                setSelectedStaff(null);
                setSlot(null);
                setName("");
                setEmail("");
                setPhone("");
                setNotes("");
                setBookingCode(null);
                setQrPayload(null);
                setTicketUrl(null);
                setBookingId(null);
                setConfirmToken(null);
                setCancelled(false);
                setStep(hasLocations ? "location" : visibleCategories.length > 0 ? "category" : "service");
              }}
              className="mt-3 inline-flex items-center justify-center gap-2 w-full rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90 h-11 px-4 text-sm font-medium transition-colors"
            >
              Book another appointment
            </button>
            {bookingId && confirmToken && !cancelled && (
              <button
                type="button"
                disabled={cancelling}
                onClick={async () => {
                  if (!confirm("Cancel this booking? This cannot be undone.")) return;
                  setCancelling(true);
                  try {
                    const res = await fetch("/api/public/bookings/cancel", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ bookingId, token: confirmToken }),
                    });
                    const json = await res.json();
                    if (json.ok) {
                      setCancelled(true);
                      toast.success("Booking cancelled.");
                    } else {
                      toast.error(json.error === "too_late" ? "This booking has already started." : "Couldn't cancel — try again.");
                    }
                  } catch {
                    toast.error("Network error. Try again.");
                  } finally {
                    setCancelling(false);
                  }
                }}
                className="mt-3 inline-flex items-center justify-center gap-2 w-full rounded-xl border border-destructive/40 text-destructive hover:bg-destructive/10 h-11 px-4 text-sm font-medium transition-colors disabled:opacity-50"
              >
                {cancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cancel booking"}
              </button>
            )}
            {cancelled && (
              <p className="mt-3 text-sm text-muted-foreground">This booking has been cancelled.</p>
            )}
          </div>
        ) : services.length === 0 ? (
          <div className="glass-strong rounded-2xl p-8 text-center">
            <p className="font-medium">No services available yet</p>
            <p className="text-muted-foreground text-sm mt-1">Please check back later.</p>
          </div>
        ) : step === "location" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground text-center">Choose a location to continue.</p>
            {allLocations.map((l) => (
              <button
                key={`${l.name}|${l.address ?? ""}`}
                onClick={() => {
                  setSelectedLocation(l);
                  setService(null);
                  setSelectedCategoryId(null);
                  setSelectedStaff(null);
                  const locationServices = services.filter((candidate) => candidate.location_id === l.id);
                  setStep(locationServices.some((candidate) => !!candidate.category_id) ? "category" : "service");
                }}
                className="w-full text-left glass-strong rounded-2xl p-5 hover:ring-glow transition-all"
              >
                <h3 className="font-semibold flex items-center gap-2"><MapPin className="h-4 w-4" /> {l.name}</h3>
                {l.address && <p className="text-sm text-muted-foreground mt-1">{l.address}</p>}
              </button>
            ))}
          </div>
        ) : step === "category" ? (
          <div className="space-y-3">
            {hasLocations && (
              <div className="flex items-center justify-between">
                <button onClick={() => { setSelectedLocation(null); setStep("location"); }} className="text-sm text-muted-foreground hover:text-foreground">← Locations</button>
                {selectedLocation && <p className="text-sm font-medium">{selectedLocation.name}</p>}
              </div>
            )}
            <p className="text-sm text-muted-foreground text-center">Choose a category.</p>
            {visibleCategories.map((category) => (
              <button
                key={category.id}
                onClick={() => { setSelectedCategoryId(category.id); setStep("service"); }}
                className="w-full text-left glass-strong rounded-2xl p-5 hover:ring-glow transition-all"
              >
                <h3 className="font-semibold">{category.name}</h3>
                {category.description && <p className="text-sm text-muted-foreground mt-1">{category.description}</p>}
              </button>
            ))}
            {hasUncategorisedServices && (
              <button
                onClick={() => { setSelectedCategoryId("uncategorised"); setStep("service"); }}
                className="w-full text-left glass-strong rounded-2xl p-5 hover:ring-glow transition-all"
              >
                <h3 className="font-semibold">Other services</h3>
              </button>
            )}
          </div>
        ) : step === "service" ? (
          <div className="space-y-3">
            {(hasLocations || visibleCategories.length > 0) && (
              <div className="flex items-center justify-between">
                <button
                  onClick={() => {
                    if (visibleCategories.length > 0 || hasUncategorisedServices) setStep("category");
                    else { setSelectedLocation(null); setStep("location"); }
                  }}
                  className="text-sm text-muted-foreground hover:text-foreground"
                >← {visibleCategories.length > 0 || hasUncategorisedServices ? "Categories" : "Locations"}</button>
                <p className="text-sm font-medium">
                  {categories.find((category) => category.id === selectedCategoryId)?.name ?? (selectedCategoryId === "uncategorised" ? "Other services" : selectedLocation?.name)}
                </p>
              </div>
            )}
            {servicesForSelectedCategory.length === 0 && (
              <div className="glass-strong rounded-2xl p-8 text-center">
                <p className="font-medium">No services at this location yet</p>
                <p className="text-muted-foreground text-sm mt-1">Pick another location.</p>
              </div>
            )}
            {servicesForSelectedCategory.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  setService(s);
                  setSelectedStaff(null);
                  const staff = (s.staff_members ?? []) as StaffMember[];
                  setDay(firstAvailableDay(s.working_hours ?? DEFAULT_WORKING_HOURS, s));
                  setSlot(s.has_schedule === false ? new Date() : null);
                  setStep(staff.length > 0 ? "staff" : s.has_schedule === false ? "details" : "slot");
                }}
                className="w-full text-left glass-strong rounded-2xl p-5 hover:ring-glow transition-all"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{s.name}</h3>
                    {s.description && <p className="text-sm text-muted-foreground mt-1">{s.description}</p>}
                    <p className="text-sm mt-2 flex items-center gap-3 text-muted-foreground">
                      {s.has_duration !== false && <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {s.duration_minutes} min</span>}
                      {s.price_cents > 0 && <span className="text-foreground font-medium">{formatMoney(s.price_cents, profile.currency)}</span>}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>

        ) : step === "staff" && service ? (
          <div className="glass-strong rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => setStep("service")} className="text-sm text-muted-foreground hover:text-foreground">← Back</button>
              <p className="text-sm font-medium">{service.name}</p>
            </div>
            <p className="text-sm text-muted-foreground mb-3">Choose who you'd like to book with:</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(service.staff_members ?? []).map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    const staffHours = m.has_own_schedule && m.working_hours ? m.working_hours : service.working_hours;
                    setSelectedStaff(m);
                    setDay(firstAvailableDay(staffHours ?? DEFAULT_WORKING_HOURS, service));
                    setSlot(service.has_schedule === false ? new Date() : null);
                    setStep(service.has_schedule === false ? "details" : "slot");
                  }}
                  className="flex flex-col items-center gap-2 glass rounded-xl p-3 hover:ring-glow transition-all"
                >
                  {m.image_url ? (
                    <img src={m.image_url} alt={m.name} className="h-16 w-16 rounded-full object-cover" />
                  ) : (
                    <div className="h-16 w-16 rounded-full bg-gradient-primary flex items-center justify-center text-primary-foreground font-semibold">
                      {m.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="text-sm font-medium text-center">{m.name}</span>
                </button>
              ))}
            </div>

          </div>
        ) : step === "slot" && service ? (
          <div className="glass-strong rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => setStep((service.staff_members ?? []).length > 0 ? "staff" : "service")}
                className="text-sm text-muted-foreground hover:text-foreground"
              >← Back</button>
              <p className="text-sm font-medium">
                {service.name}
                {selectedStaff && <span className="text-muted-foreground"> · {selectedStaff.name}</span>}
              </p>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-3 -mx-1 px-1">
              {Array.from({ length: 14 }, (_, i) => {
                const d = addDays(startOfDay(nowIn(timeZone)), i);
                const active = day === i;
                const dowCfg = effectiveHours[d.getDay().toString()];
                const closed = !dowCfg?.enabled;
                return (
                  <button
                    key={i}
                    onClick={() => setDay(i)}
                    disabled={closed}
                    className={`shrink-0 w-16 py-2 rounded-xl text-center transition-colors border ${
                      active
                        ? "bg-gradient-primary text-primary-foreground border-transparent shadow-glow"
                        : closed
                        ? "bg-secondary/30 border-transparent text-muted-foreground/50 cursor-not-allowed line-through"
                        : "bg-secondary/40 border-transparent hover:bg-secondary/70 text-foreground/80"
                    }`}

                  >
                    <div className="text-xs opacity-80">{format(d, "EEE")}</div>
                    <div className="font-semibold">{format(d, "d")}</div>
                  </button>
                );
              })}
            </div>

            {service.has_time === false ? (() => {
              const d = addDays(startOfDay(nowIn(timeZone)), day);
              const open = !!effectiveHours[d.getDay().toString()]?.enabled;
              const noon = new TZDate(d.getTime(), timeZone); noon.setHours(12, 0, 0, 0);
              const full = dayCount >= capacity;
              return (
                <div className="mt-4 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">{format(d, "EEEE, MMMM d")}</p>
                  <Button
                    disabled={!open || full}
                    onClick={() => { setSlot(noon); setStep("details"); }}
                    className="rounded-xl bg-gradient-primary text-primary-foreground hover:opacity-90"
                  >
                    {!open ? "Closed on this day" : full ? "Fully booked" : "Continue with this date"}
                  </Button>
                </div>
              );
            })() : (<>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-4">
              {slotsForDay.map((s) => {
                const taken = peakLoad(busyBlocks, selectedStaff?.id ?? null, s, new Date(s.getTime() + Math.max(service.duration_minutes || 1, 1) * 60_000));
                const full = taken >= capacity;
                return (
                  <button
                    key={s.toISOString()}
                    onClick={() => { if (!full) { setSlot(s); setStep("details"); } }}
                    disabled={full}
                    className={`py-2.5 rounded-lg text-sm transition-colors border ${
                      full
                        ? "bg-secondary/30 border-transparent text-muted-foreground/60 line-through cursor-not-allowed"
                        : "bg-secondary/40 border-transparent hover:bg-secondary/80 hover:border-border text-foreground/80 hover:text-foreground"
                    }`}
                    title={full ? "Fully booked" : undefined}
                  >
                    {format(s, "h:mm a")}
                  </button>
                );
              })}
            </div>
            {slotsForDay.length > 0 && visitorTimeZone !== timeZone && (
              <p className="mt-3 text-xs text-center text-muted-foreground">
                Times are shown in the business's local time ({timeZoneLabel(timeZone)}).
              </p>
            )}
            {slotsForDay.length === 0 && (
              <p className="text-sm text-center text-muted-foreground py-8">
                {effectiveHours[addDays(startOfDay(nowIn(timeZone)), day).getDay().toString()]?.enabled
                  ? "No times available on this day."
                  : "Closed on this day. Pick another date."}
              </p>
            )}
            </>)}
          </div>
        ) : step === "details" && service && slot ? (
          <form onSubmit={submit} className="glass-strong rounded-2xl p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between mb-2">
              <button type="button" onClick={() => setStep(service.has_schedule !== false ? "slot" : (service.staff_members ?? []).length > 0 ? "staff" : "service")} className="text-sm text-muted-foreground hover:text-foreground">← Back</button>
              <p className="text-sm">{service.has_schedule === false ? service.name : format(slot, service.has_time === false ? "EEE, MMM d" : "EEE, MMM d · h:mm a")}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cn">Your name</Label>
              <Input id="cn" required value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ce">Email</Label>
              <Input id="ce" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cp">Phone</Label>
              <div className="flex gap-2">
                <Select value={countryCode} onValueChange={setCountryCode}>
                  <SelectTrigger className="rounded-xl w-[120px] shrink-0 [&>span]:line-clamp-none">
                    <SelectValue>
                      {(() => {
                        const c = COUNTRY_CODES.find((x) => x.code === countryCode);
                        return c ? (
                          <span className="flex items-center gap-1.5">
                            <span className="text-lg leading-none" style={{ fontFamily: EMOJI_FONT }}>{c.flag}</span>
                            <span className="font-medium">{c.code}</span>
                          </span>
                        ) : countryCode;
                      })()}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {COUNTRY_CODES.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        <span className="flex items-center gap-2">
                          <span className="text-lg leading-none" style={{ fontFamily: EMOJI_FONT }}>{c.flag}</span>
                          <span className="font-medium w-12">{c.code}</span>
                          <span className="text-muted-foreground text-sm">{c.name}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  id="cp"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="rounded-xl flex-1"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cnotes">Notes (optional)</Label>
              <Textarea id="cnotes" value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-xl" rows={3} />
            </div>
            <Button type="submit" disabled={submitting} className="w-full rounded-xl bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90 h-11">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm booking"}
            </Button>

          </form>
        ) : null}
        </BookingStage>
        </>)}
      </div>
    </div>
  );
}
