import { addMinutes, isBefore } from "date-fns";
import { TZDate } from "@date-fns/tz";

/** Time zone used when a business has not picked one. */
export const DEFAULT_TIMEZONE = "Africa/Cairo";

/** "Now" as seen on the business's wall clock, so days and hours follow the business, not the visitor. */
export function nowIn(timeZone: string): TZDate {
  return TZDate.tz(timeZone || DEFAULT_TIMEZONE);
}

/** "Africa/Cairo" -> "Cairo time" for the note under the times. */
export function timeZoneLabel(timeZone: string) {
  const city = timeZone.split("/").pop()?.replace(/_/g, " ");
  return city ? `${city} time` : timeZone;
}

export interface WorkingHoursDay {
  enabled: boolean;
  open: string;
  close: string;
}
export type WorkingHours = Record<string, WorkingHoursDay>;

export const DEFAULT_WORKING_HOURS: WorkingHours = {
  "0": { enabled: false, open: "09:00", close: "17:00" },
  "1": { enabled: true, open: "09:00", close: "17:00" },
  "2": { enabled: true, open: "09:00", close: "17:00" },
  "3": { enabled: true, open: "09:00", close: "17:00" },
  "4": { enabled: true, open: "09:00", close: "17:00" },
  "5": { enabled: true, open: "09:00", close: "17:00" },
  "6": { enabled: false, open: "09:00", close: "17:00" },
};

export const DAY_LABELS = [
  { key: "0", label: "Sunday" },
  { key: "1", label: "Monday" },
  { key: "2", label: "Tuesday" },
  { key: "3", label: "Wednesday" },
  { key: "4", label: "Thursday" },
  { key: "5", label: "Friday" },
  { key: "6", label: "Saturday" },
];

/**
 * Returns slot start times within [day open, day close - service duration].
 * Closing at 00:00 means the end of that day, as in the salon rules in the database.
 * Opening hours are read on the business's clock when `timeZone` is given,
 * whatever the visitor's phone is set to; otherwise on the device's clock.
 */
export function generateDaySlots(
  day: Date,
  workingHours: WorkingHours,
  intervalMinutes: number,
  serviceDuration: number,
  timeZone?: string,
): Date[] {
  const date = new TZDate(day.getTime(), timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  const dow = date.getDay().toString();
  const cfg = workingHours?.[dow] ?? DEFAULT_WORKING_HOURS[dow];
  if (!cfg?.enabled) return [];

  const [oh, om] = cfg.open.split(":").map(Number);
  const [ch, cm] = cfg.close.split(":").map(Number);
  const open = new TZDate(date.getTime(), date.timeZone!);
  open.setHours(oh, om, 0, 0);
  const close = new TZDate(date.getTime(), date.timeZone!);
  close.setHours(ch === 0 && cm === 0 ? 24 : ch, cm, 0, 0);

  const slots: Date[] = [];
  const now = new Date();
  let cur: Date = new TZDate(open.getTime(), date.timeZone!);
  while (true) {
    const end = addMinutes(cur, serviceDuration);
    if (!isBefore(end, close) && end.getTime() !== close.getTime()) break;
    if (isBefore(now, cur)) slots.push(new TZDate(cur.getTime(), date.timeZone!));
    cur = addMinutes(cur, intervalMinutes);
  }
  return slots;
}

/** A booking that takes up time on the public booking page (no customer details). */
export interface BusyBlock {
  starts_at: string;
  duration_minutes: number;
  staff_id: string | null;
  service_id: string | null;
}

/**
 * Most bookings running at the same moment anywhere inside [start, end).
 * With a staff id only that person's bookings count; without one, every
 * booking counts. Mirrors `booking_peak_load` in the database, which has the
 * final say when the booking is saved.
 */
export function peakLoad(blocks: BusyBlock[], staffId: string | null, start: Date, end: Date): number {
  const s = start.getTime();
  const e = end.getTime();
  const rel = blocks
    .filter((b) => staffId == null || b.staff_id === staffId)
    .map((b) => {
      const bs = Date.parse(b.starts_at);
      return { s: bs, e: bs + Math.max(b.duration_minutes || 1, 1) * 60_000 };
    })
    .filter((b) => b.s < e && b.e > s);
  const points = [s, ...rel.map((b) => b.s).filter((p) => p > s)];
  let peak = 0;
  for (const p of points) {
    const n = rel.filter((b) => b.s <= p && b.e > p).length;
    if (n > peak) peak = n;
  }
  return peak;
}
