import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { addDays, format } from "date-fns";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchSessions, studioErrorMessage, type ClassKind, type ClassSession, type Instructor, type StudioRoom } from "@/lib/studio";
import { PLAN_DAYS, planChanges, planDates, slotKey, slotsLabel, timeLabel, type PlannedClass, type Slot } from "@/lib/studio-plan";
import { addClassDates, emailMoved, saveWeeklyClass, type ClassFields } from "@/lib/studio-plan-save";
import { bizDate } from "@/lib/business-clock";

/** A new class, every date of a weekly class, or one single date. */
export type EditorTarget = { mode: "new"; date: Date } | { mode: "weekly"; planned: PlannedClass } | { mode: "date"; session: ClassSession };

const NONE = "none";
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LENGTHS = [30, 45, 50, 55, 60, 75, 90, 120];
const day = (d: Date) => format(d, "yyyy-MM-dd");
const parseDay = (v: string) => { const [y = 0, m = 1, d = 1] = v.split("-").map(Number); return bizDate(y, m - 1, d); };
const validDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && parseDay(v).getFullYear() > 2000;

export function ClassEditor({ target, onClose, onSaved, instructors, rooms, locations }: {
  target: EditorTarget | null;
  onClose: () => void;
  onSaved: () => void;
  instructors: Instructor[];
  rooms: StudioRoom[];
  locations: { id: string; name: string }[];
}) {
  if (!target) return null;
  const key = target.mode === "weekly" ? target.planned.key : target.mode === "date" ? target.session.id : "new";
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="glass-strong max-h-[92dvh] max-w-lg overflow-y-auto" {...(target.mode === "date" ? {} : { "aria-describedby": undefined })}>
        <EditorForm key={key} {...{ target, onClose, onSaved, instructors, rooms, locations }} />
      </DialogContent>
    </Dialog>
  );
}

