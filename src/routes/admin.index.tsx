import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Calendar, CheckCircle2, Clock, Users, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all";

export const Route = createFileRoute("/admin/")({
  component: AdminOverview,
});

interface Stats {
  totalAccounts: number;
  pendingAccounts: number;
  activeAccounts: number;
  totalBookings: number;
  bookingsThisMonth: number;
  pendingBookings: number;
  confirmedBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  totalServices: number;
}

function AdminOverview() {
  const [s, setS] = useState<Stats | null>(null);
  const [topAccounts, setTopAccounts] = useState<{ business_name: string | null; email: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const [
        { data: profiles },
        { count: totalBookings },
        { count: bookingsThisMonth },
        { count: pendingBookings },
        { count: confirmedBookings },
        { count: completedBookings },
        { count: cancelledBookings },
        { count: totalServices },
        { data: bookingsByAcc },
      ] = await Promise.all([
        supabase.from("profiles").select("id, business_name, email, approval_status, is_active"),
        supabase.from("bookings").select("*", { count: "exact", head: true }),
        supabase.from("bookings").select("*", { count: "exact", head: true }).gte("created_at", monthStart.toISOString()),
        supabase.from("bookings").select("*", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("bookings").select("*", { count: "exact", head: true }).eq("status", "confirmed"),
        supabase.from("bookings").select("*", { count: "exact", head: true }).eq("status", "completed"),
        supabase.from("bookings").select("*", { count: "exact", head: true }).eq("status", "cancelled"),
        supabase.from("services").select("*", { count: "exact", head: true }),
        fetchAllRows((from, to) => supabase.from("bookings").select("user_id").order("id").range(from, to)),
      ]);

      const profileMap = new Map<string, { business_name: string | null; email: string }>();
      (profiles ?? []).forEach((p) => profileMap.set(p.id, { business_name: p.business_name, email: p.email }));

      const counts = new Map<string, number>();
      (bookingsByAcc ?? []).forEach((b) => counts.set(b.user_id, (counts.get(b.user_id) ?? 0) + 1));
      const top = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([uid, count]) => ({
          business_name: profileMap.get(uid)?.business_name ?? null,
          email: profileMap.get(uid)?.email ?? "(unknown)",
          count,
        }));

      setS({
        totalAccounts: profiles?.length ?? 0,
        pendingAccounts: profiles?.filter((p) => p.approval_status === "pending").length ?? 0,
        activeAccounts: profiles?.filter((p) => p.approval_status === "approved" && p.is_active).length ?? 0,
        totalBookings: totalBookings ?? 0,
        bookingsThisMonth: bookingsThisMonth ?? 0,
        pendingBookings: pendingBookings ?? 0,
        confirmedBookings: confirmedBookings ?? 0,
        completedBookings: completedBookings ?? 0,
        cancelledBookings: cancelledBookings ?? 0,
        totalServices: totalServices ?? 0,
      });
      setTopAccounts(top);
      setLoading(false);
    })();
  }, []);

  if (loading || !s) return <div className="glass rounded-2xl p-12 text-center text-sm text-muted-foreground">Loading analytics…</div>;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Admin overview</h1>
        <p className="text-sm text-muted-foreground mt-1">Platform-wide analytics across all accounts.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <Stat icon={Users} label="Total accounts" value={s.totalAccounts} sub={`${s.activeAccounts} active`} />
        <Stat icon={Clock} label="Pending approvals" value={s.pendingAccounts} sub="Awaiting review" tone={s.pendingAccounts > 0 ? "warning" : undefined} />
        <Stat icon={Calendar} label="Total bookings" value={s.totalBookings} sub={`${s.bookingsThisMonth} this month`} />
        <Stat icon={CheckCircle2} label="Completed" value={s.completedBookings} sub={`${s.confirmedBookings} confirmed`} tone="success" />
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-8">
        <div className="glass rounded-2xl p-5">
          <h2 className="font-semibold mb-4">Bookings by status</h2>
          <div className="space-y-2 text-sm">
            <Row label="Pending" value={s.pendingBookings} />
            <Row label="Confirmed" value={s.confirmedBookings} />
            <Row label="Completed" value={s.completedBookings} />
            <Row label="Cancelled" value={s.cancelledBookings} icon={<XCircle className="h-3.5 w-3.5 text-destructive" />} />
          </div>
        </div>

        <div className="glass rounded-2xl p-5">
          <h2 className="font-semibold mb-4">Top accounts by bookings</h2>
          {topAccounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bookings yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {topAccounts.map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{a.business_name || a.email}</p>
                    <p className="text-xs text-muted-foreground truncate">{a.email}</p>
                  </div>
                  <span className="text-sm font-mono">{a.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub, tone }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number | string; sub?: string; tone?: "success" | "warning" }) {
  return (
    <div className="glass rounded-2xl p-5">
      <div className="flex items-center gap-2 text-muted-foreground text-xs mb-3">
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <p className={`text-3xl font-semibold ${tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : ""}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </div>
  );
}

function Row({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-2 text-muted-foreground">{icon}{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
