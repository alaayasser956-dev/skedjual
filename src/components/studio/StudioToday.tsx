import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, differenceInMinutes, format, isSameDay, isTomorrow, startOfDay } from "date-fns";
import { Check, ChevronRight, ExternalLink, Loader2, Plus, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/currency";
import {
  classesToFinish, clientsToRenew, fetchActivePackages, fetchClassPay, fetchPayouts, fetchSessionCounts, fetchSessions, sessionsLeftLabel, studioErrorMessage,
  type ClassSession, type Renewal, type SessionCount,
} from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { ClassRoster } from "./ClassRoster";
import { SellPackageDialog } from "./SellPackageDialog";
import { StudioHeader } from "./StudioGate";
import { monthDate, monthKey, monthTotal } from "./pay";
import { useStudioRefs } from "./useStudioRefs";

/** How far back unfinished attendance is still brought up. */
const LOOK_BACK_DAYS = 14;

/** The first page of a studio, for the team and for an instructor (who sees only their own classes). */
export function StudioToday() {
  const { businessId, instructor, profile, membership, permissions } = useAuth();
  const features = profile?.features ?? {};
  const currency = profile?.currency ?? "USD";
  const isStaff = !instructor;
  const packagesOn = isStaff && features.studio_packages_enabled !== false;
  const payOn = isStaff && features.studio_commission_enabled !== false && (!membership || membership.access === "full");
  const scanOn = isStaff && features.qr_enabled !== false && permissions.scan === true;
  const { instructors, rooms } = useStudioRefs(businessId);
  const [now, setNow] = useState(() => new Date());
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [counts, setCounts] = useState<Record<string, SessionCount>>({});
  const [renewals, setRenewals] = useState<Renewal[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [pay, setPay] = useState<{ soFar: number; owed: number } | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  const [openSession, setOpenSession] = useState<ClassSession | null>(null);
  const [selling, setSelling] = useState<Renewal | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    const today = startOfDay(new Date());
    const from = addDays(today, -LOOK_BACK_DAYS), to = addDays(today, 8);
    try {
      const [s, c] = await Promise.all([fetchSessions(businessId, from, to), fetchSessionCounts(businessId, from, to)]);
      setSessions(s.filter((x) => x.status === "scheduled")); setCounts(c);
      setState("ok");
    } catch { setState("failed"); return; }
    if (packagesOn) {
      const list = clientsToRenew(await fetchActivePackages(businessId), new Date()).slice(0, 50);
      if (list.length) {
        const { data } = await supabase.from("imported_clients").select("id, name").in("id", list.map((r) => r.clientId));
        setNames(Object.fromEntries((data ?? []).map((r) => [r.id, r.name])));
      }
      setRenewals(list);
    }
    if (payOn) {
      const thisMonth = monthKey(new Date()), lastMonth = monthKey(new Date(), -1);
      try {
        const [rows, payouts] = await Promise.all([fetchClassPay(businessId, addDays(monthDate(lastMonth), -1), addDays(new Date(), 1)), fetchPayouts(businessId)]);
        const paid = new Set(payouts.filter((p) => p.month === lastMonth).map((p) => p.employee_id));
        setPay({ soFar: monthTotal(rows.filter((r) => r.month === thisMonth)).cents, owed: monthTotal(rows.filter((r) => r.month === lastMonth && !paid.has(r.instructor_id))).cents });
      } catch { setPay(null); }
    }
  }, [businessId, packagesOn, payOn]);
  useEffect(() => {
    void load();
    const clock = window.setInterval(() => setNow(new Date()), 60_000);
    const onVisible = () => { if (document.visibilityState === "visible") { setNow(new Date()); void load(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(clock); document.removeEventListener("visibilitychange", onVisible); };
  }, [load]);

  const ends = (s: ClassSession) => Date.parse(s.starts_at) + s.duration_minutes * 60_000;
  const todays = sessions.filter((s) => isSameDay(new Date(s.starts_at), now));
  const later = sessions.filter((s) => Date.parse(s.starts_at) > now.getTime() && !isSameDay(new Date(s.starts_at), now)).slice(0, 5);
  const next = sessions.find((s) => ends(s) > now.getTime());
  const unfinished = useMemo(() => classesToFinish(sessions, counts, now).reverse(), [sessions, counts, now]);
  const cap = (s: ClassSession) => counts[s.id]?.capacity ?? s.capacity;
  const nameOf = (id: string | null) => instructors.find((i) => i.id === id)?.name;
  const roomOf = (id: string | null) => rooms.find((r) => r.id === id)?.name;
  const open = (s: ClassSession) => setOpenSession({ ...s, capacity: cap(s) });

  const markAll = async (s: ClassSession) => {
    setBusy(s.id);
    const { error } = await supabase.rpc("studio_mark_all_attended", { p_session_id: s.id });
    if (error) toast.error(studioErrorMessage(error));
    else toast.success(`Everyone in ${s.name} is marked as here`);
    await load();
    setBusy(null);
  };

  if (state === "loading") return <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (state === "failed") return <p className="py-20 text-center text-sm text-muted-foreground">Couldn't load today's classes. <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => void load()}>Try again</button></p>;

  const row = (s: ClassSession, showDay = false) => {
    const c = counts[s.id];
    const booked = c?.booked ?? 0;
    const over = ends(s) <= now.getTime();
    const start = new Date(s.starts_at);
    return (
      <li key={s.id}>
        <button type="button" onClick={() => open(s)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-secondary/40 sm:gap-4 sm:px-5">
          <span className="w-[4.75rem] shrink-0 text-sm font-semibold">{format(start, "h:mm a")}{showDay && <span className="block text-xs font-normal text-muted-foreground">{isTomorrow(start) ? "Tomorrow" : format(start, "EEE, MMM d")}</span>}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{s.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{[isStaff && (nameOf(s.instructor_id) ?? "No instructor"), roomOf(s.room_id), `${s.duration_minutes} min`].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="shrink-0 text-right text-xs text-muted-foreground">{over ? `${c?.attended ?? 0} of ${booked} came` : booked >= cap(s) ? "Full" : `${booked} of ${cap(s)}`}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </li>
    );
  };

  const nextStart = next && new Date(next.starts_at);
  const minutes = nextStart ? differenceInMinutes(nextStart, now) : 0;
  const happening = !!nextStart && nextStart <= now;
  const nextCount = next ? counts[next.id] : undefined;
  const nextOpen = nextCount ? nextCount.booked - nextCount.attended - nextCount.absent : 0;
  const hasSide = packagesOn || payOn;

  return (
    <div>
      <StudioHeader title="Today" subtitle={format(now, "EEEE, MMMM d")}>
        {isStaff && (
          <>
            {scanOn && <Button asChild variant="outline" className="rounded-xl"><Link to="/dashboard/scan"><ScanLine className="mr-2 h-4 w-4" /> Scan ticket</Link></Button>}
            <Button asChild variant="outline" className="rounded-xl"><Link to="/book/$businessId" params={{ businessId: profile?.slug || (businessId ?? "") }} target="_blank">Booking page <ExternalLink className="ml-2 h-4 w-4" /></Link></Button>
            <Button asChild className="hidden rounded-xl md:inline-flex"><Link to="/dashboard/studio/classes" search={{ add: true }}><Plus className="mr-1 h-4 w-4" /> Add class</Link></Button>
          </>
        )}
      </StudioHeader>

      <div className="grid items-start gap-4 xl:grid-cols-12">
        <div className={`min-w-0 space-y-4 ${hasSide ? "xl:col-span-8" : "xl:col-span-12"}`}>
          <section aria-label="Next class" className="glass-strong rounded-2xl p-5 md:p-6">
            {next && nextStart ? (
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{happening ? "Happening now" : `Next class${minutes < 60 ? ` in ${Math.max(1, minutes)} min` : ""}`}</p>
                  <p className="mt-2 text-2xl font-semibold tracking-tight md:text-3xl">{next.name}</p>
                  <p className="mt-1 text-sm">{[`${isSameDay(nextStart, now) ? "Today" : isTomorrow(nextStart) ? "Tomorrow" : format(nextStart, "EEE, MMM d")} at ${format(nextStart, "h:mm a")}`, isStaff && nameOf(next.instructor_id), roomOf(next.room_id)].filter(Boolean).join(" · ")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{nextCount?.booked ?? 0} of {cap(next)} booked{happening && nextCount ? `, ${nextCount.attended} here` : ""}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {happening && nextOpen > 0 && <Button className="rounded-xl" disabled={busy !== null} onClick={() => void markAll(next)}>{busy === next.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />} Everyone is here</Button>}
                  <Button variant="outline" className="rounded-xl" onClick={() => open(next)}>{happening ? "Open list" : "See who's coming"}</Button>
                </div>
              </div>
            ) : (
              <div className="py-4 text-center">
                <p className="font-medium">No classes in the next week</p>
                <p className="mt-1 text-sm text-muted-foreground">{isStaff ? "Add a class and share your booking page." : "Classes you are given show up here."}</p>
                {isStaff && <Button asChild className="mt-4 rounded-xl"><Link to="/dashboard/studio/classes" search={{ add: true }}><Plus className="mr-1 h-4 w-4" /> Add class</Link></Button>}
              </div>
            )}
          </section>

          {unfinished.length > 0 && (
            <section className="glass-strong overflow-hidden rounded-2xl">
              <div className="border-b border-border px-5 py-4">
                <h2 className="font-semibold">Attendance to finish</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Sessions{payOn || !isStaff ? " and pay" : ""} only count once you say who came.</p>
              </div>
              <ul className="divide-y divide-border">
                {unfinished.slice(0, 6).map(({ session: s, open: left }) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3.5 sm:px-5">
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{format(new Date(s.starts_at), isSameDay(new Date(s.starts_at), now) ? "'Today' h:mm a" : "EEE, MMM d · h:mm a")} · {left} not marked</p></div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => open(s)}>Open list</Button>
                      <Button size="sm" variant="outline" className="rounded-lg" disabled={busy !== null} onClick={() => void markAll(s)}>{busy === s.id && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Everyone came</Button>
                    </div>
                  </li>
                ))}
                {unfinished.length > 6 && <li className="px-5 py-3 text-xs text-muted-foreground">And {unfinished.length - 6} more in Schedule.</li>}
              </ul>
            </section>
          )}

          <section className="glass-strong overflow-hidden rounded-2xl">
            <h2 className="border-b border-border px-5 py-4 font-semibold">Today's classes</h2>
            {todays.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No classes today.</p> : <ul className="divide-y divide-border">{todays.map((s) => row(s))}</ul>}
          </section>

          {later.length > 0 && (
            <section className="glass-strong overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between border-b border-border px-5 py-4"><h2 className="font-semibold">Coming up</h2><Link to="/dashboard/studio/classes" className="text-sm font-medium underline-offset-2 hover:underline">Schedule</Link></div>
              <ul className="divide-y divide-border">{later.map((s) => row(s, true))}</ul>
            </section>
          )}
        </div>

        {hasSide && (
          <div className="min-w-0 space-y-4 xl:col-span-4">
            {packagesOn && (
              <section className="glass-strong overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between border-b border-border px-5 py-4"><h2 className="font-semibold">Clients to renew</h2>{renewals.length > 0 && <span className="text-sm text-muted-foreground">{renewals.length}</span>}</div>
                {renewals.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Nobody is running out of sessions.</p> : (
                  <ul className="divide-y divide-border">
                    {renewals.slice(0, 8).map((r) => (
                      <li key={r.clientId} className="flex items-center justify-between gap-3 px-5 py-3">
                        <div className="min-w-0"><p className="truncate text-sm font-medium">{names[r.clientId] ?? "Client"}</p><p className="text-xs text-muted-foreground">{r.left === 0 ? "No sessions left" : [sessionsLeftLabel(r.left), r.expiresAt && `ends ${format(new Date(r.expiresAt), "MMM d")}`].filter(Boolean).join(", ")}</p></div>
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setSelling(r)}>Renew</Button>
                      </li>
                    ))}
                    {renewals.length > 8 && <li className="px-5 py-3 text-xs text-muted-foreground">And {renewals.length - 8} more.</li>}
                  </ul>
                )}
              </section>
            )}
            {payOn && pay && (
              <Link to="/dashboard/studio/team" className="glass-strong flex items-center justify-between gap-3 rounded-2xl p-5 transition-colors hover:bg-secondary/40">
                <span>
                  <span className="block font-semibold">Instructor pay</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{formatMoney(pay.soFar, currency)} so far in {format(now, "MMMM")}</span>
                  {pay.owed > 0 && <span className="block text-sm font-medium">{formatMoney(pay.owed, currency)} to pay for {format(monthDate(monthKey(now, -1)), "MMMM")}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            )}
          </div>
        )}
      </div>

      <ClassRoster
        session={openSession}
        instructorName={openSession ? nameOf(openSession.instructor_id) : undefined}
        roomName={openSession ? roomOf(openSession.room_id) : undefined}
        onClose={() => setOpenSession(null)}
        onChanged={() => void load()}
      />
      <SellPackageDialog client={selling ? { id: selling.clientId, name: names[selling.clientId] ?? "this client" } : null} suggestedId={selling?.packageId} onClose={() => setSelling(null)} onSold={() => void load()} />
    </div>
  );
}
