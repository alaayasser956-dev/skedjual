import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Upload, Image as ImageIcon, Sun, Moon, Globe, Link2, Hash, Bell, Palette, Laptop, LayoutTemplate, Clock } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { useTheme } from "@/lib/theme-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CURRENCIES } from "@/lib/currency";
import { DEFAULT_TIMEZONE } from "@/lib/availability";
import { BookingTemplatePicker } from "@/components/booking/BookingTemplatePicker";
import { parseBookingTemplate, type BookingTemplate } from "@/lib/booking-templates";

import { toast } from "sonner";
import { ChangePassword } from "@/components/ChangePassword";
import { StudioSettings } from "@/components/studio/StudioSettings";
import { PeopleManager } from "@/components/people/PeopleManager";

/** Every time zone the browser knows, with the business's current one always included. */
function timeZoneOptions(current: string): string[] {
  let zones: string[] = [];
  try {
    zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    zones = [];
  }
  if (zones.length === 0) zones = [DEFAULT_TIMEZONE, "UTC"];
  return zones.includes(current) ? zones : [current, ...zones];
}

/** "Africa/Cairo" -> "Cairo (Africa) · GMT+2" */
function timeZoneOptionLabel(timeZone: string): string {
  const parts = timeZone.split("/");
  const city = (parts.pop() ?? timeZone).replace(/_/g, " ");
  const region = parts.join(" / ").replace(/_/g, " ");
  let offset = "";
  try {
    offset = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  } catch {
    offset = "";
  }
  return [region ? `${city} (${region})` : city, offset].filter(Boolean).join(" · ");
}

const SETTINGS_TABS = [
  { id: "business", label: "Business" },
  { id: "bookings", label: "Bookings" },
  { id: "appearance", label: "Appearance" },
  { id: "studio", label: "Studio" },
  { id: "team", label: "People" },
  { id: "password", label: "Password" },
] as const;

