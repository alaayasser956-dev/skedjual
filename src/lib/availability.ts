import { addMinutes, isBefore } from "date-fns";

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

/** Returns slot start Date objects within [day open, day close - service duration]. */
export function generateDaySlots(
  date: Date,
  workingHours: WorkingHours,
  intervalMinutes: number,
  serviceDuration: number,
): Date[] {
  const dow = date.getDay().toString();
  const cfg = workingHours?.[dow] ?? DEFAULT_WORKING_HOURS[dow];
  if (!cfg?.enabled) return [];

  const [oh, om] = cfg.open.split(":").map(Number);
  const [ch, cm] = cfg.close.split(":").map(Number);
  const open = new Date(date);
  open.setHours(oh, om, 0, 0);
  const close = new Date(date);
  close.setHours(ch, cm, 0, 0);

  const slots: Date[] = [];
  const now = new Date();
  let cur = new Date(open);
  while (true) {
    const end = addMinutes(cur, serviceDuration);
    if (!isBefore(end, close) && end.getTime() !== close.getTime()) break;
    if (isBefore(now, cur)) slots.push(new Date(cur));
    cur = addMinutes(cur, intervalMinutes);
  }
  return slots;
}
