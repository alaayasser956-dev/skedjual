import { constructFromSymbol } from "date-fns/constants";
import { TZDate } from "@date-fns/tz";

/**
 * The dashboard's clock. Days and hours follow the business's time zone, not
 * the device, so an owner abroad sees the same times as the clients.
 * When both are the same, everything here is a plain Date.
 */
let zone: string | null = null;

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Set when the business is loaded. Null means the device's own clock. */
export function setBusinessZone(timeZone: string | null) {
  zone = timeZone && timeZone !== deviceZone() ? timeZone : null;
}

/** The business's time zone, or null while it is the same as the device's. */
export function businessZone(): string | null {
  return zone;
}

/** Reads and changes on the business's clock; saved and compared in UTC like any Date. */
class BusinessDate extends TZDate {
  override toISOString(): string {
    return new Date(this.getTime()).toISOString();
  }
  // date-fns makes its results with this, so they stay on the same clock.
  [constructFromSymbol](value: Date | number | string): BusinessDate {
    return new BusinessDate(+new Date(value), this.timeZone as string);
  }
}

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/**
 * Use in the dashboard wherever `new Date(...)` would be: now, a moment, or a
 * day and time as someone at the business would write it ("2026-01-31T10:00",
 * or year, month from 0, day).
 */
export function bizDate(): Date;
export function bizDate(value: string | number | Date): Date;
export function bizDate(year: number, month: number, day?: number, hours?: number, minutes?: number): Date;
export function bizDate(first?: string | number | Date, month?: number, day = 1, hours = 0, minutes = 0): Date {
  if (typeof first === "number" && month !== undefined) {
    return zone ? new BusinessDate(first, month, day, hours, minutes, zone) : new Date(first, month, day, hours, minutes);
  }
  const wall = typeof first === "string" ? WALL_TIME.exec(first) : null;
  if (wall) {
    const [y, m, d, h = 0, min = 0] = wall.slice(1).map((v) => (v === undefined ? undefined : Number(v))) as [number, number, number, number?, number?];
    return bizDate(y, m - 1, d, h, min);
  }
  const moment = first === undefined ? Date.now() : new Date(first).getTime();
  return zone ? new BusinessDate(moment, zone) : new Date(moment);
}

/** The same calendar day for the date picker, which works on the device's clock. */
export function toPicker(day: Date): Date;
export function toPicker(day: Date | undefined): Date | undefined;
export function toPicker(day: Date | undefined): Date | undefined {
  return day && new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

/** The picked calendar day on the business's clock. */
export function fromPicker(day: Date): Date;
export function fromPicker(day: Date | undefined): Date | undefined;
export function fromPicker(day: Date | undefined): Date | undefined {
  return day && bizDate(day.getFullYear(), day.getMonth(), day.getDate());
}
