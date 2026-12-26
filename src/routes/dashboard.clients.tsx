import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal,
  Users, Mail, Phone, Search, Calendar, ChevronDown, SlidersHorizontal, X,
  Send, MessageCircle, Upload, Hash, Wallet, ExternalLink, Download, Plus, Pencil, Trash2,
} from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { clientBalances, fetchActivePackages, sessionsLeftLabel, type ClientBalance } from "@/lib/studio";
import { ClientStudioPanel } from "@/components/studio/ClientStudioPanel";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/currency";
import { whatsAppNumber } from "@/lib/phone";
import { format } from "date-fns";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { bizDate } from "@/lib/business-clock";

export const Route = createFileRoute("/dashboard/clients")({
  component: ClientsPage,
});

interface BookingRow {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  starts_at: string;
  status: string;
  service_id: string | null;
  notes: string | null;
  image_url: string | null;
  booking_code: string | null;
  staff_name: string | null;
  location_id: string | null;
  client_ref: string | null;
  visit_id: string | null;
}

interface ServiceLite { id: string; name: string; price_cents: number; location_id?: string | null }
interface LocationLite { id: string; name: string }

interface ImportedClient { id: string; name: string; email: string | null; phone: string | null; client_code: string | null }
interface Client {
  key: string;
  clientId: string;
  email: string;
  name: string;
  phone: string | null;
  bookings: BookingRow[];
  lastVisit: string;
  firstVisit: string;
  totalBookings: number;
  totalSpendCents: number;
  imported: boolean;
}

type SortKey = "recent" | "oldest" | "most_bookings" | "fewest_bookings" | "name" | "top_spender";
type CountFilter = "any" | "1" | "2-5" | "6-10" | "10+";


