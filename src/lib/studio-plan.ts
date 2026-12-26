import { addDays, startOfDay } from "date-fns";
import { weeklyOccurrences, type ClassSession } from "./studio";
import { bizDate } from "@/lib/business-clock";

/** How far a weekly class is planned at a time: about three months. */
export const PLAN_DAYS = 90;
const MAX_CLASSES = 400;

/** One weekly time: a weekday (0 is Sunday) and "HH:mm". */
export interface Slot { day: number; time: string }

/** A class as the studio thinks of it: a weekly class with all its upcoming dates, or a single one-time class. */
export interface PlannedClass {
  key: string;
  weekly: boolean;
  /** What most of its dates have, so one substitute doesn't rename the whole class. */
  base: ClassSession;
  slots: Slot[];
  sessions: ClassSession[];
  last: Date;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const slotOf = (d: Date): Slot => ({ day: d.getDay(), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });
export const slotKey = (s: Slot) => `${s.day} ${s.time}`;
const at = (d: Date, time: string) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return bizDate(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
};
const sortSlots = (slots: Slot[]) => [...slots].sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.time.localeCompare(b.time));

function mostCommon<T>(values: T[]): T {
  const n = new Map<T, number>();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]![0];
}

/** The weekly times of a class. A single date moved to another time is an exception, not a weekly time. */
function weeklySlots(sessions: ClassSession[]): Slot[] {
  const n = new Map<string, { slot: Slot; count: number }>();
  for (const s of sessions) {
    const slot = slotOf(bizDate(s.starts_at));
    const found = n.get(slotKey(slot));
    if (found) found.count += 1; else n.set(slotKey(slot), { slot, count: 1 });
  }
  const all = [...n.values()];
  const most = Math.max(...all.map((x) => x.count));
  return sortSlots(all.filter((x) => most <= 2 || x.count > 1).map((x) => x.slot));
}

export function groupClasses(sessions: ClassSession[], now: Date): PlannedClass[] {
  const groups = new Map<string, ClassSession[]>();
  for (const s of sessions) {
    if (s.status !== "scheduled" || Date.parse(s.starts_at) <= now.getTime()) continue;
    const key = s.recurrence_group ?? s.id;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups].map(([key, list]) => {
    list.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    const pick = <K extends keyof ClassSession>(k: K) => mostCommon(list.map((s) => s[k]));
    return {
      key, weekly: list[0]!.recurrence_group !== null, sessions: list, slots: weeklySlots(list), last: bizDate(list[list.length - 1]!.starts_at),
      base: {
        ...list[0]!, name: pick("name"), description: pick("description"), class_type: pick("class_type"), kind: pick("kind"), instructor_id: pick("instructor_id"),
        room_id: pick("room_id"), location_id: pick("location_id"), duration_minutes: pick("duration_minutes"), capacity: pick("capacity"), price_cents: pick("price_cents"),
      },
    };
  }).sort((a, b) => a.base.name.localeCompare(b.base.name) || Date.parse(a.sessions[0]!.starts_at) - Date.parse(b.sessions[0]!.starts_at));
}

/** Every start between two days, both included, that is still ahead. */
export function planDates(slots: Slot[], from: Date, until: Date, now: Date): Date[] {
  return slots.flatMap((s) => {
    const [h = 0, m = 0] = s.time.split(":").map(Number);
    return weeklyOccurrences(from, until, [s.day], h, m, MAX_CLASSES);
  }).filter((d) => d.getTime() > now.getTime()).sort((a, b) => a.getTime() - b.getTime());
}

export interface PlanChanges { add: Date[]; move: { session: ClassSession; to: Date }[]; cancel: ClassSession[] }

/**
 * What has to happen for a weekly class to get new times or a new last day. A changed time on the same weekday
 * moves its dates, so people stay booked. Dates the studio cancelled by hand are not put back.
 */
export function planChanges(c: PlannedClass, slots: Slot[], until: Date, now: Date): PlanChanges {
  const wanted = new Set(slots.map(slotKey));
  const had = new Set(c.slots.map(slotKey));
  const added = sortSlots(slots.filter((s) => !had.has(slotKey(s))));
  const movedTo = new Map<string, string>();
  const removed = new Set<string>();
  for (const old of c.slots.filter((s) => !wanted.has(slotKey(s)))) {
    const i = added.findIndex((s) => s.day === old.day);
    if (i >= 0) movedTo.set(slotKey(old), added.splice(i, 1)[0]!.time);
    else removed.add(slotKey(old));
  }
  const end = addDays(startOfDay(until), 1).getTime();
  const changes: PlanChanges = { add: [], move: [], cancel: [] };
  for (const session of c.sessions) {
    const start = bizDate(session.starts_at);
    const key = slotKey(slotOf(start));
    if (start.getTime() >= end || removed.has(key)) { changes.cancel.push(session); continue; }
    const time = movedTo.get(key);
    // Today's class may already be past its new time; it stays where it is.
    if (time && at(start, time).getTime() > now.getTime()) changes.move.push({ session, to: at(start, time) });
  }
  const first = startOfDay(bizDate(c.sessions[0]!.starts_at));
  const today = startOfDay(now);
  const from = first.getTime() > addDays(today, 7).getTime() ? first : today;
  const addedKeys = new Set(added.map(slotKey));
  changes.add = [
    ...planDates(added, from, until, now),
    ...planDates(slots.filter((s) => !addedKeys.has(slotKey(s))), addDays(startOfDay(c.last), 1), until, now),
  ].sort((a, b) => a.getTime() - b.getTime());
  return changes;
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);
export const timeLabel = (time: string) => {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
};

/** "Mon and Wed at 6:00 PM", or "Mon at 9:00 AM, Wed at 6:00 PM" when the times differ. */
export function slotsLabel(slots: Slot[]): string {
  const byDays = new Map<string, { days: number[]; times: string[] }>();
  const perDay = new Map<number, string[]>();
  for (const s of sortSlots(slots)) perDay.set(s.day, [...(perDay.get(s.day) ?? []), s.time]);
  for (const [day, times] of perDay) {
    const k = times.join();
    const found = byDays.get(k);
    if (found) found.days.push(day); else byDays.set(k, { days: [day], times });
  }
  const groups = [...byDays.values()];
  return groups.map((g) => {
    const days = g.days.length === 7 ? "Every day" : list(g.days.map((d) => (groups.length === 1 && g.days.length === 1 ? DAY_LONG : DAY)[d]!));
    return `${days} at ${list(g.times.map(timeLabel))}`;
  }).join(", ");
}
