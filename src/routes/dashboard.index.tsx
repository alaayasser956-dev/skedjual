import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  Plus,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { addMinutes, differenceInMinutes, endOfDay, format, isToday, isTomorrow, subDays, startOfDay } from "date-fns";
import { BookingStatusBadge } from "@/components/BookingStatusBadge";
import { StudioToday } from "@/components/studio/StudioToday";
import { useBookingStatus } from "@/lib/use-booking-status";
import { formatMoney } from "@/lib/currency";
import { collapseVisits, visitSummary, type Visit } from "@/lib/salon";
import { bizDate } from "@/lib/business-clock";

export const Route = createFileRoute("/dashboard/")({
  component: TodayPage,
});

/** A studio's day is its classes; everyone else's is their bookings. */
function TodayPage() {
  const { isStudio } = useAuth();
  return isStudio ? <StudioToday /> : <DashboardOverview />;
}

interface BookingRow {
  id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  client_ref: string | null;
  staff_name: string | null;
  duration_minutes: number;
  starts_at: string;
  status: string;
  service_id: string | null;
  location_id: string | null;
  created_at: string;
  visit_id?: string | null;
}

interface ServiceRow {
  id: string;
  name: string;
  price_cents: number;
  has_time?: boolean;
  has_schedule?: boolean;
  location_id?: string | null;
}

interface LocationRow { id: string; name: string }


function formatWhen(iso: string, hasTime = true) {
  const d = bizDate(iso);
  const day = isToday(d) ? "Today" : isTomorrow(d) ? "Tomorrow" : format(d, "EEE, MMM d");
  return hasTime ? `${day} · ${format(d, "h:mm a")}` : day;
}

/** "in 25 min", "in 3 h", or nothing when it is more than a day away. */
function startsIn(iso: string, now: Date) {
  const min = differenceInMinutes(bizDate(iso), now);
  if (min < 0) return "Now";
  if (min < 1) return "Starting now";
  if (min < 60) return `In ${min} min`;
  return min < 24 * 60 ? `In ${Math.floor(min / 60)} h${min % 60 && min < 180 ? ` ${min % 60} min` : ""}` : null;
}

