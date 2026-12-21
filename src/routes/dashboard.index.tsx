import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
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
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { format, isToday, isTomorrow, subDays, startOfDay } from "date-fns";
import { formatMoney } from "@/lib/currency";

export const Route = createFileRoute("/dashboard/")({
  component: DashboardOverview,
});

interface BookingRow {
  id: string;
  customer_name: string;
  customer_email: string;
  starts_at: string;
  status: string;
  service_id: string | null;
  location_id: string | null;
  created_at: string;
}

interface ServiceRow {
  id: string;
  name: string;
  price_cents: number;
  location_id?: string | null;
}

interface LocationRow { id: string; name: string }


function formatWhen(iso: string) {
  const d = new Date(iso);
  if (isToday(d)) return `Today · ${format(d, "h:mm a")}`;
  if (isTomorrow(d)) return `Tomorrow · ${format(d, "h:mm a")}`;
  return format(d, "MMM d · h:mm a");
}


function DashboardOverview() {
  const { user, profile, businessId } = useAuth();
  const bizId = businessId ?? user?.id ?? "";
  const currency = profile?.currency ?? "USD";
  const [rawBookings, setAllBookings] = useState<BookingRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const multiLocation = profile?.features?.multi_location_enabled !== false;
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const [{ data: bookings }, { data: svcs }, { data: locs }] = await Promise.all([
        fetchAllRows((from, to) =>
          supabase
            .from("bookings")
            .select("id, customer_name, customer_email, starts_at, status, service_id, location_id, created_at")
            .eq("user_id", bizId)
            .order("starts_at", { ascending: false })
            .order("id")
            .range(from, to),
        ),
        supabase
          .from("services")
          .select("id, name, price_cents, location_id")
          .eq("user_id", bizId),
        supabase.from("locations").select("id, name").eq("user_id", bizId).order("name"),
      ]);
      setAllBookings((bookings ?? []) as unknown as BookingRow[]);
      setServices((svcs ?? []) as unknown as ServiceRow[]);
      setLocations((locs ?? []) as unknown as LocationRow[]);
      setLoading(false);
    })();
  }, [bizId]);

  const serviceMap = useMemo(() => {
    const m = new Map<string, ServiceRow>();
    services.forEach((s) => m.set(s.id, s));
    return m;
  }, [services]);

  const allBookings = useMemo(() => {
    if (locationFilter === "all") return rawBookings;
    return rawBookings.filter((b) => {
      const loc = b.location_id ?? (b.service_id ? serviceMap.get(b.service_id)?.location_id ?? null : null);
      return loc === locationFilter;
    });
  }, [rawBookings, serviceMap, locationFilter]);


  const stats = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const earned = (b: BookingRow) => {
      if (!b.service_id) return 0;
      if (b.status === "cancelled") return 0;
      return serviceMap.get(b.service_id)?.price_cents ?? 0;
    };
    const upcoming = allBookings.filter((b) => new Date(b.starts_at) >= now && b.status !== "cancelled");
    const thisMonth = allBookings.filter((b) => new Date(b.created_at) >= monthStart);
    const revenueMonth = thisMonth.reduce((sum, b) => sum + earned(b), 0);
    const revenueTotal = allBookings.reduce((sum, b) => sum + earned(b), 0);
    const uniqueClients = new Set(allBookings.map((b) => b.customer_email.toLowerCase())).size;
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
  }, [allBookings, serviceMap]);

  const dailySeries = useMemo(() => {
    const days: { date: string; label: string; bookings: number; revenue: number }[] = [];
    const start = startOfDay(subDays(new Date(), 29));
    for (let i = 0; i < 30; i++) {
      const d = startOfDay(subDays(new Date(), 29 - i));
      days.push({
        date: format(d, "yyyy-MM-dd"),
        label: format(d, "MMM d"),
        bookings: 0,
        revenue: 0,
      });
    }
    const idx = new Map(days.map((d, i) => [d.date, i]));
    allBookings.forEach((b) => {
      const d = startOfDay(new Date(b.created_at));
      if (d < start) return;
      const key = format(d, "yyyy-MM-dd");
      const i = idx.get(key);
      if (i === undefined) return;
      days[i].bookings += 1;
      if (b.status !== "cancelled" && b.service_id) {
        days[i].revenue += (serviceMap.get(b.service_id)?.price_cents ?? 0) / 100;
      }
    });
    return days;
  }, [allBookings, serviceMap]);


  const serviceBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; bookings: number; revenue: number }>();
    allBookings.forEach((b) => {
      const s = b.service_id ? serviceMap.get(b.service_id) : null;
      const name = s?.name ?? "Other";
      const cur = map.get(name) ?? { name, bookings: 0, revenue: 0 };
      cur.bookings += 1;
      if (b.status !== "cancelled" && s) cur.revenue += s.price_cents / 100;
      map.set(name, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.bookings - a.bookings).slice(0, 6);
  }, [allBookings, serviceMap]);

  const upcomingList = useMemo(
    () =>
      allBookings
        .filter((b) => new Date(b.starts_at) >= new Date() && b.status !== "cancelled")
        .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
        .slice(0, 8),
    [allBookings],
  );

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-start gap-4 mb-7 md:mb-10">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl xl:text-4xl font-semibold tracking-tight">Overview</h1>
          <p className="text-sm text-muted-foreground mt-1">Your booking activity at a glance.</p>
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
            <span className="text-xs text-muted-foreground">Bookings & revenue</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 5, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="gBookings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--success))" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="hsl(var(--success))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" fontSize={11} interval={4} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "hsl(var(--foreground))",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: "hsl(var(--foreground))" }} />
                <Area type="monotone" dataKey="bookings" stroke="hsl(var(--primary))" fill="url(#gBookings)" strokeWidth={2} />
                <Area type="monotone" dataKey="revenue" stroke="hsl(var(--success))" fill="url(#gRevenue)" strokeWidth={2} />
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

      <div className="glass-strong rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="font-semibold">Upcoming bookings</h2>
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard/bookings">View all →</Link>
          </Button>
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Loading...</div>
        ) : upcomingList.length === 0 ? (
          <div className="p-12 text-center">
            <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="font-medium">No upcoming bookings yet</p>
            <p className="text-sm text-muted-foreground mt-1">Share your booking link to start receiving bookings.</p>
            <Button asChild className="mt-4 rounded-xl">
              <Link to="/dashboard/services">
                <Plus className="mr-2 h-4 w-4" /> Add a service
              </Link>
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {upcomingList.map((b) => (
              <Link
                key={b.id}
                to="/dashboard/bookings"
                className="flex items-center justify-between p-4 hover:bg-secondary/40 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-gradient-primary flex items-center justify-center text-sm font-semibold text-primary-foreground">
                    {b.customer_name.split(" ").map((n) => n[0]).slice(0, 2).join("")}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{b.customer_name}</p>
                    <p className="text-xs text-muted-foreground">{formatWhen(b.starts_at)}</p>
                  </div>
                </div>
                <StatusBadge status={b.status} />
              </Link>
            ))}
          </div>
        )}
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

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    confirmed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    pending: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
    cancelled: "bg-destructive/15 text-destructive",
    completed: "bg-muted text-muted-foreground",
  };
  return <span className={`text-xs px-2 py-1 rounded-md ${styles[status] ?? styles.pending}`}>{status}</span>;
}
