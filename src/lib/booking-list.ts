import { addDays, endOfDay, format, isSameDay, startOfDay } from "date-fns";
import { bizDate } from "@/lib/business-clock";

export const BOOKING_RANGES = [
  { id: "upcoming", label: "Upcoming" },
  { id: "today", label: "Today" },
  { id: "tomorrow", label: "Tomorrow" },
  { id: "week", label: "Next 7 days" },
  { id: "past", label: "Past" },
  { id: "all", label: "All dates" },
] as const;
export type BookingRange = (typeof BOOKING_RANGES)[number]["id"];

/** "active" is everything except cancelled bookings. */
export const BOOKING_STATUSES = ["active", "pending", "confirmed", "completed", "cancelled", "all"] as const;
export type BookingStatusFilter = (typeof BOOKING_STATUSES)[number];

interface Listed {
  id: string;
  starts_at: string;
  status: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  booking_code: string | null;
}

export interface BookingFilter {
  range: BookingRange;
  status: BookingStatusFilter;
  search: string;
  /** Picked days. They replace `range` when `from` is set. */
  from?: Date;
  to?: Date;
}

/** First and last moment a filter covers; a missing end is open. */
function bounds(f: BookingFilter, now: Date): { from?: Date; to?: Date } {
  if (f.from) return { from: startOfDay(f.from), to: endOfDay(f.to ?? f.from) };
  const today = startOfDay(now);
  switch (f.range) {
    // From the start of today, so this morning's bookings stay in view.
    case "upcoming": return { from: today };
    case "today": return { from: today, to: endOfDay(now) };
    case "tomorrow": return { from: addDays(today, 1), to: endOfDay(addDays(now, 1)) };
    case "week": return { from: today, to: endOfDay(addDays(now, 6)) };
    case "past": return { to: bizDate(today.getTime() - 1) };
    default: return {};
  }
}

const digits = (v: string) => v.replace(/\D/g, "");

/**
 * Bookings to show, in reading order: soonest first when looking ahead, newest
 * first when looking back. A search covers every date and cancelled bookings
 * too, so a client can always be found.
 */
export function listBookings<T extends Listed>(bookings: T[], f: BookingFilter, now: Date): T[] {
  const q = f.search.trim().toLowerCase();
  const qDigits = /^[\d\s()+-]+$/.test(q) ? digits(q).replace(/^0+/, "") : "";
  const { from, to } = q ? {} : bounds(f, now);
  const status = q && f.status === "active" ? "all" : f.status;
  const newestFirst = !!q || (!f.from && (f.range === "past" || f.range === "all"));
  return bookings
    .filter((b) => {
      const at = bizDate(b.starts_at);
      if ((from && at < from) || (to && at > to)) return false;
      if (status === "active" ? b.status === "cancelled" : status !== "all" && b.status !== status) return false;
      if (!q) return true;
      return [b.customer_name, b.customer_email, b.booking_code, b.customer_phone].some((v) => v?.toLowerCase().includes(q))
        || (qDigits.length >= 3 && digits(b.customer_phone ?? "").includes(qDigits));
    })
    .sort((a, b) => (Date.parse(a.starts_at) - Date.parse(b.starts_at)) * (newestFirst ? -1 : 1));
}

export function dayLabel(day: Date, now: Date): string {
  const date = format(day, day.getFullYear() === now.getFullYear() ? "EEEE, MMM d" : "EEEE, MMM d, yyyy");
  if (isSameDay(day, now)) return `Today · ${date}`;
  if (isSameDay(day, addDays(now, 1))) return `Tomorrow · ${date}`;
  if (isSameDay(day, addDays(now, -1))) return `Yesterday · ${date}`;
  return date;
}

/** Splits an already sorted list into days. */
export function groupByDay<T extends { starts_at: string }>(bookings: T[]): { day: Date; items: T[] }[] {
  const groups: { day: Date; items: T[] }[] = [];
  for (const b of bookings) {
    const day = startOfDay(bizDate(b.starts_at));
    const last = groups[groups.length - 1];
    if (last && last.day.getTime() === day.getTime()) last.items.push(b);
    else groups.push({ day, items: [b] });
  }
  return groups;
}