function DashboardOverview() {
  const { user, profile, businessId, permissions } = useAuth();
  const canManage = profile?.features?.bookings_enabled !== false && permissions.bookings !== false;
  const saveStatus = useBookingStatus();
  const [now, setNow] = useState(() => bizDate());
  const [chart, setChart] = useState<"revenue" | "bookings">("revenue");
  const bizId = businessId ?? user?.id ?? "";
  const currency = profile?.currency ?? "USD";
  const [rawBookings, setAllBookings] = useState<BookingRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const multiLocation = profile?.features?.multi_location_enabled !== false;
  const [loading, setLoading] = useState(true);

  const load = async () => {
      const [{ data: bookings }, { data: svcs }, { data: locs }] = await Promise.all([
        fetchAllRows((from, to) =>
          supabase
            .from("bookings")
            .select("id, customer_name, customer_email, customer_phone, client_ref, staff_name, duration_minutes, starts_at, status, service_id, location_id, created_at, visit_id")
            .eq("user_id", bizId)
            .order("starts_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        supabase
          .from("services")
          .select("id, name, price_cents, location_id, has_time, has_schedule")
          .eq("user_id", bizId),
        supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
      ]);
      setAllBookings((bookings ?? []) as unknown as BookingRow[]);
      setServices((svcs ?? []) as unknown as ServiceRow[]);
      setLocations((locs ?? []) as unknown as LocationRow[]);
      setLoading(false);
  };
  useEffect(() => {
    if (!user) return;
    void load();
    const clock = window.setInterval(() => setNow(bizDate()), 60_000);
    // Coming back to the tab brings in bookings made meanwhile.
    const onVisible = () => { if (document.visibilityState === "visible") { setNow(bizDate()); void load(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(clock); document.removeEventListener("visibilitychange", onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bizId]);

  const changeStatus = async (b: Visit<BookingRow>, status: "confirmed" | "completed") => {
    if (!(await saveStatus(b.id, status, b.visit_id))) return;
    const changed = new Set(b.parts.map((p) => p.id));
    setAllBookings((list) => list.map((x) => (changed.has(x.id) ? { ...x, status } : x)));
  };

  const serviceMap = useMemo(() => {
    const m = new Map<string, ServiceRow>();
    services.forEach((s) => m.set(s.id, s));
    return m;
  }, [services]);

  const allBookings = useMemo(() => {
    // A salon visit counts once, whatever number of services it has.
    const visits = collapseVisits(rawBookings);
    if (locationFilter === "all") return visits;
    return visits.filter((b) => {
      const loc = b.location_id ?? (b.service_id ? serviceMap.get(b.service_id)?.location_id ?? null : null);
      return loc === locationFilter;
    });
  }, [rawBookings, serviceMap, locationFilter]);


  const earned = useCallback((b: Visit<BookingRow>) =>
    b.status === "cancelled" ? 0 : b.parts.reduce((sum, p) => sum + ((p.service_id && serviceMap.get(p.service_id)?.price_cents) || 0), 0), [serviceMap]);

  const stats = useMemo(() => {
    const now = bizDate();
    const monthStart = bizDate(now.getFullYear(), now.getMonth(), 1);
    const upcoming = allBookings.filter((b) => bizDate(b.starts_at) >= now && b.status !== "cancelled");
    const thisMonth = allBookings.filter((b) => bizDate(b.created_at) >= monthStart);
    const revenueMonth = thisMonth.reduce((sum, b) => sum + earned(b), 0);
    const revenueTotal = allBookings.reduce((sum, b) => sum + earned(b), 0);
    const uniqueClients = new Set(allBookings.map((b) => b.client_ref ?? (b.customer_email || b.customer_name).toLowerCase())).size;
    return {
      total: allBookings.length,
      thisMonth: thisMonth.length,
      upcoming: upcoming.length,
      pending: allBookings.filter((b) => b.status === "pending").length,
      confirmed: allBookings.filter((b) => b.status === "confirmed").length,
      completed: allBookings.filter((b) => b.status === "completed").length,
      cancelled: allBookings.filter((b) => b.status === "cancelled").length,
      revenueMonth,
      revenueTotal,
      uniqueClients,
      avgBooking: allBookings.length ? Math.round(revenueTotal / allBookings.length) : 0,
    };
  }, [allBookings, earned]);

  const dailySeries = useMemo(() => {
    const days: { date: string; label: string; bookings: number; revenue: number }[] = [];
    const start = startOfDay(subDays(bizDate(), 29));
    for (let i = 0; i < 30; i++) {
      const d = startOfDay(subDays(bizDate(), 29 - i));
      days.push({
        date: format(d, "yyyy-MM-dd"),
        label: format(d, "MMM d"),
        bookings: 0,
        revenue: 0,
      });
    }
    const idx = new Map(days.map((d, i) => [d.date, i]));
    allBookings.forEach((b) => {
      const d = startOfDay(bizDate(b.created_at));
      if (d < start) return;
      const key = format(d, "yyyy-MM-dd");
      const i = idx.get(key);
      if (i === undefined) return;
      days[i].bookings += 1;
      days[i].revenue += earned(b) / 100;
    });
    return days;
  }, [allBookings, earned]);


  const serviceBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; bookings: number; revenue: number }>();
    allBookings.flatMap((b) => b.parts).forEach((b) => {
      const s = b.service_id ? serviceMap.get(b.service_id) : null;
      const name = s?.name ?? "Other";
      const cur = map.get(name) ?? { name, bookings: 0, revenue: 0 };
      cur.bookings += 1;
      if (b.status !== "cancelled" && s) cur.revenue += s.price_cents / 100;
      map.set(name, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.bookings - a.bookings).slice(0, 6);
  }, [allBookings, serviceMap]);

  const agenda = useMemo(() => {
    const active = allBookings
      .filter((b) => b.status !== "cancelled")
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    const from = startOfDay(now), to = endOfDay(now);
    const open = active.filter((b) => b.status !== "completed" && addMinutes(bizDate(b.starts_at), b.duration_minutes) > now);
    const later = active.filter((b) => bizDate(b.starts_at) > to);
    return {
      today: active.filter((b) => bizDate(b.starts_at) >= from && bizDate(b.starts_at) <= to),
      next: open[0] as Visit<BookingRow> | undefined,
      pending: active.filter((b) => b.status === "pending" && bizDate(b.starts_at) >= from),
      later,
    };
  }, [allBookings, now]);

  const hasTime = (b: BookingRow) => {
    const service = b.service_id ? serviceMap.get(b.service_id) : undefined;
    return service?.has_time !== false && service?.has_schedule !== false;
  };
  const what = (b: Visit<BookingRow>) =>
    b.parts.length > 1 ? visitSummary(b.parts.map((p) => ({ name: (p.service_id && serviceMap.get(p.service_id)?.name) || "Service", staff: p.staff_name }))) :
    [b.service_id && serviceMap.get(b.service_id)?.name, b.staff_name && `with ${b.staff_name}`].filter(Boolean).join(" ") || "No service";
  /** Opens that booking, for people who may see the Bookings page. */
  const bookingLink = (b: BookingRow, className: string, children: ReactNode) =>
    canManage ? <Link to="/dashboard/bookings" search={{ booking: b.id }} className={className}>{children}</Link> : <div className={className}>{children}</div>;
  const row = (b: Visit<BookingRow>, when: string, action?: ReactNode, day?: string) => (
    <div key={b.id} className="flex items-center gap-2 pr-4 transition-colors hover:bg-secondary/40 sm:pr-5">
      {bookingLink(b, "flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4 sm:gap-4 sm:pl-5", (
        <>
          <span className="w-[4.75rem] shrink-0 text-sm font-semibold">{when}{day && <span className="block text-xs font-normal text-muted-foreground">{day}</span>}</span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-sm font-medium">{b.customer_name}</span><BookingStatusBadge status={b.status} /></span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{what(b)}</span>
          </span>
        </>
      ))}
      {action}
    </div>
  );

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-7 md:mb-10">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Today</h1>
          <p className="text-sm text-muted-foreground mt-1">{format(now, "EEEE, MMMM d")}</p>
        </div>
        <div className="flex items-center sm:justify-end gap-2 flex-wrap">
        {multiLocation && locations.length > 0 && (
          <Select value={locationFilter} onValueChange={setLocationFilter}>
            <SelectTrigger className="rounded-xl w-[200px]"><SelectValue placeholder="All locations" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All locations</SelectItem>
              {locations.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {canManage && (
          <Button asChild className="hidden rounded-xl md:inline-flex"><Link to="/dashboard/bookings" search={{ add: true }}><Plus className="mr-1 h-4 w-4" /> Add booking</Link></Button>
        )}
        {user && (

          <Button asChild variant="outline" className="rounded-xl">
            <Link to="/book/$businessId" params={{ businessId: profile?.slug || bizId }} target="_blank">
              <span className="hidden sm:inline">View public page</span>
              <span className="sm:hidden">Public page</span> <ExternalLink className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        )}
        </div>
      </div>


      {loading ? (
        <div className="glass rounded-2xl p-12 mb-10 text-center text-sm text-muted-foreground">Loading...</div>
      ) : (
      <div className="mb-10 grid gap-4 xl:grid-cols-12 xl:grid-rows-[auto_1fr] items-start">
        <section aria-label="Next client" className="glass-strong rounded-2xl p-5 md:p-6 xl:col-span-8 min-w-0">
          {agenda.next ? (
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Next client{hasTime(agenda.next) && startsIn(agenda.next.starts_at, now) ? ` · ${startsIn(agenda.next.starts_at, now)}` : ""}</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{agenda.next.customer_name}</p>
                <p className="mt-1 text-sm">{formatWhen(agenda.next.starts_at, hasTime(agenda.next))} · {what(agenda.next)}</p>
                {agenda.next.customer_phone && <a href={`tel:${agenda.next.customer_phone.replace(/[^\d+]/g, "")}`} className="mt-1 inline-block text-sm text-muted-foreground hover:text-foreground">{agenda.next.customer_phone}</a>}
              </div>
              {canManage && <Button asChild variant="outline" className="rounded-xl"><Link to="/dashboard/bookings" search={{ booking: agenda.next.id }}>Open booking</Link></Button>}
            </div>
          ) : (
            <div className="py-4 text-center">
              <Calendar className="mx-auto mb-3 h-9 w-9 text-muted-foreground" />
              <p className="font-medium">No upcoming bookings</p>
              <p className="mt-1 text-sm text-muted-foreground">{services.length ? "Share your booking page to get the next one." : "Add a service first, then share your booking page."}</p>
              {services.length === 0 && permissions.services !== false && <Button asChild className="mt-4 rounded-xl"><Link to="/dashboard/services"><Plus className="mr-2 h-4 w-4" /> Add a service</Link></Button>}
            </div>
          )}
        </section>

        <section className="glass-strong overflow-hidden rounded-2xl xl:col-span-4 xl:row-span-2 min-w-0">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="font-semibold">Waiting for you to confirm</h2>
            {agenda.pending.length > 0 && <span className="text-sm text-muted-foreground">{agenda.pending.length}</span>}
          </div>
          {agenda.pending.length === 0 ? (
            <p className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4" /> Nothing waiting. You're all caught up.</p>
          ) : (
            <div className="divide-y divide-border">
              {agenda.pending.slice(0, 5).map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  {bookingLink(b, "min-w-0 flex-1", (
                    <>
                      <span className="block truncate text-sm font-medium">{b.customer_name}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{formatWhen(b.starts_at, hasTime(b))}</span>
                      <span className="block truncate text-xs text-muted-foreground">{what(b)}</span>
                    </>
                  ))}
                  {canManage && <Button size="sm" className="rounded-lg" aria-label={`Confirm ${b.customer_name}`} onClick={() => void changeStatus(b, "confirmed")}>Confirm</Button>}
                </div>
              ))}
              {canManage && agenda.pending.length > 5 && <Link to="/dashboard/bookings" search={{ status: "pending" }} className="block px-5 py-3 text-sm font-medium hover:bg-secondary/40">See all {agenda.pending.length}</Link>}
            </div>
          )}
        </section>

        <div className="space-y-4 xl:col-span-8 min-w-0">
          <section className="glass-strong overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <h2 className="font-semibold">Today's appointments</h2>
              <span className="text-sm text-muted-foreground">{agenda.today.length}</span>
            </div>
            {agenda.today.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">Nothing booked for today.</p>
            ) : (
              <div className="divide-y divide-border">
                {agenda.today.map((b) => row(b, hasTime(b) ? format(bizDate(b.starts_at), "h:mm a") : "Any time",
                  canManage && b.status === "confirmed" ? <Button size="sm" variant="outline" className="rounded-lg" aria-label={`Mark ${b.customer_name} done`} onClick={() => void changeStatus(b, "completed")}>Done</Button> : undefined))}
              </div>
            )}
          </section>
          {agenda.later.length > 0 && (
            <section className="glass-strong overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between px-5 py-3 border-b border-border">
                <h2 className="font-semibold">Coming up</h2>
                {canManage && <Button asChild variant="ghost" size="sm"><Link to="/dashboard/bookings">View all</Link></Button>}
              </div>
              <div className="divide-y divide-border">{agenda.later.slice(0, 5).map((b) => row(b, hasTime(b) ? format(bizDate(b.starts_at), "h:mm a") : "Any time", undefined, formatWhen(b.starts_at, false)))}</div>
            </section>
          )}
        </div>
      </div>
      )}

      <h2 className="mb-4 text-xl font-semibold tracking-tight">Your business</h2>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard icon={Calendar} label="Bookings this month" value={stats.thisMonth} sub={`${stats.total} all time`} />
        <StatCard icon={DollarSign} label="Revenue this month" value={formatMoney(stats.revenueMonth, currency)} sub={`${formatMoney(stats.revenueTotal, currency)} total`} tone="success" />
        <StatCard icon={Users} label="Unique clients" value={stats.uniqueClients} sub={`${formatMoney(stats.avgBooking, currency)} avg / booking`} />
        <StatCard icon={Clock} label="Upcoming" value={stats.upcoming} sub={`${stats.pending} pending`} />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4 mb-8">
        <MiniStat icon={CheckCircle2} label="Confirmed" value={stats.confirmed} tone="success" />
        <MiniStat icon={TrendingUp} label="Completed" value={stats.completed} />
        <MiniStat icon={Clock} label="Pending" value={stats.pending} tone="warning" />
        <MiniStat icon={XCircle} label="Cancelled" value={stats.cancelled} tone="destructive" />
      </div>

      <div className="grid xl:grid-cols-12 gap-4 mb-8">
        <div className="glass rounded-2xl p-5 xl:col-span-8 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-foreground">Last 30 days</h2>
            <div className="flex rounded-full bg-secondary p-0.5 text-xs font-medium">
              {(["revenue", "bookings"] as const).map((k) => (
                <button key={k} type="button" aria-pressed={chart === k} onClick={() => setChart(k)} className={`rounded-full px-3 py-1.5 capitalize transition-colors ${chart === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{k}</button>
              ))}
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="gTrend" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} interval={6} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  formatter={(v: number) => (chart === "revenue" ? [formatMoney(Math.round(v * 100), currency), "Revenue"] : [v, "Bookings"])}
                  contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12, color: "var(--foreground)" }}
                  itemStyle={{ color: "var(--foreground)" }}
                />
                <Area type="monotone" dataKey={chart} stroke="var(--foreground)" fill="url(#gTrend)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass rounded-2xl p-5 xl:col-span-4 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-foreground">Revenue by service</h2>
            <span className="text-xs text-muted-foreground">Share of total revenue</span>
          </div>
          {serviceBreakdown.filter((s) => s.revenue > 0).length === 0 ? (
            <p className="text-sm text-muted-foreground">No revenue recorded yet.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {(() => {
                const totalRev = serviceBreakdown.reduce((acc, x) => acc + x.revenue, 0);
                return serviceBreakdown.map((s) => {
                  const pct = totalRev > 0 ? (s.revenue / totalRev) * 100 : 0;
                  return (
                    <li key={s.name}>
                      <div className="flex items-center justify-between mb-1 gap-2">
                        <span className="font-medium truncate pr-2">{s.name}</span>
                        <span className="text-muted-foreground font-mono text-xs whitespace-nowrap">
                          {formatMoney(Math.round(s.revenue * 100), currency)} · {s.bookings} · <span className="text-foreground font-semibold">{pct.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-secondary overflow-hidden">
                        <div className="h-full bg-gradient-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </li>
                  );
                });
              })()}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  sub: string;
  tone?: "success";
}) {
  return (
    <div className="glass rounded-2xl p-4 md:p-5 min-h-32 sm:min-h-0">
      <div className="flex items-center gap-2 text-muted-foreground text-xs mb-3">
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <p className={`font-semibold text-2xl ${tone === "success" ? "text-success" : ""}`}>{value}</p>
      <p className="text-xs text-muted-foreground mt-1">{sub}</p>
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  tone?: "success" | "warning" | "destructive";
}) {
  const colorClass =
    tone === "success"
      ? "text-success"
      : tone === "warning"
        ? "text-warning"
        : tone === "destructive"
          ? "text-destructive"
          : "";
  return (
    <div className="glass rounded-xl p-3 md:p-4 flex items-center gap-3 min-w-0">
      <div className={`h-9 w-9 rounded-lg bg-secondary flex items-center justify-center ${colorClass}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-lg font-semibold ${colorClass}`}>{value}</p>
      </div>
    </div>
  );
}
