import { supabase } from "@/lib/data-client";

export type ClassKind = "group" | "private";
export type Attendance = "booked" | "attended" | "absent" | "cancelled";

export interface StudioRoom {
  id: string;
  name: string;
  capacity: number;
  equipment: string | null;
  location_id: string | null;
}

export interface ClassSession {
  id: string;
  user_id: string;
  recurrence_group: string | null;
  name: string;
  description: string | null;
  class_type: string | null;
  kind: ClassKind;
  instructor_id: string | null;
  room_id: string | null;
  location_id: string | null;
  starts_at: string;
  duration_minutes: number;
  capacity: number;
  price_cents: number;
  status: "scheduled" | "cancelled";
}

export interface SessionCount {
  booked: number;
  attended: number;
  absent: number;
  capacity: number;
}

export interface StudioPackage {
  id: string;
  name: string;
  description: string | null;
  sessions_count: number | null;
  validity_days: number | null;
  price_cents: number;
  is_active: boolean;
  sort_order: number;
}

export interface CustomerPackage {
  id: string;
  client_id: string;
  package_id: string | null;
  name: string;
  sessions_total: number | null;
  sessions_remaining: number | null;
  price_cents: number;
  purchased_at: string;
  expires_at: string | null;
  status: "active" | "cancelled";
}

export interface LedgerEntry {
  id: string;
  customer_package_id: string;
  booking_id: string | null;
  delta: number;
  reason: "purchase" | "attendance" | "no_show" | "reversal" | "manual";
  note: string | null;
  reversed_at: string | null;
  created_at: string;
}

export interface Instructor {
  id: string;
  name: string;
  email: string | null;
  image_url: string | null;
  is_active: boolean;
  member_id: string | null;
  commission_type: "none" | "percent" | "fixed";
  commission_value: number;
}

export const SESSION_COLUMNS =
  "id, user_id, recurrence_group, name, description, class_type, kind, instructor_id, room_id, location_id, starts_at, duration_minutes, capacity, price_cents, status";

/** Readable message for errors raised by the studio database functions. */
export function studioErrorMessage(err: { message?: string } | null | undefined): string {
  const m = err?.message ?? "";
  const map: Record<string, string> = {
    class_full: "This class is full.",
    already_booked: "This person is already booked into this class.",
    class_started: "This class has already started.",
    class_not_found: "This class is no longer available.",
    package_required: "An active package is needed to book this class.",
    too_late: "It's too late to change this booking under the studio's rules.",
    not_allowed: "You don't have access to do that.",
    note_required: "Please add a short reason for the adjustment.",
    balance_negative: "That would make the balance negative.",
    unlimited_package: "Unlimited packages have no session balance to adjust.",
    already_marked: "Attendance is already marked for this booking.",
    invalid_email: "Please enter a valid email.",
    invalid_name: "Please enter a name.",
  };
  for (const key of Object.keys(map)) if (m.includes(key)) return map[key] ?? m;
  return m || "Something went wrong.";
}

/** Package is usable for a class on a given date. */
export function isPackageUsable(p: CustomerPackage, at: Date = new Date()): boolean {
  if (p.status !== "active") return false;
  if (p.expires_at && new Date(p.expires_at).getTime() < at.getTime()) return false;
  if (p.sessions_total !== null && (p.sessions_remaining ?? 0) <= 0) return false;
  return true;
}

export function packageSessionsLabel(p: { sessions_total?: number | null; sessions_count?: number | null }): string {
  const n = p.sessions_total !== undefined ? p.sessions_total : p.sessions_count;
  if (n === null || n === undefined) return "Unlimited";
  return `${n} session${n === 1 ? "" : "s"}`;
}

/** Weekly dates (local time) on the chosen weekdays between two dates, inclusive. */
export function weeklyOccurrences(start: Date, end: Date, weekdays: number[], hh: number, mm: number, limit = 200): Date[] {
  const out: Date[] = [];
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (d.getTime() <= last.getTime() && out.length < limit) {
    if (weekdays.includes(d.getDay())) out.push(new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export async function fetchSessions(bizId: string, from: Date, to: Date): Promise<ClassSession[]> {
  const out: ClassSession[] = [];
  for (let page = 0; page < 20; page += 1) {
    const { data, error } = await supabase
      .from("class_sessions")
      .select(SESSION_COLUMNS)
      .eq("user_id", bizId)
      .gte("starts_at", from.toISOString())
      .lt("starts_at", to.toISOString())
      .order("starts_at")
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as ClassSession[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function fetchSessionCounts(bizId: string, from: Date, to: Date): Promise<Record<string, SessionCount>> {
  const { data } = await supabase.rpc("studio_session_counts", {
    p_owner: bizId, p_from: from.toISOString(), p_to: to.toISOString(),
  });
  const map: Record<string, SessionCount> = {};
  for (const r of (data ?? []) as Array<{ session_id: string; booked: number; attended: number; absent: number; capacity: number }>) {
    map[r.session_id] = { booked: Number(r.booked), attended: Number(r.attended), absent: Number(r.absent), capacity: Number(r.capacity) };
  }
  return map;
}

export async function fetchInstructors(bizId: string): Promise<Instructor[]> {
  const { data } = await supabase
    .from("employees")
    .select("id, name, email, image_url, is_active, member_id, commission_type, commission_value")
    .eq("user_id", bizId)
    .order("name");
  return ((data ?? []) as unknown as Instructor[]).map((i) => ({ ...i, commission_value: Number(i.commission_value) }));
}

export async function fetchRooms(bizId: string): Promise<StudioRoom[]> {
  const { data } = await supabase.from("studio_rooms").select("id, name, capacity, equipment, location_id").eq("user_id", bizId).order("name");
  return (data ?? []) as StudioRoom[];
}
