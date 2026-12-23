import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, addMonths, endOfMonth, format, isSameDay, isSameMonth, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight, List, Loader2, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { ClassRoster } from "@/components/studio/ClassRoster";
import { ClassForm } from "@/components/studio/ClassForm";
import { useStudioRefs } from "@/components/studio/useStudioRefs";
import { fetchSessionCounts, fetchSessions, type ClassSession, type SessionCount } from "@/lib/studio";

type View = "day" | "week" | "month";

export const Route = createFileRoute("/dashboard/studio/classes")({
  validateSearch: (s: Record<string, unknown>): { view?: View; date?: string; add?: boolean } => {
    const v = s["view"];
    const d = s["date"];
    return {
      ...(v === "day" || v === "week" || v === "month" ? { view: v } : {}),
      ...(typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d } : {}),
      ...(s["add"] === true || s["add"] === "true" ? { add: true } : {}),
    };
  },
  head: () => ({ meta: [{ title: "Schedule | SKEDJUAL" }] }),
  component: () => <StudioGate><ClassesPage /></StudioGate>,
});

const ALL = "all";

function ClassesPage() {
  const { businessId, instructor, profile } = useAuth();
  const bookingsOn = !instructor && profile?.features?.bookings_enabled !== false;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // A day fits a phone; the week needs a wider screen.
  const view: View = search.view ?? (window.innerWidth < 768 ? "day" : "week");
  const anchor = useMemo(() => {
    if (search.date) {
      const [y = 0, m = 1, d = 1] = search.date.split("-").map(Number);
      return new Date(y, m - 1, d);
    }
    return startOfDay(new Date());
  }, [search.date]);
  const { instructors, rooms, locations } = useStudioRefs(businessId);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [counts, setCounts] = useState<Record<string, SessionCount>>({});
  const [loading, setLoading] = useState(true);
  const [instructorFilter, setInstructorFilter] = useState(ALL);
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [openSession, setOpenSession] = useState<ClassSession | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClassSession | null>(null);
  const [formDate, setFormDate] = useState<Date>(anchor);

  const range = useMemo(() => {
    if (view === "day") return { from: anchor, to: addDays(anchor, 1) };
    if (view === "week") { const from = startOfWeek(anchor, { weekStartsOn: 1 }); return { from, to: addDays(from, 7) }; }
    const from = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
    return { from, to: addDays(startOfWeek(endOfMonth(anchor), { weekStartsOn: 1 }), 7) };
  }, [view, anchor]);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const [s, c] = await Promise.all([fetchSessions(businessId, range.from, range.to), fetchSessionCounts(businessId, range.from, range.to)]);
      setSessions(s); setCounts(c);
    } catch { setSessions([]); }
    setLoading(false);
  }, [businessId, range]);
  useEffect(() => { void load(); }, [load]);

  const go = (next: { view?: View; date?: Date }) =>
    navigate({ to: ".", search: { view: next.view ?? view, date: format(next.date ?? anchor, "yyyy-MM-dd") } });
  const step = (dir: 1 | -1) =>
    go({ date: view === "day" ? addDays(anchor, dir) : view === "week" ? addDays(anchor, 7 * dir) : addMonths(anchor, dir) });

  const classTypes = useMemo(() => [...new Set(sessions.map((s) => s.class_type).filter((t): t is string => !!t))].sort(), [sessions]);
  const visible = sessions.filter((s) =>
    (instructorFilter === ALL || s.instructor_id === instructorFilter) && (typeFilter === ALL || s.class_type === typeFilter));
  const nameOf = (id: string | null) => instructors.find((i) => i.id === id)?.name ?? (instructor && id === instructor.id ? instructor.name : undefined);
  const roomOf = (id: string | null) => rooms.find((r) => r.id === id)?.name;
  const days = useMemo(() => {
    const out: Date[] = [];
    for (let d = range.from; d.getTime() < range.to.getTime(); d = addDays(d, 1)) out.push(d);
    return out;
  }, [range]);

  const title = view === "day" ? format(anchor, "EEEE, MMM d, yyyy")
    : view === "week" ? `${format(range.from, "MMM d")} – ${format(addDays(range.to, -1), "MMM d, yyyy")}`
    : format(anchor, "MMMM yyyy");

  const openNew = (d: Date) => { setEditing(null); setFormDate(d); setFormOpen(true); };
  // "Add class" on other pages opens the form here through the address.
  useEffect(() => {
    if (!search.add) return;
    if (!instructor) openNew(anchor);
    void navigate({ to: ".", search: ({ add: _add, ...rest }) => rest, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.add]);

  const Card = ({ s, compact = false }: { s: ClassSession; compact?: boolean }) => {
    const c = counts[s.id];
    const cap = c?.capacity ?? s.capacity;
    const booked = c?.booked ?? 0;
    const full = booked >= cap;
    const cancelled = s.status === "cancelled";
    if (compact) {
      return (
        <button onClick={() => setOpenSession({ ...s, capacity: cap })} className={`w-full text-left rounded-md px-1.5 py-1 text-[11px] leading-tight truncate ${cancelled ? "bg-destructive/10 text-muted-foreground line-through" : full ? "bg-warning/15" : "bg-primary/10 hover:bg-primary/15"}`}>
          <span className="font-medium">{format(new Date(s.starts_at), "h:mm a")}</span> {s.name}
        </button>
      );
    }
    return (
      <button onClick={() => setOpenSession({ ...s, capacity: cap })} className={`w-full text-left rounded-xl border p-3 transition-colors ${cancelled ? "border-border opacity-60" : "border-border hover:border-primary/50 hover:bg-secondary/40"}`}>
        <p className={`font-medium text-sm line-clamp-2 break-words ${cancelled ? "line-through" : ""}`}>{s.name}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{format(new Date(s.starts_at), "h:mm a")} · {s.duration_minutes} min</p>
        <span className={`inline-block mt-1 text-xs px-1.5 py-0.5 rounded-md ${cancelled ? "bg-destructive/15 text-destructive" : full ? "bg-warning/15 text-warning" : "bg-success/15 text-success"}`}>
          {cancelled ? "Cancelled" : `${booked} of ${cap}`}
        </span>
        <p className="text-xs text-muted-foreground truncate">{[nameOf(s.instructor_id), roomOf(s.room_id), s.kind === "private" ? "Private" : s.class_type].filter(Boolean).join(" · ")}</p>
      </button>
    );
  };

  return (
    <div>
      <StudioHeader title="Schedule" subtitle={instructor ? "Your classes. Tap one to see who's coming." : "Tap a class to see who's coming."}>
        {!instructor && (
          <>
            {bookingsOn && <Button asChild variant="outline" className="rounded-xl"><Link to="/dashboard/bookings"><List className="mr-2 h-4 w-4" /> All bookings</Link></Button>}
            <Button onClick={() => openNew(anchor)} className="rounded-xl"><Plus className="mr-1 h-4 w-4" /> Add class</Button>
          </>
        )}
      </StudioHeader>

      <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-4">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="rounded-xl" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" className="rounded-xl" onClick={() => go({ date: startOfDay(new Date()) })}>Today</Button>
          <Button variant="outline" size="icon" className="rounded-xl" aria-label="Next" onClick={() => step(1)}><ChevronRight className="h-4 w-4" /></Button>
          <h2 className="font-semibold ml-1 text-sm sm:text-base">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {!instructor && instructors.length > 0 && (
            <Select value={instructorFilter} onValueChange={setInstructorFilter}>
              <SelectTrigger className="rounded-xl w-[170px]" aria-label="Instructor filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All instructors</SelectItem>
                {instructors.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {classTypes.length > 0 && (
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="rounded-xl w-[150px]" aria-label="Class type filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All types</SelectItem>
                {classTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Tabs value={view} onValueChange={(v) => go({ view: v as View })}>
            <TabsList className="bg-secondary/60">
              <TabsTrigger value="day">Day</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
              <TabsTrigger value="month">Month</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {loading && sessions.length === 0 ? (
        <div className="glass rounded-2xl p-12 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : view === "day" ? (
        <div className="glass rounded-2xl p-4 md:p-5">
          {visible.length === 0 ? <p className="text-sm text-muted-foreground text-center py-10">No classes on this day.</p> : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{visible.map((s) => <Card key={s.id} s={s} />)}</div>
          )}
        </div>
      ) : view === "week" ? (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {days.map((d) => {
            const list = visible.filter((s) => isSameDay(new Date(s.starts_at), d));
            return (
              <div key={d.toISOString()} className={`glass rounded-2xl p-2.5 min-w-0 ${isSameDay(d, new Date()) ? "ring-1 ring-primary/50" : ""}`}>
                <button className="w-full flex md:flex-col items-center md:items-start justify-between gap-1 px-1 pb-2 text-left" onClick={() => go({ view: "day", date: d })}>
                  <span className="text-xs text-muted-foreground">{format(d, "EEE")}</span>
                  <span className="text-sm font-semibold">{format(d, "MMM d")}</span>
                </button>
                <div className="space-y-2">
                  {list.map((s) => <Card key={s.id} s={s} />)}
                  {list.length === 0 && <p className="text-xs text-muted-foreground px-1 py-2">No classes</p>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="glass rounded-2xl p-2 md:p-3 overflow-x-auto">
          <div className="grid grid-cols-7 gap-1 min-w-[640px]">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="text-xs text-muted-foreground px-2 py-1">{d}</div>)}
            {days.map((d) => {
              const list = visible.filter((s) => isSameDay(new Date(s.starts_at), d));
              return (
                <div key={d.toISOString()} className={`min-h-24 rounded-lg border border-border p-1.5 ${isSameMonth(d, anchor) ? "" : "opacity-45"} ${isSameDay(d, new Date()) ? "border-primary/60" : ""}`}>
                  <button className="text-xs font-medium px-1 hover:underline" onClick={() => go({ view: "day", date: d })}>{format(d, "d")}</button>
                  <div className="mt-1 space-y-1">
                    {list.slice(0, 4).map((s) => <Card key={s.id} s={s} compact />)}
                    {list.length > 4 && <button className="text-[11px] text-muted-foreground px-1" onClick={() => go({ view: "day", date: d })}>+{list.length - 4} more</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ClassRoster
        session={openSession}
        instructorName={openSession ? nameOf(openSession.instructor_id) : undefined}
        roomName={openSession ? roomOf(openSession.room_id) : undefined}
        onClose={() => setOpenSession(null)}
        onChanged={load}
        onEdit={instructor ? undefined : (s) => {
          const original = sessions.find((x) => x.id === s.id) ?? s;
          setOpenSession(null); setEditing(original); setFormOpen(true);
        }}
      />
      {businessId && !instructor && (
        <ClassForm
          open={formOpen} onOpenChange={setFormOpen} bizId={businessId} editing={editing} defaultDate={formDate}
          instructors={instructors} rooms={rooms} locations={locations} classTypes={classTypes} onSaved={load}
        />
      )}
    </div>
  );
}