function EditorForm({ target, onClose, onSaved, instructors, rooms, locations }: Parameters<typeof ClassEditor>[0] & { target: EditorTarget }) {
  const { businessId, allowedLocationIds, profile } = useAuth();
  const roomsOn = profile?.features?.studio_rooms_enabled !== false && rooms.length > 0;
  const isNew = target.mode === "new";
  const base = target.mode === "weekly" ? target.planned.base : target.mode === "date" ? target.session : null;
  const firstDay = target.mode === "new" ? target.date : bizDate(target.mode === "date" ? target.session.starts_at : target.planned.sessions[0]!.starts_at);

  const [weekly, setWeekly] = useState(target.mode !== "date");
  const [name, setName] = useState(base?.name ?? "");
  const [slots, setSlots] = useState<Slot[]>(target.mode === "weekly" ? target.planned.slots : isNew ? [{ day: firstDay.getDay(), time: "09:00" }] : []);
  const [perDay, setPerDay] = useState(() => target.mode === "weekly" && !sameTime(target.planned.slots));
  const [date, setDate] = useState(day(firstDay));
  const [time, setTime] = useState(target.mode === "date" ? format(firstDay, "HH:mm") : "09:00");
  const [from, setFrom] = useState(day(firstDay));
  const [until, setUntil] = useState(day(target.mode === "weekly" ? target.planned.last : addDays(firstDay, PLAN_DAYS)));
  const [instructorId, setInstructorId] = useState(base?.instructor_id ?? NONE);
  const [capacity, setCapacity] = useState(String(base?.capacity ?? 8));
  const [duration, setDuration] = useState(String(base?.duration_minutes ?? 60));
  const [price, setPrice] = useState(String((base?.price_cents ?? 0) / 100));
  const [roomId, setRoomId] = useState(base?.room_id ?? NONE);
  // A branch account can only plan classes at its own branch.
  const [locationId, setLocationId] = useState(base ? base.location_id ?? NONE : allowedLocationIds?.[0] ?? NONE);
  const [classType, setClassType] = useState(base?.class_type ?? "");
  const [kind, setKind] = useState<ClassKind>(base?.kind ?? "group");
  const [description, setDescription] = useState(base?.description ?? "");
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [earlier, setEarlier] = useState<ClassSession[]>([]);

  // Classes this studio already ran, so adding one again takes a tap.
  useEffect(() => {
    if (!isNew || !businessId) return;
    fetchSessions(businessId, addDays(bizDate(), -90), addDays(bizDate(), PLAN_DAYS)).then((all) => {
      const byName = new Map<string, ClassSession>();
      for (const s of all) byName.set(s.name.trim().toLowerCase(), s);
      setEarlier([...byName.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8));
    }).catch(() => { /* typing the class still works */ });
  }, [isNew, businessId]);

  const copy = (s: ClassSession) => {
    setName(s.name); setInstructorId(s.instructor_id ?? NONE); setCapacity(String(s.capacity)); setDuration(String(s.duration_minutes)); setPrice(String(s.price_cents / 100));
    setRoomId(s.room_id ?? NONE); setClassType(s.class_type ?? ""); setKind(s.kind); setDescription(s.description ?? "");
    if (!allowedLocationIds) setLocationId(s.location_id ?? NONE);
  };

  const days = [...new Set(slots.map((s) => s.day))];
  const sharedTime = slots[0]?.time ?? time;
  const toggleDay = (d: number) => setSlots((prev) => {
    if (prev.some((s) => s.day === d)) return prev.length > 1 && days.length > 1 ? prev.filter((s) => s.day !== d) : prev;
    return [...prev, { day: d, time: prev[prev.length - 1]?.time ?? "09:00" }];
  });
  const changeFrom = (v: string) => {
    if (!validDay(v)) return setFrom(v);
    // The one chosen weekday follows the first day, and the last day keeps its distance.
    if (days.length === 1 && validDay(from) && parseDay(from).getDay() === days[0]) setSlots((prev) => prev.map((s) => ({ ...s, day: parseDay(v).getDay() })));
    setFrom(v); setUntil(day(addDays(parseDay(v), PLAN_DAYS)));
  };

  const room = rooms.find((r) => r.id === roomId);
  const cap = Math.max(1, Math.min(Math.round(Number(capacity)) || 1, 1000));
  const teacher = instructors.find((i) => i.id === instructorId)?.name;
  const unique = useMemo(() => [...new Map(slots.filter((s) => s.time).map((s) => [slotKey(s), s])).values()], [slots]);

  const plan = useMemo(() => {
    if (!weekly || !validDay(until)) return null;
    const now = bizDate();
    if (target.mode === "weekly") return planChanges(target.planned, unique, parseDay(until), now);
    return validDay(from) ? { add: planDates(unique, parseDay(from), parseDay(until), now), move: [], cancel: [] } : null;
  }, [weekly, until, from, unique, target]);
  const total = plan ? plan.add.length + (target.mode === "weekly" ? target.planned.sessions.length - plan.cancel.length : 0) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !businessId) return;
    const fields: ClassFields = {
      name: name.trim(), description: description.trim() || null, class_type: classType.trim() || null, kind,
      instructor_id: instructorId === NONE ? null : instructorId, room_id: roomId === NONE ? null : roomId, location_id: locationId === NONE ? null : locationId,
      duration_minutes: Math.max(5, Math.min(Number(duration) || 60, 600)), capacity: cap, price_cents: Math.max(0, Math.round((Number(price) || 0) * 100)),
    };
    if (!fields.name) return toast.error("Give the class a name");
    setSaving(true);
    try {
      let emailed = 0, failed = false;
      if (target.mode === "weekly") {
        if (!plan || total === 0) { setSaving(false); return void toast.error("Pick a later last day. To end this class, use Stop this class."); }
        const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => target.planned.base[k as keyof ClassFields] !== v)) as Partial<ClassFields>;
        ({ emailed, failed } = await saveWeeklyClass(target.planned, changed, fields, plan));
        toast.success("Class updated");
      } else if (weekly) {
        if (!plan?.add.length) { setSaving(false); return void toast.error("No dates fit between the first and last day"); }
        if (plan.add.length > 400) { setSaving(false); return void toast.error("That's too many dates at once. Pick an earlier last day."); }
        await addClassDates(businessId, fields, plan.add, crypto.randomUUID());
        toast.success(`${fields.name} added, ${plan.add.length} ${plan.add.length === 1 ? "date" : "dates"}`);
      } else {
        const start = validDay(date) ? parseDay(date) : new Date(NaN);
        const [h = NaN, m = NaN] = time.split(":").map(Number);
        start.setHours(h, m);
        if (Number.isNaN(start.getTime())) { setSaving(false); return void toast.error("Pick a day and time"); }
        if (target.mode === "date") {
          const { error } = await supabase.from("class_sessions").update({ ...fields, starts_at: start.toISOString() }).eq("id", target.session.id);
          if (error) throw error;
          if (start.getTime() !== Date.parse(target.session.starts_at)) ({ emailed, failed } = await emailMoved([target.session.id]));
          toast.success("Class updated");
        } else {
          await addClassDates(businessId, fields, [start], null);
          toast.success(`${fields.name} added`);
        }
      }
      if (failed) toast.error("The class changed, but some clients couldn't be emailed. Let them know yourself.");
      else if (emailed) toast.success(`We emailed ${emailed} ${emailed === 1 ? "client" : "clients"} about the change.`);
      onClose();
    } catch (err) {
      toast.error(studioErrorMessage(err as Error));
      setSaving(false);
    }
    onSaved();
  };

  const summary = weekly
    ? unique.length && plan ? `${slotsLabel(unique)}, ${total} ${total === 1 ? "date" : "dates"} until ${format(parseDay(until), "MMM d")}` : null
    : validDay(date) && time ? `${format(parseDay(date), "EEEE, MMM d")} at ${timeLabel(time)}` : null;
  const title = isNew ? "Add class" : target.mode === "weekly" ? "Edit weekly class" : "Edit this date";

  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle>{title}</DialogTitle>
        {target.mode === "date" && target.session.recurrence_group && (
          <DialogDescription>Only {format(firstDay, "EEEE, MMM d")} changes. To change every week, open <Link to="/dashboard/studio/class-list" className="font-medium text-foreground underline underline-offset-2">Classes</Link>.</DialogDescription>
        )}
      </DialogHeader>
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="ce-name">Class name</Label>
          <Input id="ce-name" required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder="Reformer Flow" className="rounded-xl" />
          {isNew && earlier.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Copy a class you already have">
              {earlier.map((s) => <button key={s.id} type="button" onClick={() => copy(s)} className={`max-w-full truncate rounded-full border px-3 py-1 text-xs ${s.name === name ? "border-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>{s.name}</button>)}
            </div>
          )}
        </div>

        {isNew && (
          <div className="grid grid-cols-2 gap-1 rounded-full bg-secondary/60 p-1" role="group" aria-label="How often">
            {([[true, "Every week"], [false, "One time"]] as const).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={weekly === v} onClick={() => setWeekly(v)} className={`h-9 rounded-full text-sm font-medium ${weekly === v ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{label}</button>
            ))}
          </div>
        )}

        {weekly ? (
          <>
            <div className="space-y-1.5">
              <Label>Days</Label>
              <div className="grid grid-cols-7 gap-1" role="group" aria-label="Days">
                {DAYS.map((d) => (
                  <button key={d} type="button" aria-pressed={days.includes(d)} onClick={() => toggleDay(d)}
                    className={`h-10 rounded-full border text-xs font-medium sm:text-sm ${days.includes(d) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary/70"}`}>{DAY[d]}</button>
                ))}
              </div>
            </div>
            {perDay ? (
              <div className="space-y-2">
                {DAYS.filter((d) => days.includes(d)).map((d) => (
                  <div key={d} className="flex items-start gap-3">
                    <span className="w-10 pt-2 text-sm font-medium">{DAY[d]}</span>
                    <div className="flex flex-1 flex-wrap gap-2">
                      {slots.map((s, i) => s.day === d && (
                        <span key={i} className="flex items-center">
                          <Input type="time" required aria-label={`${DAY[d]} time`} value={s.time} onChange={(e) => setSlots((prev) => prev.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} className="w-32 rounded-xl" />
                          {slots.filter((x) => x.day === d).length > 1 && <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Remove this ${DAY[d]} time`} onClick={() => setSlots((prev) => prev.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>}
                        </span>
                      ))}
                      <Button type="button" size="icon" variant="ghost" className="h-9 w-9" aria-label={`Add another ${DAY[d]} time`} onClick={() => setSlots((prev) => [...prev, { day: d, time: "18:00" }])}><Plus className="h-4 w-4" /></Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-end gap-3">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="ce-time">Time</Label>
                  <Input id="ce-time" type="time" required value={sharedTime} onChange={(e) => setSlots((prev) => prev.map((s) => ({ ...s, time: e.target.value })))} className="rounded-xl" />
                </div>
                <Button type="button" variant="ghost" className="rounded-xl" onClick={() => setPerDay(true)}>More times</Button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              {isNew && (
                <div className="space-y-1.5">
                  <Label htmlFor="ce-from">First day</Label>
                  <Input id="ce-from" type="date" required value={from} onChange={(e) => changeFrom(e.target.value)} className="rounded-xl" />
                </div>
              )}
              <div className={`space-y-1.5 ${isNew ? "" : "col-span-2"}`}>
                <Label htmlFor="ce-until">Last day</Label>
                <Input id="ce-until" type="date" required min={isNew ? from : day(bizDate())} value={until} onChange={(e) => setUntil(e.target.value)} className="rounded-xl" />
              </div>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="ce-date">Day</Label><Input id="ce-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl" /></div>
            <div className="space-y-1.5"><Label htmlFor="ce-time1">Time</Label><Input id="ce-time1" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="rounded-xl" /></div>
          </div>
        )}

        <div className="space-y-1.5">
          <Label>Instructor</Label>
          <Select value={instructorId} onValueChange={setInstructorId}>
            <SelectTrigger className="rounded-xl" aria-label="Instructor"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>No instructor yet</SelectItem>
              {instructors.filter((i) => i.is_active || i.id === instructorId).map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="ce-cap">Spots</Label><Input id="ce-cap" type="number" inputMode="numeric" min={1} max={1000} required value={capacity} onChange={(e) => setCapacity(e.target.value)} className="rounded-xl" /></div>
          <div className="space-y-1.5">
            <Label>Length</Label>
            <Select value={duration} onValueChange={setDuration}>
              <SelectTrigger className="rounded-xl" aria-label="Length"><SelectValue /></SelectTrigger>
              <SelectContent>{[...new Set([...LENGTHS, base?.duration_minutes ?? 60, Number(duration)])].sort((a, b) => a - b).map((n) => <SelectItem key={n} value={String(n)}>{n} min</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {roomsOn && room && cap > room.capacity && <p className="text-xs text-warning">{room.name} only fits {room.capacity}, so bookings stop at {room.capacity}.</p>}

        <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="flex items-center gap-1 text-sm font-medium">
          More options <ChevronDown className={`h-4 w-4 transition-transform ${more ? "rotate-180" : ""}`} />
        </button>
        {more && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="ce-price">Price without a package</Label><Input id="ce-price" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="rounded-xl" /></div>
            {roomsOn && (
              <div className="space-y-1.5">
                <Label>Room</Label>
                <Select value={roomId} onValueChange={(v) => { setRoomId(v); const picked = rooms.find((x) => x.id === v); if (picked && kind === "group" && isNew) setCapacity(String(picked.capacity)); }}>
                  <SelectTrigger className="rounded-xl" aria-label="Room"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>No room</SelectItem>{rooms.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}, {x.capacity} spots</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {locations.length > 0 && (
              <div className="space-y-1.5">
                <Label>Location</Label>
                <Select value={locationId} onValueChange={setLocationId}>
                  <SelectTrigger className="rounded-xl" aria-label="Location"><SelectValue /></SelectTrigger>
                  <SelectContent>{!allowedLocationIds && <SelectItem value={NONE}>No specific location</SelectItem>}{locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5"><Label htmlFor="ce-type">Class type</Label><Input id="ce-type" maxLength={80} value={classType} onChange={(e) => setClassType(e.target.value)} placeholder="Pilates, Yoga, HIIT" className="rounded-xl" /></div>
            <div className="space-y-1.5">
              <Label>Format</Label>
              <Select value={kind} onValueChange={(v) => { setKind(v as ClassKind); if (v === "private") setCapacity("1"); }}>
                <SelectTrigger className="rounded-xl" aria-label="Format"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="group">Group class</SelectItem><SelectItem value="private">Private session</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ce-desc">Description</Label><Textarea id="ce-desc" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-xl" /></div>
          </div>
        )}

        {summary && (
          <div className="rounded-2xl bg-secondary/60 px-4 py-3 text-sm">
            <p className="font-medium">{summary}</p>
            <p className="text-muted-foreground">{[teacher ? `With ${teacher}` : "No instructor yet", `${cap} ${cap === 1 ? "spot" : "spots"}`].join(", ")}</p>
            {target.mode === "weekly" && plan && plan.cancel.length > 0 && <p className="mt-1 text-destructive">{plan.cancel.length} planned {plan.cancel.length === 1 ? "date" : "dates"} will be cancelled.</p>}
          </div>
        )}
        {!isNew && <p className="text-xs text-muted-foreground">We email everyone booked if their class moves or is cancelled.</p>}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving} className="rounded-xl">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{isNew ? "Add class" : "Save changes"}</Button>
        </DialogFooter>
      </form>
    </>
  );
}

const sameTime = (slots: Slot[]) => slots.every((s) => s.time === slots[0]?.time);
