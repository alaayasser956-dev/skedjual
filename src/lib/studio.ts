import { supabase } from "@/lib/data-client";
import { fetchAllRows } from "@/lib/fetch-all";
import { bizDate } from "@/lib/business-clock";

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
  /** What one visit counts for in a percentage pay rate; only for unlimited packages. */
  visit_value_cents?: number | null;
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
}

/** Someone in a class. Contact details are null when the studio hides them from instructors. */
export interface RosterEntry {
  id: string;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  status: string;
  attendance: Attendance | null;
  client_id: string | null;
  used_package: boolean;
  drop_in_paid: boolean;
  /** Null without a package, -1 when unlimited. */
  sessions_left: number | null;
  visits: number;
}

export type PayType = "none" | "percent" | "fixed";

export interface PayRate { employee_id: string; starts_on: string; pay_type: PayType; pay_value: number }

export interface Payout { id: string; employee_id: string; month: string; amount_cents: number; classes: number; paid_at: string }

/** What one class earned its instructor. `value_cents` is null for instructors. */
export interface ClassPay {
  session_id: string;
  class_name: string;
  starts_at: string;
  month: string;
  instructor_id: string;
  instructor_name: string;
  pay_type: PayType;
  pay_value: number;
  attended: number;
  paid: number;
  value_cents: number | null;
  pay_cents: number;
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
    month_open: "You can mark a month as paid once it has ended.",
  };
  for (const key of Object.keys(map)) if (m.includes(key)) return map[key] ?? m;
  return m || "Something went wrong.";
}

/** Package is usable for a class on a given date. */
export function isPackageUsable(p: CustomerPackage, at: Date = bizDate()): boolean {
  if (p.status !== "active") return false;
  if (p.expires_at && Date.parse(p.expires_at) < at.getTime()) return false;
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
  const d = bizDate(start.getFullYear(), start.getMonth(), start.getDate());
  const last = bizDate(end.getFullYear(), end.getMonth(), end.getDate());
  while (d.getTime() <= last.getTime() && out.length < limit) {
    if (weekdays.includes(d.getDay())) out.push(bizDate(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm));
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
    .select("id, name, email, image_url, is_active, member_id")
    .eq("user_id", bizId)
    .order("name");
  return (data ?? []) as Instructor[];
}

export async function fetchRooms(bizId: string): Promise<StudioRoom[]> {
  const { data } = await supabase.from("studio_rooms").select("id, name, capacity, equipment, location_id").eq("user_id", bizId).order("name");
  return (data ?? []) as StudioRoom[];
}

/** A balance in words: "3 left", "Unlimited" or "No package". */
export function sessionsLeftLabel(left: number | null): string {
  if (left === null) return "No package";
  return left < 0 ? "Unlimited" : `${left} left`;
}

/** The pay rate that counts today. */
export function currentRate(rates: PayRate[], employeeId: string, today: string): PayRate | null {
  return rates.filter((r) => r.employee_id === employeeId && r.starts_on <= today).sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0] ?? null;
}

/** People booked into classes that have started, whose attendance nobody marked yet. */
export function classesToFinish(sessions: ClassSession[], counts: Record<string, SessionCount>, now: Date): { session: ClassSession; open: number }[] {
  return sessions
    .filter((s) => s.status === "scheduled" && Date.parse(s.starts_at) + s.duration_minutes * 60_000 <= now.getTime())
    .map((session) => {
      const c = counts[session.id];
      return { session, open: c ? c.booked - c.attended - c.absent : 0 };
    })
    .filter((x) => x.open > 0);
}

export interface ClientBalance { left: number; expiresAt: string | null }

