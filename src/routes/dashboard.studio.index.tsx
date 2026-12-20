import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { AlertTriangle, CalendarDays, CheckCircle2, Clock, Loader2, Users } from "lucide-react";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { ClassRoster } from "@/components/studio/ClassRoster";
import { useStudioRefs } from "@/components/studio/useStudioRefs";
import { fetchSessionCounts, fetchSessions, isPackageUsable, type ClassSession, type CustomerPackage, type SessionCount } from "@/lib/studio";

export const Route = createFileRoute("/dashboard/studio/")({
  head: () => ({ meta: [{ title: "Studio — Skedjual Studios" }] }),
  component: () => <StudioGate><StudioDashboard /></StudioGate>,
});

const PKG_COLS = "id, client_id, package_id, name, sessions_total, sessions_remaining, price_cents, purchased_at, expires_at, status";

function StudioDashboard() {
  const { businessId, instructor } = useAuth();
  const { instructors, rooms } = useStudioRefs(businessId);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [counts, setCounts] = useState<Record<string, SessionCount>>({});
  const [packages, setPackages] = useState<CustomerPackage[]>([]);
  const [clientNames, setClientNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [openSession, setOpenSession] = useState<ClassSession | null>(null);

  const today = useMemo(() => startOfDay(new Date()), []);
  const load = useCallback(async () => {
    if (!businessId) return;
    const to = addDays(today, 8);
    const [s, c] = await Promise.all([fetchSessions(businessId, today, to), fetchSessionCounts(businessId, today, to)]);
    setSessions(s.filter((x) => x.status === "scheduled")); setCounts(c);
    if (!instructor) {
      const all: CustomerPackage[] = [];
      for (let page = 0; page < 20; page += 1) {
        const { data } = await supabase.from("customer_packages").select(PKG_COLS).eq("user_id", businessId).eq("status", "active")
          .order("id").range(page * 1000, page * 1000 + 999);
        all.push(...((data ?? []) as unknown as CustomerPackage[]));
        if ((data ?? []).length < 1000) break;
      }
      const usable = all.filter((p) => isPackageUsable(p));
      setPackages(usable);
      const flagged = usable.filter((p) => isLow(p) || isExpiring(p)).map((p) => p.client_id);
      const ids = [...new Set(flagged)].slice(0, 200);
      if (ids.length) {
        const { data } = await supabase.from("imported_clients").select("id, name").in("id", ids);
        setClientNames(Object.fromEntries((data ?? []).map((r) => [r.id, r.name])));
      }
    }
    setLoading(false);
  }, [businessId, instructor, today]);
  useEffect(() => { void load(); }, [load]);

  const todays = sessions.filter((s) => isSameDay(new Date(s.starts_at), today));
  const upcoming = sessions.filter((s) => !isSameDay(new Date(s.starts_at), today)).slice(0, 12);
  const cap = (s: ClassSession) => counts[s.id]?.capacity ?? s.capacity;
  const spotsToday = todays.reduce((n, s) => n + Math.max(0, cap(s) - (counts[s.id]?.booked ?? 0)), 0);
  const attendedToday = todays.reduce((n, s) => n + (counts[s.id]?.attended ?? 0), 0);
  const bookedToday = todays.reduce((n, s) => n + (counts[s.id]?.booked ?? 0), 0);
  const activeCustomers = new Set(packages.map((p) => p.client_id)).size;
  const low = packages.filter(isLow).sort((a, b) => (a.sessions_remaining ?? 0) - (b.sessions_remaining ?? 0)).slice(0, 8);
  const expiring = packages.filter(isExpiring).sort((a, b) => Date.parse(a.expires_at ?? "") - Date.parse(b.expires_at ?? "")).slice(0, 8);
  const nameOf = (id: string | null) => instructors.find((i) => i.id === id)?.name;
  const roomOf = (id: string | null) => rooms.find((r) => r.id === id)?.name;

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const Row = ({ s, showDay = false }: { s: ClassSession; showDay?: boolean }) => {
    const booked = counts[s.id]?.booked ?? 0;
    const left = Math.max(0, cap(s) - booked);
    return (
      <button onClick={() => setOpenSession({ ...s, capacity: cap(s) })} className="w-full grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center rounded-xl border border-border px-3 py-2.5 text-left hover:bg-secondary/40">
        <span className="min-w-0">
          <span className="block text-sm font-medium truncate">{s.name}</span>
          <span className="block text-xs text-muted-foreground truncate">
            {format(new Date(s.starts_at), showDay ? "EEE, MMM d · h:mm a" : "h:mm a")} · {[nameOf(s.instructor_id), roomOf(s.room_id)].filter(Boolean).join(" · ") || `${s.duration_minutes} min`}
          </span>
        </span>
        <span className={`text-xs px-2 py-1 rounded-md shrink-0 ${left === 0 ? "bg-warning/15 text-warning" : "bg-success/15 text-success"}`}>
          {left === 0 ? "Full" : `${left} spot${left === 1 ? "" : "s"} left`}
        </span>
      </button>
    );
  };

  return (
    <div>
      <StudioHeader title="Studio" subtitle={instructor ? `Hi ${instructor.name} — here's your schedule.` : "Today's classes, attendance and customers to follow up."}>
        <Button asChild variant="outline" className="rounded-xl"><Link to="/dashboard/studio/classes">Open calendar</Link></Button>
      </StudioHeader>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4 mb-6">
        <Tile icon={CalendarDays} label="Today's classes" value={String(todays.length)} />
        <Tile icon={Clock} label="Available spots today" value={String(spotsToday)} />
        <Tile icon={CheckCircle2} label="Today's attendance" value={`${attendedToday}/${bookedToday}`} />
        {instructor
          ? <Tile icon={CalendarDays} label="Classes next 7 days" value={String(upcoming.length)} />
          : <Tile icon={Users} label="Active customers" value={String(activeCustomers)} />}
      </div>

      <div className="grid xl:grid-cols-12 gap-4">
        <section className="glass rounded-2xl p-5 xl:col-span-6 min-w-0">
          <h2 className="font-semibold mb-3">Today's classes</h2>
          {todays.length === 0 ? <p className="text-sm text-muted-foreground">No classes today.</p> : <div className="space-y-2">{todays.map((s) => <Row key={s.id} s={s} />)}</div>}
        </section>
        <section className="glass rounded-2xl p-5 xl:col-span-6 min-w-0">
          <h2 className="font-semibold mb-3">Upcoming classes</h2>
          {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Nothing scheduled in the next 7 days.</p> : <div className="space-y-2">{upcoming.map((s) => <Row key={s.id} s={s} showDay />)}</div>}
        </section>

        {!instructor && (
          <>
            <section className="glass rounded-2xl p-5 xl:col-span-4 min-w-0">
              <h2 className="font-semibold mb-3">Instructor schedules</h2>
              {instructors.filter((i) => i.is_active).length === 0 ? <p className="text-sm text-muted-foreground">No instructors yet. Add them in Studio setup.</p> : (
                <ul className="space-y-2.5 text-sm">
                  {instructors.filter((i) => i.is_active).map((i) => {
                    const mine = sessions.filter((s) => s.instructor_id === i.id);
                    const next = mine[0];
                    return (
                      <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                        <span className="min-w-0"><span className="block font-medium truncate">{i.name}</span>
                          <span className="block text-xs text-muted-foreground truncate">{next ? `Next: ${next.name} · ${format(new Date(next.starts_at), "EEE h:mm a")}` : "No classes this week"}</span></span>
                        <span className="text-xs text-muted-foreground shrink-0">{mine.filter((s) => isSameDay(new Date(s.starts_at), today)).length} today · {mine.length} this week</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            <section className="glass rounded-2xl p-5 xl:col-span-4 min-w-0">
              <h2 className="font-semibold mb-3 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-warning" /> Low remaining sessions</h2>
              {low.length === 0 ? <p className="text-sm text-muted-foreground">Nobody is running low.</p> : (
                <ul className="space-y-2 text-sm">
                  {low.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate"><span className="font-medium">{clientNames[p.client_id] ?? "Customer"}</span> <span className="text-muted-foreground">· {p.name}</span></span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-warning/15 text-warning shrink-0">{p.sessions_remaining} left</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="glass rounded-2xl p-5 xl:col-span-4 min-w-0">
              <h2 className="font-semibold mb-3">Packages expiring soon</h2>
              {expiring.length === 0 ? <p className="text-sm text-muted-foreground">Nothing expires in the next 14 days.</p> : (
                <ul className="space-y-2 text-sm">
                  {expiring.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate"><span className="font-medium">{clientNames[p.client_id] ?? "Customer"}</span> <span className="text-muted-foreground">· {p.name}</span></span>
                      <span className="text-xs text-muted-foreground shrink-0">{p.expires_at ? format(new Date(p.expires_at), "MMM d") : ""}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>

      <ClassRoster
        session={openSession}
        instructorName={openSession ? nameOf(openSession.instructor_id) : undefined}
        roomName={openSession ? roomOf(openSession.room_id) : undefined}
        onClose={() => setOpenSession(null)}
        onChanged={load}
      />
    </div>
  );
}

function isLow(p: CustomerPackage) { return p.sessions_total !== null && (p.sessions_remaining ?? 0) <= 2; }
function isExpiring(p: CustomerPackage) {
  return !!p.expires_at && Date.parse(p.expires_at) - Date.now() <= 14 * 86400000;
}

function Tile({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) {
  return (
    <div className="glass rounded-2xl p-4 md:p-5">
      <div className="flex items-center gap-2 text-muted-foreground text-xs"><Icon className="h-4 w-4" /> {label}</div>
      <p className="text-2xl md:text-3xl font-semibold mt-2">{value}</p>
    </div>
  );
}