function csvEscape(v: string | number | null | undefined): string {
  let s = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas in untrusted text (names, emails, phones).
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^\+?[\d\s().-]+$/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function exportClientsCSV(clients: Client[], currency: string) {
  const headers = [
    "Client ID", "Name", "Email", "Phone",
    "Total bookings", "Total spend", "Currency",
    "First visit", "Last visit", "Imported",
  ];
  const rows = clients.map((c) => [
    c.clientId,
    c.name,
    c.email,
    c.phone ?? "",
    String(c.totalBookings),
    (c.totalSpendCents / 100).toFixed(2),
    currency,
    c.bookings.length ? format(bizDate(c.firstVisit), "yyyy-MM-dd") : "",
    c.bookings.length ? format(bizDate(c.lastVisit), "yyyy-MM-dd") : "",
    c.imported ? "yes" : "no",
  ]);
  const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `clients-${format(bizDate(), "yyyy-MM-dd")}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast.success(`Exported ${clients.length} client${clients.length === 1 ? "" : "s"}.`);
}


function ClientsPage() {
  const { user, profile, businessId, isStudio } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [services, setServices] = useState<ServiceLite[]>([]);
  const [imported, setImported] = useState<ImportedClient[]>([]);
  const packagesOn = isStudio && profile?.features?.studio_packages_enabled !== false;
  const [balances, setBalances] = useState<Map<string, ClientBalance>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [openClient, setOpenClient] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<SortKey>("recent");
  const [countFilter, setCountFilter] = useState<CountFilter>("any");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [serviceFilter, setServiceFilter] = useState<string>("any");
  const [locations, setLocations] = useState<LocationLite[]>([]);
  const [locationFilter, setLocationFilter] = useState<string>("any");
  const multiLocation = profile?.features?.multi_location_enabled !== false;

  const fetchAllImported = async (ownerId: string) => {
    const all: ImportedClient[] = [];
    const size = 1000;
    for (let page = 0; ; page++) {
      const { data, error } = await supabase
        .from("imported_clients")
        .select("id, name, email, phone, client_code")
        .eq("user_id", ownerId)
        .order("client_seq", { ascending: true })
        .range(page * size, page * size + size - 1);
      if (error || !data) break;
      all.push(...(data as unknown as ImportedClient[]));
      if (data.length < size) break;
    }
    return all;
  };

  const refresh = async () => {
    if (!user) return;
    setLoading(true);
    const fetchAllBookings = async () => {
      const all: unknown[] = [];
      const size = 1000;
      for (let page = 0; ; page++) {
        const { data, error } = await supabase
          .from("bookings")
          .select("id, customer_name, customer_email, customer_phone, starts_at, status, service_id, notes, image_url, booking_code, staff_name, location_id, client_ref, visit_id")
          .eq("user_id", bizId)
          .order("starts_at", { ascending: false })
          .range(page * size, page * size + size - 1);
        if (error || !data) break;
        all.push(...data);
        if (data.length < size) break;
      }
      return all;
    };
    const [{ data: s }, ic, { data: locs }, b] = await Promise.all([
      supabase.from("services").select("id, name, price_cents, location_id").eq("user_id", bizId),
      fetchAllImported(bizId as string),
      supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
      fetchAllBookings(),
    ]);
    setBookings((b ?? []) as unknown as BookingRow[]);
    setServices((s ?? []) as unknown as ServiceLite[]);
    setImported(ic);
    setLocations((locs ?? []) as unknown as LocationLite[]);
    setLoading(false);
  };



  useEffect(() => { void refresh(); /* eslint-disable-next-line */ }, [bizId]);
  const loadBalances = useCallback(async () => { if (packagesOn && bizId) setBalances(clientBalances(await fetchActivePackages(bizId))); }, [packagesOn, bizId]);
  useEffect(() => { void loadBalances(); }, [loadBalances]);

  const serviceById = (id: string | null) => services.find((x) => x.id === id);
  const currency = profile?.currency || "USD";

  const clients: Client[] = useMemo(() => {
    const map = new Map<string, Client>();
    const byEmail = new Map<string, string>();
    const now = bizDate().toISOString();

    // One profile per stored client record
    for (const ic of imported) {
      map.set(ic.id, {
        key: ic.id,
        clientId: ic.client_code ?? "—",
        email: ic.email ?? "",
        name: ic.name,
        phone: ic.phone,
        bookings: [],
        lastVisit: now,
        firstVisit: now,
        totalBookings: 0,
        totalSpendCents: 0,
        imported: true,
      });
      if (ic.email) byEmail.set(ic.email.toLowerCase().trim(), ic.id);
    }

    for (const b of bookings) {
      const price = serviceById(b.service_id)?.price_cents ?? 0;
      const counts = b.status !== "cancelled";
      const key = b.client_ref ?? (b.customer_email ? byEmail.get(b.customer_email.toLowerCase().trim()) ?? `email:${b.customer_email.toLowerCase().trim()}` : `name:${b.customer_name.toLowerCase().trim()}`);
      const existing = map.get(key);
      if (existing) {
        if (existing.bookings.length === 0) { existing.lastVisit = b.starts_at; existing.firstVisit = b.starts_at; }
        existing.bookings.push(b);
        if (counts) existing.totalSpendCents += price;
        if (!existing.phone && b.customer_phone) existing.phone = b.customer_phone;
        if (Date.parse(b.starts_at) > Date.parse(existing.lastVisit)) existing.lastVisit = b.starts_at;
        if (Date.parse(b.starts_at) < Date.parse(existing.firstVisit)) existing.firstVisit = b.starts_at;
      } else {
        map.set(key, {
          key,
          clientId: "—",
          email: b.customer_email,
          name: b.customer_name,
          phone: b.customer_phone,
          bookings: [b],
          lastVisit: b.starts_at,
          firstVisit: b.starts_at,
          totalBookings: 0,
          totalSpendCents: counts ? price : 0,
          imported: false,
        });
        if (b.customer_email) byEmail.set(b.customer_email.toLowerCase().trim(), key);
      }
    }

    return Array.from(map.values()).map((c) => ({ ...c, totalBookings: new Set(c.bookings.map((b) => b.visit_id ?? b.id)).size }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, imported, services]);


  // Per-service breakdown per client { clientEmail -> [{ serviceId, name, count, totalCents }] }
  const serviceBreakdown = useMemo(() => {
    const out = new Map<string, { serviceId: string | null; name: string; count: number; totalCents: number }[]>();
    for (const c of clients) {
      const agg = new Map<string, { serviceId: string | null; name: string; count: number; totalCents: number }>();
      for (const b of c.bookings) {
        const svc = serviceById(b.service_id);
        const key = b.service_id ?? "__none__";
        const name = svc?.name ?? "Other / deleted service";
        const price = svc?.price_cents ?? 0;
        const counts = b.status !== "cancelled";
        const row = agg.get(key) ?? { serviceId: b.service_id, name, count: 0, totalCents: 0 };
        row.count += 1;
        if (counts) row.totalCents += price;
        agg.set(key, row);
      }
      out.set(c.key, Array.from(agg.values()).sort((a, b) => b.count - a.count));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, services]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const from = fromDate ? bizDate(fromDate).getTime() : null;
    const to = toDate ? bizDate(toDate).getTime() + 24 * 60 * 60 * 1000 - 1 : null;

    let list = clients.filter((c) => {
      if (q) {
        const hit =
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone ?? "").includes(q) ||
          c.clientId.toLowerCase().includes(q) ||
          c.bookings.some((b) => (b.booking_code ?? "").toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (from !== null || to !== null) {
        const inRange = c.bookings.some((b) => {
          const t = Date.parse(b.starts_at);
          if (from !== null && t < from) return false;
          if (to !== null && t > to) return false;
          return true;
        });
        if (!inRange) return false;
      }
      if (serviceFilter !== "any") {
        if (!c.bookings.some((b) => b.service_id === serviceFilter)) return false;
      }
      if (locationFilter !== "any") {
        const match = c.bookings.some(
          (b) => (b.location_id ?? serviceById(b.service_id)?.location_id ?? null) === locationFilter,
        );
        if (!match) return false;
      }

      const n = c.totalBookings;
      if (countFilter === "1" && n !== 1) return false;
      if (countFilter === "2-5" && (n < 2 || n > 5)) return false;
      if (countFilter === "6-10" && (n < 6 || n > 10)) return false;
      if (countFilter === "10+" && n <= 10) return false;
      return true;
    });

    list = [...list].sort((a, b) => {
      switch (sortBy) {
        case "oldest": return Date.parse(a.firstVisit) - Date.parse(b.firstVisit);
        case "most_bookings": return b.totalBookings - a.totalBookings;
        case "fewest_bookings": return a.totalBookings - b.totalBookings;
        case "name": return a.name.localeCompare(b.name);
        case "top_spender": return b.totalSpendCents - a.totalSpendCents;
        case "recent":
        default: return Date.parse(b.lastVisit) - Date.parse(a.lastVisit);
      }
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, search, fromDate, toDate, serviceFilter, locationFilter, countFilter, sortBy]);

  const activeFilterCount =
    (countFilter !== "any" ? 1 : 0) + (fromDate ? 1 : 0) + (toDate ? 1 : 0) + (serviceFilter !== "any" ? 1 : 0) + (locationFilter !== "any" ? 1 : 0);
  const clearFilters = () => { setCountFilter("any"); setFromDate(""); setToDate(""); setServiceFilter("any"); setLocationFilter("any"); };


  const [offerOpen, setOfferOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ImportedClient | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const openNewClient = () => { setEditingClient(null); setFormOpen(true); };
  const openEditClient = (c: Client) => {
    const ic = imported.find((x) => x.id === c.key);
    if (!ic) return;
    setEditingClient(ic);
    setFormOpen(true);
  };
  const deleteClients = async (ids: string[]) => {
    if (ids.length === 0) return;
    const msg = ids.length === 1
      ? "Delete this client? Their past bookings stay in Bookings."
      : `Delete ${ids.length} clients? Their past bookings stay in Bookings.`;
    if (!confirm(msg)) return;
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await supabase.from("imported_clients").delete().in("id", ids.slice(i, i + 100));
      if (error) { toast.error(error.message); void refresh(); return; }
    }
    toast.success(ids.length === 1 ? "Client deleted" : `${ids.length} clients deleted`);
    setPicked(new Set());
    setOpenClient(null);
    void refresh();
  };

  const sendEmailEnabled = profile?.features?.send_email_enabled !== false;
  const sendMessageEnabled = profile?.features?.send_message_enabled !== false;

  return (
    <div>
      <div className="mb-7 md:mb-10 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Clients</h1>
          <p className="text-sm text-muted-foreground mt-1">Everyone who's booked with you, and what they've booked.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={openNewClient} className="rounded-xl flex-1 sm:flex-none">
            <Plus className="h-4 w-4 mr-1.5" /> New client
          </Button>
          {(sendEmailEnabled || sendMessageEnabled) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="rounded-xl flex-1 sm:flex-none" disabled={clients.length === 0}><Send className="h-4 w-4 mr-1.5" /> Message</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {sendEmailEnabled && <DropdownMenuItem onSelect={() => setOfferOpen(true)}><Mail className="mr-2 h-4 w-4" /> Send email</DropdownMenuItem>}
                {sendMessageEnabled && <DropdownMenuItem onSelect={() => setWaOpen(true)}><MessageCircle className="mr-2 h-4 w-4" /> Send WhatsApp</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="rounded-xl shrink-0" aria-label="Import or export"><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setImportOpen(true)}><Upload className="mr-2 h-4 w-4" /> Import CSV</DropdownMenuItem>
              <DropdownMenuItem disabled={clients.length === 0} onSelect={() => exportClientsCSV(clients, currency)}><Download className="mr-2 h-4 w-4" /> Export CSV</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {sendEmailEnabled && (
        <SendOfferDialog
          open={offerOpen}
          onOpenChange={setOfferOpen}
          clients={clients}
          senderName={profile?.business_name || profile?.full_name || "Your business"}
          senderEmail={profile?.email || ""}
        />
      )}
      {sendMessageEnabled && (
        <SendWhatsAppDialog open={waOpen} onOpenChange={setWaOpen} clients={clients} />
      )}
      <ImportClientsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        userId={bizId}
        onImported={() => { void refresh(); }}
      />

      <div className="rounded-2xl border border-border bg-card/70 p-3 md:p-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto] gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by client ID, name, email, phone, or booking code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 rounded-xl"
          />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
            <SelectTrigger className="rounded-xl w-full sm:w-[200px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Most recent visit</SelectItem>
              <SelectItem value="oldest">Earliest visit</SelectItem>
              <SelectItem value="most_bookings">Most bookings</SelectItem>
              <SelectItem value="fewest_bookings">Fewest bookings</SelectItem>
              {!isStudio && <SelectItem value="top_spender">Top spender</SelectItem>}
              <SelectItem value="name">Name (A–Z)</SelectItem>
            </SelectContent>
          </Select>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="rounded-xl relative">
                <SlidersHorizontal className="h-4 w-4 sm:mr-1" />
                <span className="hidden sm:inline">Filters</span>
                {activeFilterCount > 0 && (
                  <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground font-medium">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 glass-strong" align="end">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-sm">Filter clients</p>
                  {activeFilterCount > 0 && (
                    <button type="button" onClick={clearFilters} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
                      <X className="h-3 w-3" /> Clear
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Number of bookings</Label>
                  <Select value={countFilter} onValueChange={(v) => setCountFilter(v as CountFilter)}>
                    <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any</SelectItem>
                      <SelectItem value="1">First-timers (1)</SelectItem>
                      <SelectItem value="2-5">Returning (2–5)</SelectItem>
                      <SelectItem value="6-10">Regulars (6–10)</SelectItem>
                      <SelectItem value="10+">VIPs (10+)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Booked between</Label>
                  <div className="flex items-center gap-2">
                    <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-lg" />
                    <span className="text-muted-foreground text-xs">to</span>
                    <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded-lg" />
                  </div>
                </div>
                {multiLocation && locations.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs">Location</Label>
                    <Select value={locationFilter} onValueChange={setLocationFilter}>
                      <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any location</SelectItem>
                        {locations.map((l) => (<SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {services.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs">Booked service</Label>
                    <Select value={serviceFilter} onValueChange={setServiceFilter}>
                      <SelectTrigger className="rounded-lg"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any service</SelectItem>
                        {services.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 mb-3 min-h-8">
        <p className="text-xs text-muted-foreground">
          {loading ? "Loading clients..." : `${filtered.length} of ${clients.length} ${clients.length === 1 ? "client" : "clients"}`}
        </p>
        {picked.size > 0 && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => setPicked(new Set())}>Clear</Button>
            <Button size="sm" variant="outline" className="rounded-lg text-destructive" onClick={() => void deleteClients(Array.from(picked))}>
              <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete selected ({picked.size})
            </Button>
          </div>
        )}
      </div>

      <ClientFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editingClient}
        userId={bizId}
        existing={imported}
        onSaved={() => { void refresh(); }}
      />

      {loading ? (
        <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">{clients.length === 0 ? "No clients yet" : "No matches"}</p>
          <p className="text-sm text-muted-foreground mt-1">
            {clients.length === 0 ? "Clients appear here automatically when bookings come in, or import a CSV to get started." : "Try adjusting your filters or search."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => {
            const open = openClient === c.key;
            return (
              <div key={c.key} className="glass-strong rounded-2xl overflow-hidden">
                <div className="flex items-center">
                {c.imported ? (
                  <div className="pl-4 md:pl-5">
                    <Checkbox
                      checked={picked.has(c.key)}
                      onCheckedChange={() => setPicked((s) => { const n = new Set(s); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n; })}
                      aria-label={`Select ${c.name}`}
                    />
                  </div>
                ) : <div className="pl-4 md:pl-5 w-4 md:w-5" />}
                <button
                  onClick={() => setOpenClient(open ? null : c.key)}
                  className="flex-1 min-w-0 text-left p-4 md:p-5 grid grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] items-center gap-3 md:gap-4 hover:bg-secondary/30 transition-colors"
                >
                  <div className="h-11 w-11 rounded-full bg-gradient-primary flex items-center justify-center text-sm font-semibold text-primary-foreground shrink-0">
                    {c.name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium truncate">{c.name}</p>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-secondary text-muted-foreground flex items-center gap-1">
                        <Hash className="h-2.5 w-2.5" />{c.clientId}
                      </span>
                      {c.imported && c.totalBookings === 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">Imported</span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                      <span className="flex items-center gap-1 min-w-0"><Mail className="h-3 w-3 shrink-0" /> <span className="truncate">{c.email}</span></span>
                      {c.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {c.phone}</span>}
                    </div>
                  </div>
                  {isStudio ? (packagesOn && c.imported ? (
                    <div className="shrink-0 text-right"><span className="rounded-md bg-secondary px-2 py-1 text-xs font-medium">{sessionsLeftLabel(balances.get(c.key)?.left ?? null)}</span></div>
                  ) : <span />) : <div className="text-right shrink-0 hidden sm:block">
                    <p className="text-sm font-semibold flex items-center gap-1 justify-end"><Wallet className="h-3.5 w-3.5 text-muted-foreground" />{formatMoney(c.totalSpendCents, currency)}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">total spend</p>
                  </div>}
                  <div className={`text-right shrink-0 ${isStudio ? "hidden sm:block" : ""}`}>
                    <p className="text-sm font-semibold">{c.totalBookings}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">bookings</p>
                  </div>
                  <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
                </button>
                </div>
                {open && (
                  <div className="border-t border-border bg-secondary/20 p-4 md:p-5 space-y-3">
                    {c.imported && (
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={() => openEditClient(c)}>
                          <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                        <Button size="sm" variant="outline" className="rounded-lg text-destructive" onClick={() => void deleteClients([c.key])}>
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                        </Button>
                      </div>
                    )}
                    {isStudio && c.imported && businessId ? (
                      <ClientStudioPanel bizId={businessId} client={{ id: c.key, name: c.name }} onChanged={() => void loadBalances()} />
                    ) : <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <Stat label="Client ID" value={c.clientId} mono />
                      <Stat label="Bookings" value={String(c.totalBookings)} />
                      <Stat label="Total spend" value={formatMoney(c.totalSpendCents, currency)} />
                      <Stat label="Last visit" value={c.bookings.length ? format(bizDate(c.lastVisit), "MMM d, yyyy") : "—"} />
                    </div>

                    {(serviceBreakdown.get(c.key)?.length ?? 0) > 0 && (
                      <div>
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">
                          Per-service breakdown
                        </p>
                        <div className="glass rounded-xl overflow-hidden">
                          <table className="w-full text-xs">
                            <thead className="bg-secondary/60 text-muted-foreground">
                              <tr>
                                <th className="text-left px-3 py-2 font-medium">Service</th>
                                <th className="text-right px-3 py-2 font-medium">Bookings</th>
                                <th className="text-right px-3 py-2 font-medium">Total spend</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(serviceBreakdown.get(c.key) ?? []).map((row) => (
                                <tr key={(row.serviceId ?? "none")} className="border-t border-border">
                                  <td className="px-3 py-2 truncate">{row.name}</td>
                                  <td className="px-3 py-2 text-right font-medium">{row.count}</td>
                                  <td className="px-3 py-2 text-right font-medium">{formatMoney(row.totalCents, currency)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5 pt-2">
                      <Calendar className="h-3.5 w-3.5" /> Booking history
                    </p>
                    {c.bookings.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No bookings yet for this client.</p>
                    ) : c.bookings.map((b) => {
                      const svc = serviceById(b.service_id);
                      return (
                        <div key={b.id} className="glass rounded-xl p-3 flex items-start gap-3">
                          {b.image_url && (
                            <img src={b.image_url} alt="" className="h-12 w-12 rounded-lg object-cover shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-medium">{svc?.name || "Booking"}</p>
                              <StatusBadge status={b.status} />
                              {profile?.show_booking_codes && b.booking_code && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                                  {b.booking_code}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {format(bizDate(b.starts_at), "EEE, MMM d, yyyy · h:mm a")} · with {b.staff_name || "Anyone"}
                            </p>

                            {b.notes && <p className="text-xs text-muted-foreground italic mt-1">"{b.notes}"</p>}
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-semibold">{formatMoney(svc?.price_cents ?? 0, currency)}</p>
                            {b.status === "cancelled" && <p className="text-[10px] text-muted-foreground">excluded</p>}
                          </div>
                        </div>
                      );
                    })}
                    </>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="glass rounded-xl px-3 py-2">
      <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
      <p className={`text-sm font-semibold truncate ${mono ? "font-mono" : ""}`}>{value}</p>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    confirmed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    pending: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
    cancelled: "bg-destructive/15 text-destructive",
    completed: "bg-muted text-muted-foreground",
  };
  return <span className={`text-[10px] px-1.5 py-0.5 rounded capitalize ${styles[status] ?? styles.pending}`}>{status}</span>;
}

function SendOfferDialog({
  open, onOpenChange, clients, senderName, senderEmail,
}: {
  open: boolean; onOpenChange: (v: boolean) => void; clients: Client[];
  senderName: string; senderEmail: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("");
  void senderName;

  const withEmail = useMemo(() => clients.filter((c) => !!c.email), [clients]);

  useEffect(() => { if (open) setSelected(new Set(withEmail.map((c) => c.key))); }, [open, withEmail]);

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? withEmail.filter((c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)) : withEmail;
  }, [withEmail, filter]);

  const toggle = (email: string) => { setSelected((s) => { const n = new Set(s); if (n.has(email)) n.delete(email); else n.add(email); return n; }); };
  const allVisibleSelected = list.length > 0 && list.every((c) => selected.has(c.key));
  const toggleAll = () => { setSelected((s) => { const n = new Set(s); if (allVisibleSelected) list.forEach((c) => n.delete(c.key)); else list.forEach((c) => n.add(c.key)); return n; }); };

  const recipientsList = () => withEmail.filter((c) => selected.has(c.key)).map((c) => c.email);

  const validate = () => {
    if (selected.size === 0) { toast.error("Select at least one client."); return false; }
    if (!subject.trim() || !message.trim()) { toast.error("Type a subject and message first."); return false; }
    return true;
  };

  const openIn = (provider: "gmail" | "outlook" | "yahoo" | "default") => {
    if (!validate()) return;
    const recipients = recipientsList();
    const bcc = recipients.join(",");
    const subj = encodeURIComponent(subject);
    const body = encodeURIComponent(message);
    let url = "";
    if (provider === "gmail") url = `https://mail.google.com/mail/?view=cm&fs=1&tf=1&bcc=${encodeURIComponent(bcc)}&su=${subj}&body=${body}`;
    else if (provider === "outlook") url = `https://outlook.office.com/mail/deeplink/compose?bcc=${encodeURIComponent(bcc)}&subject=${subj}&body=${body}`;
    else if (provider === "yahoo") url = `https://compose.mail.yahoo.com/?bcc=${encodeURIComponent(bcc)}&subject=${subj}&body=${body}`;
    else url = `mailto:?bcc=${encodeURIComponent(bcc)}&subject=${subj}&body=${body}`;
    if (provider === "default") window.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
    toast.success(`Opening with ${recipients.length} ${recipients.length === 1 ? "recipient" : "recipients"} on BCC.`);
    onOpenChange(false);
  };

  const handleCopyBcc = async () => {
    const recipients = recipientsList();
    if (recipients.length === 0) { toast.error("Select at least one client."); return; }
    try { await navigator.clipboard.writeText(recipients.join(", ")); toast.success("BCC list copied — paste into your email's BCC field."); }
    catch { toast.error("Couldn't copy to clipboard."); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send an email</DialogTitle>
          <DialogDescription>
            Compose your email, then open it in <span className="font-medium text-foreground">Gmail</span>,{" "}
            <span className="font-medium text-foreground">Outlook</span>, <span className="font-medium text-foreground">Yahoo</span>,
            or your default mail app. Recipients are added on <span className="font-medium text-foreground">BCC</span>.
            {senderEmail ? <> Sent from <span className="font-medium text-foreground">{senderEmail}</span> once you hit send.</> : null}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Subject</Label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} placeholder="Type a subject…" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Message</Label>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={7} maxLength={10000} placeholder="Type your message…" />
            <p className="text-[11px] text-muted-foreground">Plain text. Line breaks are preserved.</p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">Recipients ({selected.size} selected)</Label>
              <button type="button" onClick={toggleAll} className="text-xs text-primary hover:underline">
                {allVisibleSelected ? "Unselect all" : "Select all"}
              </button>
            </div>
            <Input placeholder="Filter clients" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8" />
            <div className="border border-border rounded-lg max-h-56 overflow-y-auto divide-y divide-border">
              {list.length === 0 ? (
                <p className="text-xs text-muted-foreground p-3 text-center">No clients match.</p>
              ) : (
                list.map((c) => (
                  <label key={c.key} className="flex items-center gap-3 p-2.5 hover:bg-secondary/40 cursor-pointer text-sm">
                    <Checkbox checked={selected.has(c.key)} onCheckedChange={() => toggle(c.key)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                    </div>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2 flex-wrap">
          <Button variant="outline" onClick={handleCopyBcc} disabled={selected.size === 0}>Copy BCC list</Button>
          <Button variant="outline" onClick={() => openIn("default")} disabled={selected.size === 0}>Default mail app</Button>
          <Button variant="outline" onClick={() => openIn("outlook")} disabled={selected.size === 0}>Outlook</Button>
          <Button variant="outline" onClick={() => openIn("yahoo")} disabled={selected.size === 0}>Yahoo</Button>
          <Button onClick={() => openIn("gmail")} disabled={selected.size === 0}>
            <Send className="h-4 w-4 mr-1.5" /> Send email (Gmail)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SendWhatsAppDialog({
  open, onOpenChange, clients,
}: { open: boolean; onOpenChange: (v: boolean) => void; clients: Client[] }) {
  const withPhone = useMemo(() => clients.filter((c) => !!c.phone), [clients]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("");
  const [sentEmails, setSentEmails] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) { setSelected(new Set(withPhone.map((c) => c.key))); setSentEmails(new Set()); }
  }, [open, withPhone]);

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? withPhone.filter((c) => c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q)) : withPhone;
  }, [withPhone, filter]);

  const toggle = (email: string) => { setSelected((s) => { const n = new Set(s); if (n.has(email)) n.delete(email); else n.add(email); return n; }); };
  const allVisibleSelected = list.length > 0 && list.every((c) => selected.has(c.key));
  const toggleAll = () => { setSelected((s) => { const n = new Set(s); if (allVisibleSelected) list.forEach((c) => n.delete(c.key)); else list.forEach((c) => n.add(c.key)); return n; }); };

  const selectedClients = () => withPhone.filter((c) => selected.has(c.key));
  const whatsAppUrl = (phone: string) => `https://wa.me/${whatsAppNumber(phone)}?text=${encodeURIComponent(message.trim())}`;

  const openOne = (email: string, phone: string) => {
    if (!message.trim()) { toast.error("Type a message first."); return; }
    const url = whatsAppUrl(phone);
    window.open(url, "_blank", "noopener,noreferrer");
    setSentEmails((s) => new Set(s).add(email));
  };

  const openSelected = () => {
    if (!message.trim()) { toast.error("Type a message first."); return; }
    const recips = selectedClients();
    if (recips.length === 0) { toast.error("Select at least one client."); return; }

    const unopened = recips.filter((r) => !sentEmails.has(r.key));
    const targets = unopened.length > 0 ? unopened : recips;
    const openedEmails: string[] = [];

    for (const client of targets) {
      const phone = client.phone ?? "";
      if (!whatsAppNumber(phone)) continue;
      // With "noopener" the browser always returns null, which looks like a blocked tab, so the link back is cut here instead.
      const w = window.open(whatsAppUrl(phone), "_blank");
      if (!w) break;
      w.opener = null;
      openedEmails.push(client.key);
    }

    if (openedEmails.length === 0) {
      toast.error("Your browser blocked the WhatsApp tabs. Allow popups for this site, or use the Open button on each row.");
      return;
    }

    setSentEmails((s) => {
      const n = unopened.length > 0 ? new Set(s) : new Set<string>();
      openedEmails.forEach((email) => n.add(email));
      return n;
    });
    toast.success(`Opened ${openedEmails.length} WhatsApp ${openedEmails.length === 1 ? "chat" : "chats"} with your message ready.`);
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send WhatsApp message</DialogTitle>
          <DialogDescription>
            Type your message, select the clients you want to reach, then hit Send. We'll open WhatsApp with your message
            pre-addressed to every selected number — just press the WhatsApp send arrow in each chat (WhatsApp doesn't
            allow third-party apps to auto-send on your behalf).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Message</Label>
            <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={6} maxLength={4000} placeholder="Type your message…" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">Recipients ({selected.size} selected · {withPhone.length} have a phone)</Label>
              <button type="button" onClick={toggleAll} className="text-xs text-primary hover:underline">
                {allVisibleSelected ? "Unselect all" : "Select all"}
              </button>
            </div>
            <Input placeholder="Filter clients" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-8" />
            <div className="border border-border rounded-lg max-h-64 overflow-y-auto divide-y divide-border">
              {list.length === 0 ? (
                <p className="text-xs text-muted-foreground p-3 text-center">No clients with phone numbers.</p>
              ) : (
                list.map((c) => (
                  <div key={c.key} className="flex items-center gap-2 p-2.5 hover:bg-secondary/40 text-sm">
                    <Checkbox checked={selected.has(c.key)} onCheckedChange={() => toggle(c.key)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium flex items-center gap-2">
                        {c.name}
                        {sentEmails.has(c.key) && <span className="text-[10px] text-success">✓ opened</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{c.phone}</p>
                    </div>
                    <Button
                      type="button" variant="ghost" size="sm"
                      onClick={() => openOne(c.key, c.phone ?? "")}
                      disabled={!message.trim()}
                      className="h-7 px-2 text-xs"
                    >
                      <ExternalLink className="h-3 w-3 mr-1" /> Open
                    </Button>
                  </div>
                ))
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              WhatsApp opens the selected chats with your message filled in. If your browser blocks multiple tabs, allow popups or use Open on each row.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2 flex-wrap">
          {(() => {
            const remaining = selectedClients().filter((r) => !sentEmails.has(r.key)).length;
            return (
              <Button onClick={openSelected} disabled={selected.size === 0}>
                <Send className="h-4 w-4 mr-1.5" />
                {remaining === 0 && selected.size > 0
                  ? `Open ${selected.size} again`
                  : `Open selected (${remaining})`}
              </Button>
            );
          })()}
        </DialogFooter>


      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV Import
// ─────────────────────────────────────────────────────────────────────────────

interface ParsedRow {
  name: string;
  email: string;
  phone: string;
  notes: string;
  code: string;
  matchId?: string | null;
  existingCode?: string | null;
}

function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === "," || ch === ";" || ch === "\t") { cur.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (field.length > 0 || cur.length > 0) { cur.push(field); rows.push(cur); cur = []; field = ""; }
        if (ch === "\r" && text[i + 1] === "\n") i++;
      } else field += ch;
    }
  }
  if (field.length > 0 || cur.length > 0) { cur.push(field); rows.push(cur); }
  return rows;
}

const digitsOf = (v: string) => v.replace(/[^0-9]/g, "");
/** Turn "4", "cl-4", "CL-0000004" into the canonical "CL-0000004". */
const normalizeCode = (v: string) => {
  const d = digitsOf(v).replace(/^0+/, "");
  return d ? `CL-${d.padStart(7, "0")}` : "";
};
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function parseCsv(text: string): { rows: ParsedRow[]; skipped: number } {
  const clean = text.replace(/^\uFEFF/, "");
  const rows = splitCsv(clean);
  if (rows.length === 0) return { rows: [], skipped: 0 };

  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s_-]+/g, ""));
  const findIdx = (...keys: string[]) => header.findIndex((h) => keys.includes(h));
  let nameIdx = findIdx("name", "fullname", "clientname", "customername", "client");
  let emailIdx = findIdx("email", "emailaddress", "mail");
  let phoneIdx = findIdx("phone", "phonenumber", "mobile", "mobilenumber", "tel", "telephone", "whatsapp", "contact");
  let notesIdx = findIdx("notes", "note", "comment", "comments");
  let codeIdx = findIdx("clientid", "clientcode", "id", "code");

  let dataRows = rows.slice(1);
  const hasHeader = nameIdx >= 0 || emailIdx >= 0 || phoneIdx >= 0;
  if (!hasHeader) {
    // No recognisable header: assume name, email, phone
    nameIdx = 0; emailIdx = 1; phoneIdx = 2; notesIdx = -1; codeIdx = -1;
    dataRows = rows;
  }

  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const out: ParsedRow[] = [];
  let skipped = 0;

  for (const r of dataRows) {
    if (r.every((c) => c.trim() === "")) continue;
    let name = at(r, nameIdx);
    let email = at(r, emailIdx).toLowerCase();
    const phone = at(r, phoneIdx);
    const notes = at(r, notesIdx);
    const code = normalizeCode(at(r, codeIdx));

    // Tolerate swapped name/email columns
    if (!isEmail(email) && isEmail(name)) { const t = name; name = email; email = t.toLowerCase(); }
    if (email && !isEmail(email)) email = "";
    if (!name) name = email ? email.split("@")[0] : "";

    if (!name && !email && !digitsOf(phone)) { skipped++; continue; }
    if (!name) name = phone;

    out.push({ name, email, phone, notes, code });
  }
  return { rows: out, skipped };
}

function ImportClientsDialog({
  open, onOpenChange, userId, onImported,
}: { open: boolean; onOpenChange: (v: boolean) => void; userId: string; onImported: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [skipped, setSkipped] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!open) { setRows([]); setFileName(""); setSkipped(0); } }, [open]);

  const onFile = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) { toast.error("File too large (max 5 MB)."); return; }
    const text = await f.text();
    const { rows: parsed, skipped: skippedCount } = parseCsv(text);
    if (parsed.length === 0) { toast.error("No clients found in this file. Download the template to see the expected columns."); return; }

    // De-duplicate within the file: email, then phone, then name
    const seen = new Map<string, number>();
    const unique: ParsedRow[] = [];
    for (const p of parsed) {
      const keys = [p.email && `e:${p.email}`, digitsOf(p.phone).length >= 7 && `p:${digitsOf(p.phone)}`, `n:${p.name.toLowerCase().trim()}`].filter(Boolean) as string[];
      const hit = keys.find((k) => seen.has(k));
      if (hit !== undefined) {
        const idx = seen.get(hit)!;
        const existing = unique[idx];
        if (!existing.email && p.email) existing.email = p.email;
        if (!existing.phone && p.phone) existing.phone = p.phone;
        if (!existing.notes && p.notes) existing.notes = p.notes;
        continue;
      }
      unique.push(p);
      keys.forEach((k) => seen.set(k, unique.length - 1));
    }

    // Match against clients already stored for this business (paged: PostgREST caps at 1000 rows)
    const list: ImportedClient[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await supabase
        .from("imported_clients")
        .select("id, name, email, phone, client_code")
        .eq("user_id", userId)
        .order("created_at", { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (error) { toast.error(error.message); return; }
      list.push(...((data ?? []) as unknown as ImportedClient[]));
      if ((data ?? []).length < 1000) break;
    }


    const byEmail = new Map<string, ImportedClient>();
    const byPhone = new Map<string, ImportedClient>();
    const byName = new Map<string, ImportedClient>();
    const byCode = new Map<string, ImportedClient>();
    for (const c of list) {
      if (c.email && !byEmail.has(c.email.toLowerCase())) byEmail.set(c.email.toLowerCase(), c);
      const d = digitsOf(c.phone ?? "");
      if (d.length >= 7 && !byPhone.has(d)) byPhone.set(d, c);
      const n = c.name.toLowerCase().trim();
      if (n && !byName.has(n)) byName.set(n, c);
      if (c.client_code) byCode.set(normalizeCode(c.client_code), c);
    }

    const usedCodes = new Set<string>();
    setRows(unique.map((u) => {
      const d = digitsOf(u.phone);
      const match =
        (u.code && byCode.get(u.code)) ||
        (u.email && byEmail.get(u.email)) ||
        (d.length >= 7 && byPhone.get(d)) ||
        byName.get(u.name.toLowerCase().trim()) ||
        null;
      let code = u.code;
      if (code) {
        const owner = byCode.get(code);
        // Drop an ID that already belongs to somebody else, or repeats inside the file
        if ((owner && owner.id !== match?.id) || usedCodes.has(code)) code = "";
        else usedCodes.add(code);
      }
      return { ...u, code, matchId: match ? match.id : null, existingCode: match ? match.client_code : null };
    }));
    setFileName(f.name);
    setSkipped(skippedCount);
  };

  const downloadTemplate = () => {
    const headers = ["client_id", "name", "email", "phone"];
    const sample = [
      ["1", "Jane Doe", "jane@example.com", "+201001234567"],
      ["2", "John Smith", "", "+201112223344"],
      ["3", "Mona Ali", "mona@example.com", ""],
    ];
    const csv = [headers, ...sample].map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "clients-template.csv";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const newCount = rows.filter((r) => !r.matchId).length;
  const updateCount = rows.length - newCount;

  const importNow = async () => {
    if (!userId) { toast.error("Not signed in."); return; }
    if (rows.length === 0) { toast.error("Choose a CSV file first."); return; }
    setSaving(true);

    const toInsert = rows.filter((r) => !r.matchId);
    const toUpdate = rows.filter((r) => r.matchId);
    let failed = 0;
    let firstError = "";

    const rowPayload = (r: ParsedRow) => ({
      user_id: userId,
      name: r.name.slice(0, 200),
      email: r.email ? r.email.slice(0, 255) : null,
      phone: r.phone ? r.phone.slice(0, 50) : null,
      notes: r.notes ? r.notes.slice(0, 2000) : null,
      // Keep the client ID from the file when one is given; otherwise the system assigns the next one.
      client_code: r.code || null,
    });

    // Insert new clients in small batches; fall back row by row so one bad row can't block the rest
    for (let i = 0; i < toInsert.length; i += 100) {
      const slice = toInsert.slice(i, i + 100);
      const { error } = await supabase.from("imported_clients").insert(slice.map(rowPayload));
      if (!error) continue;
      for (const r of slice) {
        let res = await supabase.from("imported_clients").insert(rowPayload(r));
        if (res.error && r.code) {
          // The requested ID is not available — let the system assign the next one
          res = await supabase.from("imported_clients").insert({ ...rowPayload(r), client_code: null });
        }
        if (res.error) { failed++; if (!firstError) firstError = res.error.message; }
      }
    }

    // Update the ones we already have, without touching their client ID
    for (const r of toUpdate) {
      const patch: { name: string; email?: string; phone?: string; notes?: string } = { name: r.name.slice(0, 200) };
      if (r.email) patch.email = r.email.slice(0, 255);
      if (r.phone) patch.phone = r.phone.slice(0, 50);
      if (r.notes) patch.notes = r.notes.slice(0, 2000);
      const { error } = await supabase.from("imported_clients").update(patch).eq("id", r.matchId!).eq("user_id", userId);
      if (error) { failed++; if (!firstError) firstError = error.message; }
    }

    setSaving(false);
    const ok = rows.length - failed;
    if (failed > 0) {
      toast.error(ok > 0 ? `Saved ${ok} of ${rows.length}. ${firstError}` : firstError || "Import failed.");
    } else {
      toast.success(`Imported ${ok} client${ok === 1 ? "" : "s"}${updateCount ? ` (${updateCount} updated)` : ""}.`);
    }
    onImported();
    if (failed === 0) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import clients from CSV</DialogTitle>
          <DialogDescription>
            Start from the template below. Only a name <span className="text-foreground">or</span> a phone number is required — email is optional.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-lg bg-secondary/40 border border-border p-3 text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">Columns</p>
            <p><span className="font-mono text-foreground">client_id</span>, <span className="font-mono text-foreground">name</span>, <span className="font-mono text-foreground">email</span>, <span className="font-mono text-foreground">phone</span></p>
            <p>Your own client IDs are kept in the order you give them. Leave the column empty and the next ID is given automatically (CL-0000001, CL-0000002, …).</p>
            <p>Anyone you already have — matched by email, phone or name — is updated instead of duplicated.</p>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => fileRef.current?.click()} className="rounded-lg">
              <Upload className="h-4 w-4 mr-1.5" /> Choose CSV file
            </Button>
            <Button variant="ghost" onClick={downloadTemplate} className="rounded-lg text-xs">
              <Download className="h-3.5 w-3.5 mr-1" /> Download template
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv,.txt"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }}
            />
          </div>

          {fileName && (
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{fileName}</span> · {newCount} new · {updateCount} existing
              {skipped > 0 && <> · {skipped} empty row{skipped === 1 ? "" : "s"} ignored</>}
            </p>
          )}

          {rows.length > 0 && (
            <div className="border border-border rounded-lg max-h-64 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-secondary/80 backdrop-blur">
                  <tr><th className="text-left p-2 font-medium">Client ID</th><th className="text-left p-2 font-medium">Name</th><th className="text-left p-2 font-medium">Email</th><th className="text-left p-2 font-medium">Phone</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, 100).map((r, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="p-2 truncate font-mono text-[11px]">
                        {r.existingCode ?? (r.code || <span className="text-muted-foreground">new</span>)}
                      </td>
                      <td className="p-2 truncate">{r.name}</td>
                      <td className="p-2 truncate">{r.email || "—"}</td>
                      <td className="p-2 truncate">{r.phone || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 100 && (
                <p className="text-[11px] text-muted-foreground p-2 text-center">…and {rows.length - 100} more</p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={importNow} disabled={saving || rows.length === 0}>
            {saving ? "Importing…" : `Import ${rows.length || ""} client${rows.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Create / edit a single client
// ---------------------------------------------------------------------------

function ClientFormDialog({
  open, onOpenChange, editing, userId, existing, onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  editing: ImportedClient | null;
  userId: string;
  existing: ImportedClient[];
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setEmail(editing?.email ?? "");
    setPhone(editing?.phone ?? "");
    setCode("");
  }, [open, editing]);

  const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    const em = email.trim().toLowerCase();
    const ph = phone.trim();
    if (!n) return toast.error("Add a name");
    const others = existing.filter((c) => c.id !== editing?.id);
    const dupEmail = em && others.find((c) => (c.email ?? "").toLowerCase() === em);
    if (dupEmail) return toast.error(`${dupEmail.name} (${dupEmail.client_code ?? ""}) already uses this email.`);
    const d = digits(ph);
    const dupPhone = d.length >= 7 && others.find((c) => digits(c.phone) === d);
    if (dupPhone) return toast.error(`${dupPhone.name} (${dupPhone.client_code ?? ""}) already uses this phone number.`);

    setSaving(true);
    if (editing) {
      const { error } = await supabase.from("imported_clients")
        .update({ name: n, email: em || null, phone: ph || null })
        .eq("id", editing.id);
      setSaving(false);
      // Someone with limited access can clash with a client they aren't able to see.
      if (error) return toast.error(error.code === "23505" ? "Another client of this business already uses this email or client ID." : error.message);
      toast.success("Client updated");
    } else {
      let clientCode: string | null = null;
      const num = parseInt(code.replace(/\D/g, ""), 10);
      if (code.trim()) {
        if (!num || num <= 0) { setSaving(false); return toast.error("Client ID must be a number, e.g. 25"); }
        clientCode = "CL-" + String(num).padStart(7, "0");
        if (existing.some((c) => c.client_code === clientCode)) {
          setSaving(false);
          return toast.error(`Client ID ${clientCode} is already taken.`);
        }
      }
      const { error } = await supabase.from("imported_clients").insert({
        user_id: userId, name: n, email: em || null, phone: ph || null,
        ...(clientCode ? { client_code: clientCode } : {}),
      });
      setSaving(false);
      // Someone with limited access can clash with a client they aren't able to see.
      if (error) return toast.error(error.code === "23505" ? "Another client of this business already uses this email or client ID." : error.message);
      toast.success("Client added");
    }
    onOpenChange(false);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-strong">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit client" : "New client"}</DialogTitle>
          <DialogDescription>
            {editing ? `Client ID ${editing.client_code ?? "—"} and booking history stay the same.` : "Add a customer to your client list."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cfname">Name</Label>
            <Input id="cfname" required value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cfemail">Email (optional)</Label>
            <Input id="cfemail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cfphone">Phone (optional)</Label>
            <Input id="cfphone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+20 100 000 0000" className="rounded-xl" />
          </div>
          {!editing && (
            <div className="space-y-2">
              <Label htmlFor="cfcode">Client ID (optional)</Label>
              <Input id="cfcode" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Leave blank for the next ID" className="rounded-xl" />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl">{saving ? "Saving…" : editing ? "Save" : "Add client"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
