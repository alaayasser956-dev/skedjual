import { useEffect, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { ChevronDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/data-client";
import { useAuth } from "@/lib/auth-context";
import { callServer } from "@/lib/call-server";
import { studioNotifyClassMoved } from "@/lib/studio.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { weeklyOccurrences, type ClassKind, type ClassSession, type Instructor, type StudioRoom } from "@/lib/studio";

const NONE = "none";
/** How far a weekly class is planned when it has no end date of its own: about three months. */
const REPEAT_DAYS = 90;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ClassForm({
  open, onOpenChange, bizId, editing, defaultDate, instructors, rooms, locations, classTypes, onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  bizId: string;
  editing: ClassSession | null;
  defaultDate: Date;
  instructors: Instructor[];
  rooms: StudioRoom[];
  locations: { id: string; name: string }[];
  classTypes: string[];
  onSaved: () => void;
}) {
  const { allowedLocationIds, profile } = useAuth();
  const roomsOn = profile?.features?.studio_rooms_enabled !== false && rooms.length > 0;
  // A branch account can only plan classes at its own branch.
  const firstLocation = allowedLocationIds?.[0] ?? NONE;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [classType, setClassType] = useState("");
  const [kind, setKind] = useState<ClassKind>("group");
  const [instructorId, setInstructorId] = useState(NONE);
  const [roomId, setRoomId] = useState(NONE);
  const [locationId, setLocationId] = useState(NONE);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [duration, setDuration] = useState("60");
  const [capacity, setCapacity] = useState("8");
  const [price, setPrice] = useState("0");
  const [repeat, setRepeat] = useState(false);
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [until, setUntil] = useState("");
  const [scope, setScope] = useState<"one" | "following">("one");
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      const d = new Date(editing.starts_at);
      setName(editing.name); setDescription(editing.description ?? ""); setClassType(editing.class_type ?? "");
      setKind(editing.kind); setInstructorId(editing.instructor_id ?? NONE); setRoomId(editing.room_id ?? NONE);
      setLocationId(editing.location_id ?? NONE); setDate(format(d, "yyyy-MM-dd")); setTime(format(d, "HH:mm"));
      setDuration(String(editing.duration_minutes)); setCapacity(String(editing.capacity)); setPrice(String(editing.price_cents / 100));
    } else {
      setName(""); setDescription(""); setClassType(""); setKind("group"); setInstructorId(NONE); setRoomId(NONE); setLocationId(firstLocation);
      setDate(format(defaultDate, "yyyy-MM-dd")); setTime("09:00"); setDuration("60"); setCapacity("8"); setPrice("0");
      setWeekdays([defaultDate.getDay()]); setUntil(format(new Date(defaultDate.getTime() + REPEAT_DAYS * 86400000), "yyyy-MM-dd"));
    }
    setRepeat(false); setScope("one"); setMore(false);
  }, [open, editing, defaultDate, firstLocation]);

  const room = rooms.find((r) => r.id === roomId);

  /** The weekday and the last day of a repeat follow the first day. */
  const changeDate = (value: string) => {
    setDate(value);
    const [y = 0, m = 1, d = 1] = value.split("-").map(Number);
    const day = new Date(y, m - 1, d);
    if (editing || y < 2000 || Number.isNaN(day.getTime())) return;
    if (weekdays.length <= 1) setWeekdays([day.getDay()]);
    setUntil(format(new Date(day.getTime() + REPEAT_DAYS * 86400000), "yyyy-MM-dd"));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
    const [hh = 0, mm = 0] = time.split(":").map(Number);
    const start = new Date(y, m - 1, d, hh, mm);
    const cap = Math.max(1, Math.min(Number(capacity) || 1, 1000));
    if (Number.isNaN(start.getTime())) return toast.error("Pick a valid date and time.");
    const fields = {
      name: name.trim(), description: description.trim() || null, class_type: classType.trim() || null, kind,
      instructor_id: instructorId === NONE ? null : instructorId, room_id: roomId === NONE ? null : roomId,
      location_id: locationId === NONE ? null : locationId,
      duration_minutes: Math.max(5, Math.min(Number(duration) || 60, 600)), capacity: cap,
      price_cents: Math.max(0, Math.round((Number(price) || 0) * 100)),
    };
    setSaving(true);
    try {
      if (editing) {
        const delta = start.getTime() - new Date(editing.starts_at).getTime();
        const moved: string[] = [];
        if (scope === "following" && editing.recurrence_group) {
          const { data: rest, error } = await supabase
            .from("class_sessions").select("id, starts_at")
            .eq("recurrence_group", editing.recurrence_group).eq("status", "scheduled")
            .gte("starts_at", editing.starts_at).limit(500);
          if (error) throw error;
          for (const s of rest ?? []) {
            const { error: e2 } = await supabase.from("class_sessions")
              .update({ ...fields, starts_at: new Date(new Date(s.starts_at).getTime() + delta).toISOString() }).eq("id", s.id);
            if (e2) throw e2;
            if (delta !== 0) moved.push(s.id);
          }
        } else {
          const { error } = await supabase.from("class_sessions").update({ ...fields, starts_at: start.toISOString() }).eq("id", editing.id);
          if (error) throw error;
          if (delta !== 0) moved.push(editing.id);
        }
        toast.success("Class updated");
        // Everyone booked hears about the new time. The class is already moved, so a failed email is only reported.
        if (moved.length) void Promise.allSettled(moved.map((sessionId) => callServer(studioNotifyClassMoved({ data: { sessionId } })))).then((results) => {
          const emailed = results.reduce((n, x) => n + (x.status === "fulfilled" ? x.value.emailed : 0), 0);
          if (results.some((x) => x.status === "rejected")) toast.error("The class moved, but some clients couldn't be emailed. Let them know yourself.");
          else if (emailed) toast.success(`We emailed the new time to ${emailed} ${emailed === 1 ? "client" : "clients"}.`);
        });
      } else {
        let dates = [start];
        let group: string | null = null;
        if (repeat) {
          const [uy = 0, um = 1, ud = 1] = until.split("-").map(Number);
          dates = weeklyOccurrences(start, new Date(uy, um - 1, ud), weekdays, hh, mm);
          if (dates.length === 0) { setSaving(false); return toast.error("No dates match those weekdays before the end date."); }
          group = crypto.randomUUID();
        }
        const { error } = await supabase.from("class_sessions").insert(
          dates.map((dt) => ({ ...fields, user_id: bizId, recurrence_group: group, starts_at: dt.toISOString() })),
        );
        if (error) throw error;
        toast.success(dates.length > 1 ? `${dates.length} classes added` : "Class added");
      }
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : (err as { message?: string })?.message ?? "Could not save the class");
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="glass-strong max-h-[92dvh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? "Edit class" : "Add class"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cf-name">Class name</Label>
              <Input id="cf-name" required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder="Reformer Flow" className="rounded-xl" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Instructor</Label>
              <Select value={instructorId} onValueChange={setInstructorId}>
                <SelectTrigger className="rounded-xl" aria-label="Instructor"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No instructor yet</SelectItem>
                  {instructors.filter((i) => i.is_active || i.id === instructorId).map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-date">{repeat ? "First day" : "Day"}</Label>
              <Input id="cf-date" type="date" required value={date} onChange={(e) => changeDate(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cf-time">Time</Label>
              <Input id="cf-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="rounded-xl" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cf-cap">Spots</Label>
              <Input id="cf-cap" type="number" inputMode="numeric" min={1} max={1000} required value={capacity} onChange={(e) => setCapacity(e.target.value)} className="rounded-xl" />
              {roomsOn && room && Number(capacity) > room.capacity && <p className="text-xs text-warning">{room.name} only fits {room.capacity}, so bookings stop at {room.capacity}.</p>}
            </div>
          </div>

          {!editing && (
            <div className="space-y-3 rounded-2xl border border-border p-4">
              <label className="flex items-center justify-between gap-3 text-sm font-medium">
                Repeat every week <Switch checked={repeat} onCheckedChange={setRepeat} aria-label="Repeat every week" />
              </label>
              {repeat && (
                <>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
                    {DAYS.map((label, i) => (
                      <button type="button" key={label} aria-pressed={weekdays.includes(i)}
                        onClick={() => setWeekdays((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))}
                        className={`h-9 rounded-full border px-3 text-sm ${weekdays.includes(i) ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-secondary/70"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cf-until">Until</Label>
                    <Input id="cf-until" type="date" required value={until} min={date} onChange={(e) => setUntil(e.target.value)} className="rounded-xl" />
                  </div>
                </>
              )}
            </div>
          )}

          <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="flex items-center gap-1 text-sm font-medium">
            More options <ChevronDown className={`h-4 w-4 transition-transform ${more ? "rotate-180" : ""}`} />
          </button>
          {more && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cf-dur">Length (minutes)</Label>
                <Input id="cf-dur" type="number" min={5} max={600} required value={duration} onChange={(e) => setDuration(e.target.value)} className="rounded-xl" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cf-price">Price without a package</Label>
                <Input id="cf-price" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className="rounded-xl" />
              </div>
              {roomsOn && (
                <div className="space-y-1.5">
                  <Label>Room</Label>
                  <Select value={roomId} onValueChange={(v) => { setRoomId(v); const picked = rooms.find((x) => x.id === v); if (picked && kind === "group" && !editing) setCapacity(String(picked.capacity)); }}>
                    <SelectTrigger className="rounded-xl" aria-label="Room"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No room</SelectItem>
                      {rooms.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}, {x.capacity} spots</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {locations.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Location</Label>
                  <Select value={locationId} onValueChange={setLocationId}>
                    <SelectTrigger className="rounded-xl" aria-label="Location"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {!allowedLocationIds && <SelectItem value={NONE}>No specific location</SelectItem>}
                      {locations.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="cf-type">Class type</Label>
                <Input id="cf-type" list="cf-types" maxLength={80} value={classType} onChange={(e) => setClassType(e.target.value)} placeholder="Pilates, Yoga, HIIT" className="rounded-xl" />
                <datalist id="cf-types">{classTypes.map((t) => <option key={t} value={t} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label>Format</Label>
                <Select value={kind} onValueChange={(v) => { setKind(v as ClassKind); if (v === "private") setCapacity("1"); }}>
                  <SelectTrigger className="rounded-xl" aria-label="Format"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="group">Group class</SelectItem><SelectItem value="private">Private session</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cf-desc">Description</Label>
                <Textarea id="cf-desc" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-xl" />
              </div>
            </div>
          )}

          {editing?.recurrence_group && (
            <div className="space-y-1.5">
              <Label>Apply changes to</Label>
              <Select value={scope} onValueChange={(v) => setScope(v as "one" | "following")}>
                <SelectTrigger className="rounded-xl" aria-label="Apply changes to"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="one">This class only</SelectItem>
                  <SelectItem value="following">This and all following classes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {editing && <p className="text-xs text-muted-foreground">If the day or time changes, we email everyone who is booked.</p>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving} className="rounded-xl">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? "Save changes" : "Add class"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