/** Each client's sessions over the packages they can still use, and when the last one ends. `left` is 0 when all ran out, -1 when unlimited. */
export function clientBalances(packages: CustomerPackage[], at: Date = bizDate()): Map<string, ClientBalance> {
  const byClient = new Map<string, CustomerPackage[]>();
  for (const p of packages) if (p.status === "active") byClient.set(p.client_id, [...(byClient.get(p.client_id) ?? []), p]);
  return new Map([...byClient].map(([id, all]) => {
    const usable = all.filter((p) => isPackageUsable(p, at));
    const left = usable.some((p) => p.sessions_total === null) ? -1 : usable.reduce((n, p) => n + (p.sessions_remaining ?? 0), 0);
    // The package that lasts longest decides; one without an end date never needs a reminder.
    const dates = usable.map((p) => p.expires_at);
    const expiresAt = dates.includes(null) ? null : (dates as string[]).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
    return [id, { left, expiresAt }];
  }));
}

export async function fetchActivePackages(bizId: string): Promise<CustomerPackage[]> {
  const { data } = await fetchAllRows((from, to) =>
    supabase.from("customer_packages")
      .select("id, client_id, package_id, name, sessions_total, sessions_remaining, price_cents, purchased_at, expires_at, status")
      .eq("user_id", bizId).eq("status", "active").order("id").range(from, to));
  return (data ?? []) as unknown as CustomerPackage[];
}

export async function fetchRoster(sessionId: string): Promise<RosterEntry[]> {
  const { data, error } = await supabase.rpc("studio_class_roster", { p_session_id: sessionId });
  if (error) throw new Error(studioErrorMessage(error));
  return ((data ?? []) as unknown as RosterEntry[]).map((r) => ({ ...r, visits: Number(r.visits) }));
}

export async function fetchClassPay(bizId: string, from: Date, to: Date): Promise<ClassPay[]> {
  const { data, error } = await supabase.rpc("studio_class_pay", { p_owner: bizId, p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw new Error(studioErrorMessage(error));
  return (data ?? []) as unknown as ClassPay[];
}

export async function fetchPayRates(bizId: string): Promise<PayRate[]> {
  const { data } = await supabase.from("studio_pay_rates").select("employee_id, starts_on, pay_type, pay_value").eq("user_id", bizId);
  return ((data ?? []) as unknown as PayRate[]).map((r) => ({ ...r, pay_value: Number(r.pay_value) }));
}

export async function fetchPayouts(bizId: string): Promise<Payout[]> {
  const { data } = await supabase.from("studio_payouts").select("id, employee_id, month, amount_cents, classes, paid_at").eq("user_id", bizId).order("month", { ascending: false }).limit(1000);
  return (data ?? []) as Payout[];
}

export interface Renewal { clientId: string; packageId: string | null; left: number; expiresAt: string | null }

const DAY_MS = 86_400_000;
/** Clients to offer a new package: two sessions or fewer, ending within a week, or run out in the last month. Most urgent first. */
export function clientsToRenew(packages: CustomerPackage[], now: Date): Renewal[] {
  const out: Renewal[] = [];
  for (const [clientId, balance] of clientBalances(packages, now)) {
    const theirs = packages.filter((p) => p.client_id === clientId && p.status === "active").sort((a, b) => Date.parse(b.purchased_at) - Date.parse(a.purchased_at));
    const last = theirs[0];
    if (!last) continue;
    const ending = !!balance.expiresAt && Date.parse(balance.expiresAt) - now.getTime() <= 7 * DAY_MS;
    // People who stopped coming long ago are not on the list forever.
    const recent = last.expires_at ? Date.parse(last.expires_at) > now.getTime() - 30 * DAY_MS : Date.parse(last.purchased_at) > now.getTime() - 90 * DAY_MS;
    if (balance.left === 0 ? recent : ending || (balance.left > 0 && balance.left <= 2)) {
      out.push({ clientId, packageId: last.package_id, left: balance.left, expiresAt: balance.expiresAt });
    }
  }
  return out.sort((a, b) => (a.left < 0 ? 99 : a.left) - (b.left < 0 ? 99 : b.left));
}
