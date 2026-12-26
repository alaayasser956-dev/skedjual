import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { addDays, differenceInCalendarDays, format } from "date-fns";
import { CalendarPlus, Loader2, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StudioGate, StudioHeader } from "@/components/studio/StudioGate";
import { ClassEditor, type EditorTarget } from "@/components/studio/ClassEditor";
import { useStudioRefs } from "@/components/studio/useStudioRefs";
import { fetchSessions, studioErrorMessage } from "@/lib/studio";
import { groupClasses, PLAN_DAYS, planChanges, slotsLabel, type PlannedClass } from "@/lib/studio-plan";
import { countBooked, saveWeeklyClass, stopClassDates } from "@/lib/studio-plan-save";
import { bizDate } from "@/lib/business-clock";

export const Route = createFileRoute("/dashboard/studio/class-list")({
  head: () => ({ meta: [{ title: "Classes | SKEDJUAL" }] }),
  component: () => <StudioGate staffOnly><ClassListPage /></StudioGate>,
});

/** A weekly class with less than this left is offered more dates. */
const ENDING_DAYS = 21;

function ClassListPage() {
  const { businessId } = useAuth();
  const { instructors, rooms, locations } = useStudioRefs(businessId);
  const [classes, setClasses] = useState<PlannedClass[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [stopping, setStopping] = useState<{ planned: PlannedClass; people: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    const now = bizDate();
    try {
      setClasses(groupClasses(await fetchSessions(businessId, now, addDays(now, 730)), now));
      setState("ok");
    } catch { setState("failed"); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  const extend = async (c: PlannedClass) => {
    setBusy(c.key);
    try {
      const until = addDays(c.last, PLAN_DAYS);
      const plan = planChanges(c, c.slots, until, bizDate());
      await saveWeeklyClass(c, {}, {
        name: c.base.name, description: c.base.description, class_type: c.base.class_type, kind: c.base.kind, instructor_id: c.base.instructor_id, room_id: c.base.room_id,
        location_id: c.base.location_id, duration_minutes: c.base.duration_minutes, capacity: c.base.capacity, price_cents: c.base.price_cents,
      }, plan);
      toast.success(`${c.base.name} now runs until ${format(until, "MMM d")}`);
    } catch (err) { toast.error(studioErrorMessage(err as Error)); }
    await load();
    setBusy(null);
  };

  const askStop = (c: PlannedClass) => {
    setStopping({ planned: c, people: null });
    countBooked(c.sessions).then((people) => setStopping((s) => (s?.planned === c ? { ...s, people } : s))).catch(() => { /* the question still stands without the number */ });
  };

  const stop = async (c: PlannedClass) => {
    setStopping(null);
    setBusy(c.key);
    try {
      const emailed = await stopClassDates(c.sessions);
      toast.success(emailed ? `${c.base.name} stopped. We emailed ${emailed} ${emailed === 1 ? "client" : "clients"}.` : `${c.base.name} stopped`);
    } catch (err) { toast.error(studioErrorMessage(err as Error)); }
    await load();
    setBusy(null);
  };

  const edit = (c: PlannedClass) => setTarget(c.weekly ? { mode: "weekly", planned: c } : { mode: "date", session: c.sessions[0]! });

  const row = (c: PlannedClass) => {
    const teacher = instructors.find((i) => i.id === c.base.instructor_id)?.name ?? "No instructor yet";
    const ending = c.weekly && differenceInCalendarDays(c.last, bizDate()) < ENDING_DAYS;
    return (
      <li key={c.key} className="flex items-center gap-2 pr-3">
        <button type="button" onClick={() => edit(c)} className="min-w-0 flex-1 px-4 py-4 text-left transition-colors hover:bg-secondary/40 sm:px-5">
          <span className="block truncate font-medium">{c.base.name}</span>
          <span className="block text-sm">{c.weekly ? slotsLabel(c.slots) : format(bizDate(c.base.starts_at), "EEEE, MMM d 'at' h:mm a")}</span>
          <span className="block text-xs text-muted-foreground">{[teacher, `${c.base.duration_minutes} min`, `${c.base.capacity} ${c.base.capacity === 1 ? "spot" : "spots"}`, c.weekly && `Until ${format(c.last, "MMM d")}`].filter(Boolean).join(" · ")}</span>
        </button>
        {busy === c.key ? <Loader2 className="mx-3 h-4 w-4 animate-spin" /> : (
          <>
            {ending && <Button size="sm" variant="outline" className="shrink-0 rounded-lg" disabled={busy !== null} onClick={() => void extend(c)}>Add 3 months</Button>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`More actions for ${c.base.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => edit(c)}>Edit</DropdownMenuItem>
                {c.weekly && <DropdownMenuItem disabled={busy !== null} onSelect={() => void extend(c)}>Add 3 months</DropdownMenuItem>}
                <DropdownMenuItem disabled={busy !== null} onSelect={() => askStop(c)} className="text-destructive focus:text-destructive">{c.weekly ? "Stop this class" : "Cancel this class"}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </li>
    );
  };

  const section = (title: string, list: PlannedClass[]) => list.length > 0 && (
    <section className="glass-strong overflow-hidden rounded-2xl">
      <h2 className="border-b border-border px-4 py-4 font-semibold sm:px-5">{title}</h2>
      <ul className="divide-y divide-border">{list.map(row)}</ul>
    </section>
  );

  const add = <Button className="rounded-xl" onClick={() => setTarget({ mode: "new", date: bizDate() })}><Plus className="mr-1 h-4 w-4" /> Add class</Button>;

  return (
    <div className="mx-auto max-w-4xl">
      <StudioHeader title="Classes" subtitle="What you teach every week, and one-time classes.">{classes.length > 0 && add}</StudioHeader>
      {state === "loading" ? <div className="flex justify-center py-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      : state === "failed" ? <p className="py-20 text-center text-sm text-muted-foreground">Couldn't load your classes. <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => void load()}>Try again</button></p>
      : classes.length === 0 ? (
        <div className="glass-strong rounded-2xl p-10 text-center">
          <CalendarPlus className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium">Add your first class</p>
          <p className="mb-5 mt-1 text-sm text-muted-foreground">Pick the days and time once. It repeats every week and clients can book it.</p>
          {add}
        </div>
      ) : <div className="space-y-4">{section("Every week", classes.filter((c) => c.weekly))}{section("One time", classes.filter((c) => !c.weekly).sort((a, b) => Date.parse(a.base.starts_at) - Date.parse(b.base.starts_at)))}</div>}

      <ClassEditor target={target} onClose={() => setTarget(null)} onSaved={() => void load()} instructors={instructors} rooms={rooms} locations={locations} />

      <AlertDialog open={stopping !== null} onOpenChange={(v) => !v && setStopping(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{stopping?.planned.weekly ? "Stop" : "Cancel"} {stopping?.planned.base.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {stopping?.planned.weekly ? `All ${stopping.planned.sessions.length} upcoming dates are cancelled. Past classes and attendance stay.` : "Clients can't book it anymore."}
              {stopping?.people ? ` We email everyone who is booked (${stopping.people} ${stopping.people === 1 ? "booking" : "bookings"}).` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Keep it</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => stopping && void stop(stopping.planned)}>{stopping?.planned.weekly ? "Stop class" : "Cancel class"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