export const Route = createFileRoute("/dashboard/settings")({
  component: SettingsPage,
  head: () => ({
    meta: [
      { title: "Settings | SKEDJUAL" },
      { name: "description", content: "Manage your SKEDJUAL business, booking, team, and appearance settings." },
      { property: "og:title", content: "Settings | SKEDJUAL" },
      { property: "og:description", content: "Manage your SKEDJUAL business, booking, team, and appearance settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type BookingTheme = "light" | "dark" | "system";


const BOOKING_THEMES: { id: BookingTheme; label: string; hint: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", hint: "Bright and clean", icon: Sun },
  { id: "dark", label: "Dark", hint: "Sleek and low-glare", icon: Moon },
  { id: "system", label: "Match device", hint: "Follows the visitor's phone", icon: Laptop },
];





function SettingsPage() {
  const [tab, setTab] = useState<(typeof SETTINGS_TABS)[number]["id"]>("business");
  const { user, profile, refreshProfile, businessId, isStudio } = useAuth();
  // A studio has its people on the Team page, and its rooms, locations and rules here.
  const tabs = SETTINGS_TABS.filter((t) => t.id !== (isStudio ? "team" : "studio"));
  const bizId = businessId ?? user?.id ?? "";
  const { theme, setTheme } = useTheme();

  const [businessName, setBusinessName] = useState("");
  const [fullName, setFullName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [timeZone, setTimeZone] = useState(DEFAULT_TIMEZONE);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [existingSlug, setExistingSlug] = useState("");
  const [showBookingCodes, setShowBookingCodes] = useState(true);
  // Locations (address + Google Maps link) live per branch in the Services tab

  // google reviews removed

  const [reminderHoursBefore, setReminderHoursBefore] = useState<number>(12);
  const [emailRemindersEnabled, setEmailRemindersEnabled] = useState<boolean>(true);
  const [bookingTheme, setBookingTheme] = useState<BookingTheme>("system");
  const [bookingTemplate, setBookingTemplate] = useState<BookingTemplate>("classic");
  // The platform admin can switch reminders off for the whole account; the choice here then has no effect.
  const remindersAllowed = profile?.features?.email_reminders_enabled !== false;
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Hydrate the form from the profile only once per account. The profile object
  // is re-created on every auth refresh / tab focus; re-running this on each new
  // object would silently reset in-progress edits.
  const hydratedFor = useRef<string | null>(null);
  // Tracks the currency we last read from / wrote to the database, so a later
  // profile refresh never flips the picker back to a stale or empty value.
  const currencyBaseline = useRef<string | null>(null);
  useEffect(() => {
    if (!profile) return;

    // Currency is synced independently: adopt the stored value only when it is
    // a real, known code AND it actually changed since our last known value.
    const stored = (profile.currency ?? "").trim().toUpperCase();
    const known = CURRENCIES.some((c) => c.code === stored);
    if (known && stored !== currencyBaseline.current) {
      currencyBaseline.current = stored;
      setCurrency(stored);
    } else if (!known && currencyBaseline.current === null) {
      currencyBaseline.current = "USD";
      setCurrency("USD");
    }

    if (hydratedFor.current === profile.id) return;
    hydratedFor.current = profile.id;
    setBusinessName(profile.business_name ?? "");
    setFullName(profile.full_name ?? "");
    setTimeZone(profile.timezone?.trim() || DEFAULT_TIMEZONE);
    setLogoUrl(profile.logo_url);
    setExistingSlug(profile.slug ?? "");
    setShowBookingCodes(profile.show_booking_codes ?? true);
    const p = profile as unknown as { reminder_hours_before?: number; booking_theme?: string; booking_template?: string };
    setBookingTemplate(parseBookingTemplate(p.booking_template));
    setReminderHoursBefore(typeof p.reminder_hours_before === "number" ? p.reminder_hours_before : 12);
    setBookingTheme(
      p.booking_theme === "light" || p.booking_theme === "dark" || p.booking_theme === "system"
        ? p.booking_theme
        : "system",
    );

    setEmailRemindersEnabled(profile.features?.reminders_off_by_owner !== true);
  }, [profile]);


  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Logo must be under 2MB");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"].includes(file.type)) {
      toast.error("Please use a PNG, JPG, WebP, GIF or SVG image");
      e.target.value = "";
      return;
    }
    setUploading(true);
    const ext = file.name.split(".").pop() ?? "png";
    const path = `${user.id}/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("business-assets").upload(path, file, {
      cacheControl: "3600",
      upsert: true,
    });
    if (error) { setUploading(false); return toast.error(error.message); }
    const { data: pub } = supabase.storage.from("business-assets").getPublicUrl(path);
    setLogoUrl(pub.publicUrl);
    // Save the logo right away so it isn't lost if the page is left without
    // pressing "Save changes".
    const { error: saveError } = await supabase
      .from("profiles")
      .update({ logo_url: pub.publicUrl } as never)
      .eq("id", bizId);
    setUploading(false);
    if (saveError) return toast.error(`Logo uploaded but not saved: ${saveError.message}`);
    toast.success("Logo updated");
    await refreshProfile();
  };

  // The booking link always follows the business name automatically.
  const normalizedSlug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/(^-|-$)/g, "");

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (normalizedSlug && !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(normalizedSlug)) {
      return toast.error("Business name must be 3-40 usable characters (letters, numbers) to build your booking link.");
    }
    setSaving(true);
    const chosenCurrency = CURRENCIES.some((c) => c.code === currency)
      ? currency
      : currencyBaseline.current ?? "USD";
    const { error } = await supabase
      .from("profiles")
      .update({
        business_name: businessName || null,
        full_name: fullName || null,
        currency: chosenCurrency,
        timezone: timeZone,
        logo_url: logoUrl,
        slug: normalizedSlug || null,
        show_booking_codes: showBookingCodes,
        reminder_hours_before: reminderHoursBefore,
        booking_theme: bookingTheme,
        booking_template: bookingTemplate,
        features: { ...(profile?.features ?? {}), reminders_off_by_owner: !emailRemindersEnabled },
      } as never)
      .eq("id", bizId);
    setSaving(false);
    if (error) {
      if (error.message.toLowerCase().includes("duplicate")) {
        return toast.error("Another business already uses that name for a booking link. Add something unique to your business name.");
      }
      return toast.error(error.message);
    }
    currencyBaseline.current = chosenCurrency;
    setCurrency(chosenCurrency);
    toast.success("Settings saved");
    await refreshProfile();
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const bookingUrl = `${origin}/book/${normalizedSlug || existingSlug || bizId}`;

  return (
    <div className="mx-auto w-full max-w-6xl pb-10">
      <div className="mb-7 md:mb-9">
        <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">{isStudio ? "Your business, booking page and studio rules." : "Manage your business, bookings, appearance, people, and password."}</p>
      </div>

      <div role="tablist" aria-label="Settings" className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors ${tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "studio" ? (
        <StudioSettings />
      ) : tab === "team" ? (
        <PeopleManager />
      ) : tab === "password" ? (
        <ChangePassword />
      ) : (
      <form onSubmit={save} className="space-y-6">
        {tab === "business" && (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border bg-secondary/30 px-5 py-4 md:px-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Business information</h2>
          </div>
          <div className="divide-y divide-border px-5 md:px-6">
            <div className="grid gap-5 py-6 md:grid-cols-[180px_minmax(0,1fr)] md:gap-8">
              <div>
                <p className="text-sm font-medium">Company profile</p>
                <p className="mt-1 text-xs text-muted-foreground">Shown to customers and in emails.</p>
              </div>
              <div className="space-y-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary flex items-center justify-center">
                    {logoUrl ? <img src={logoUrl} alt="Logo" className="h-full w-full object-cover" /> : <ImageIcon className="h-7 w-7 text-muted-foreground" />}
                  </div>
                  <div>
                    <Label className="text-sm">Company logo</Label>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={uploading} asChild>
                        <label className="cursor-pointer">
                          {uploading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}
                          {uploading ? "Uploading..." : "Upload logo"}
                          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden" onChange={onUpload} />
                        </label>
                      </Button>
                      {logoUrl && <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => setLogoUrl(null)}>Remove</Button>}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">PNG, JPG, or SVG. Max 2MB.</p>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="biz">Business name</Label>
                    <Input id="biz" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Acme Salon" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="full">Your name</Label>
                    <Input id="full" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jane Doe" />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 py-5 md:grid-cols-[180px_minmax(0,1fr)] md:gap-8">
              <div className="flex items-center gap-2 text-sm font-medium"><Link2 className="h-4 w-4" /> Booking link</div>
              <div>
                <p className="break-all text-sm text-foreground">{bookingUrl}</p>
                <p className="mt-1 text-xs text-muted-foreground">Created automatically from your business name.</p>
              </div>
            </div>
          </div>
        </section>
        )}

        {tab === "bookings" && (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border bg-secondary/30 px-5 py-4 md:px-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Booking preferences</h2>
          </div>
          <div className="divide-y divide-border px-5 md:px-6">
            <div className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-2xl">
                <p className="flex items-center gap-2 text-sm font-medium"><Hash className="h-4 w-4" /> Booking reference numbers</p>
                <p className="mt-1 text-xs text-muted-foreground">Show each booking's unique code on confirmations and in the dashboard.</p>
              </div>
              <Switch checked={showBookingCodes} onCheckedChange={setShowBookingCodes} aria-label="Show booking numbers" />
            </div>

            <div className="grid gap-4 py-5 lg:grid-cols-[minmax(0,1fr)_260px] lg:items-center">
              <div className="flex max-w-2xl items-start gap-2">
                <Bell className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="text-sm font-medium">Automatic email reminders</p>
                  <p className="mt-1 text-xs text-muted-foreground">{remindersAllowed ? "Email each customer before their booking." : "Turned off for your account. Contact Skedjual to turn it on."}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 lg:justify-end">
                <Select
                  value={String(reminderHoursBefore)}
                  onValueChange={(v) => {
                    const n = Number(v);
                    if (Number.isFinite(n) && n >= 1 && n <= 12) setReminderHoursBefore(n);
                  }}
                  disabled={!remindersAllowed || !emailRemindersEnabled}
                >
                  <SelectTrigger className="min-w-44">
                    <SelectValue>{reminderHoursBefore === 1 ? "1 hour before" : `${reminderHoursBefore} hours before`}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                      <SelectItem key={h} value={String(h)}>{h === 1 ? "1 hour before" : `${h} hours before`}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Switch checked={remindersAllowed && emailRemindersEnabled} disabled={!remindersAllowed} onCheckedChange={setEmailRemindersEnabled} aria-label="Automatic email reminders" />
              </div>
            </div>

            <div className="grid gap-4 py-5 md:grid-cols-[180px_minmax(0,1fr)] md:items-center md:gap-8">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium"><Clock className="h-4 w-4" /> Time zone</p>
                <p className="mt-1 text-xs text-muted-foreground">Your booking page and emails show times in this zone.</p>
              </div>
              <Select value={timeZone} onValueChange={(v) => v && setTimeZone(v)}>
                <SelectTrigger className="w-full sm:max-w-sm">
                  <SelectValue>{timeZoneOptionLabel(timeZone)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {timeZoneOptions(timeZone).map((tz) => <SelectItem key={tz} value={tz}>{timeZoneOptionLabel(tz)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 py-5 md:grid-cols-[180px_minmax(0,1fr)] md:items-center md:gap-8">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium"><Globe className="h-4 w-4" /> Currency</p>
                <p className="mt-1 text-xs text-muted-foreground">Used for all service prices.</p>
              </div>
              <Select value={CURRENCIES.some((c) => c.code === currency) ? currency : "USD"} onValueChange={(v) => v && setCurrency(v)}>
                <SelectTrigger className="w-full sm:max-w-sm">
                  <SelectValue>
                    {(() => {
                      const c = CURRENCIES.find((x) => x.code === currency) ?? CURRENCIES[0];
                      return `${c.symbol} · ${c.name} (${c.code})`;
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.symbol} · {c.name} ({c.code})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
        )}

        {tab === "appearance" && (
        <section className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="border-b border-border bg-secondary/30 px-5 py-4 md:px-6">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Appearance</h2>
          </div>
          <div className="divide-y divide-border px-5 md:px-6">
            <div className="grid gap-5 py-6 md:grid-cols-[180px_minmax(0,1fr)] md:gap-8">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium"><Palette className="h-4 w-4" /> Booking page</p>
                <p className="mt-1 text-xs text-muted-foreground">What customers see.</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {BOOKING_THEMES.map((opt) => {
                  const active = bookingTheme === opt.id;
                  return (
                    <button key={opt.id} type="button" onClick={() => setBookingTheme(opt.id)} className={`rounded-lg border p-4 text-left transition ${active ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/40"}`}>
                      <opt.icon className="mb-2 h-4 w-4 text-muted-foreground" />
                      <p className="text-sm font-medium">{opt.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-5 py-6 md:grid-cols-[180px_minmax(0,1fr)] md:gap-8">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium"><LayoutTemplate className="h-4 w-4" /> Booking page look</p>
                <p className="mt-1 text-xs text-muted-foreground">Pick a design. Save to apply it.</p>
              </div>
              <BookingTemplatePicker value={bookingTemplate} onChange={setBookingTemplate} />
            </div>

            <div className="grid gap-5 py-6 md:grid-cols-[180px_minmax(0,1fr)] md:gap-8">
              <div>
                <p className="text-sm font-medium">Dashboard</p>
                <p className="mt-1 text-xs text-muted-foreground">Your workspace only.</p>
              </div>
              <div className="space-y-5">
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">Mode</Label>
                  <div className="mt-3 grid max-w-sm grid-cols-2 gap-3">
                    <button type="button" onClick={() => setTheme("light")} className={`rounded-lg border p-3 text-left transition-all ${theme === "light" ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/40"}`}>
                      <Sun className="mb-2 h-4 w-4" /><p className="text-sm font-medium">Light</p>
                    </button>
                    <button type="button" onClick={() => setTheme("dark")} className={`rounded-lg border p-3 text-left transition-all ${theme === "dark" ? "border-primary ring-2 ring-primary/30 bg-primary/5" : "border-border hover:bg-secondary/40"}`}>
                      <Moon className="mb-2 h-4 w-4" /><p className="text-sm font-medium">Dark</p>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
        )}

        <div className="flex justify-end border-t border-border bg-background/90 py-3 xl:sticky xl:bottom-3 xl:z-10 xl:backdrop-blur-sm">
          <Button type="submit" disabled={saving} className="shadow-glow">
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save changes
          </Button>
        </div>
      </form>
      )}
    </div>
  );

}
