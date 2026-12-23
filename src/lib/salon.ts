/** One service in a visit, as the database planned it (see `salon_plan` in the salon_module migration). */
export interface PlannedService {
  service_id: string;
  name: string;
  staff_id: string | null;
  staff_name: string | null;
  starts_at: string;
  minutes: number;
}

/** One start time when the whole visit fits, with who does what. */
export interface VisitTime {
  starts_at: string;
  ends_at: string;
  plan: PlannedService[];
}

export interface VisitRow {
  id: string;
  visit_id?: string | null;
  starts_at: string;
  duration_minutes: number;
  status: string;
}

/** A booking that stands for its whole visit: the first service's row, with every row in `parts`. */
export type Visit<T> = T & { parts: T[] };

/**
 * One entry per visit, in the order the first of its rows came. Services cancelled on their own are left
 * out while the rest of the visit stands. A booking that is not part of a visit is a visit of one.
 */
export function collapseVisits<T extends VisitRow>(rows: T[]): Visit<T>[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = row.visit_id ?? row.id;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((group) => {
    if (group.length === 1) return { ...group[0], parts: group };
    const live = group.filter((r) => r.status !== "cancelled");
    const parts = (live.length ? live : group).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id));
    const status = ["pending", "confirmed"].find((s) => parts.some((p) => p.status === s)) ?? parts[0].status;
    return { ...parts[0], status, duration_minutes: parts.reduce((sum, p) => sum + p.duration_minutes, 0), parts };
  });
}

export function joinNames(names: string[]): string {
  return names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** "Haircut and Colour with Sara", or "Haircut with Mona, Colour with Sara" when they differ. */
export function visitSummary(parts: { name: string; staff: string | null }[]): string {
  const staff = new Set(parts.map((p) => p.staff));
  if (staff.size === 1) return [joinNames(parts.map((p) => p.name)), parts[0]?.staff && `with ${parts[0].staff}`].filter(Boolean).join(" ");
  return parts.map((p) => (p.staff ? `${p.name} with ${p.staff}` : p.name)).join(", ");
}

/** 45 min, 1 h, 2 h 15 min. */
export function lengthLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(" ");
}

/** What the database said, without its marker. */
export const visitError = (message?: string) => message?.replace(/^SLOT_FULL:\s*/, "") || "Something went wrong. Please try again.";

/**
 * Splits bookings that overlap in one person's column into side-by-side lanes.
 * Every booking in an overlapping bunch gets the same number of lanes.
 */
export function layoutLanes<T extends { starts_at: string; duration_minutes: number }>(items: T[]): { item: T; lane: number; lanes: number }[] {
  const out: { item: T; lane: number; lanes: number }[] = [];
  let bunch: { item: T; lane: number; lanes: number }[] = [];
  let ends: number[] = [];
  const close = () => { bunch.forEach((b) => { b.lanes = ends.length; }); out.push(...bunch); bunch = []; ends = []; };
  for (const item of [...items].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))) {
    const start = Date.parse(item.starts_at);
    if (ends.length && ends.every((e) => e <= start)) close();
    const free = ends.findIndex((e) => e <= start);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = start + Math.max(item.duration_minutes, 1) * 60_000;
    bunch.push({ item, lane, lanes: 1 });
  }
  close();
  return out;
}

/** Common salon services to start a menu from. Prices are left for the salon to fill in. */
export const SALON_MENU: { category: string; items: [name: string, minutes: number][] }[] = [
  { category: "Hair", items: [["Haircut", 45], ["Blow-dry", 45], ["Kids' haircut", 30], ["Hair colour", 120], ["Root touch-up", 90], ["Highlights", 150], ["Hair treatment", 60], ["Hair styling", 60]] },
  { category: "Nails", items: [["Manicure", 45], ["Pedicure", 60], ["Gel polish", 60], ["Nail extensions", 90]] },
  { category: "Face", items: [["Facial", 60], ["Threading", 15], ["Eyebrow shaping", 20], ["Lash extensions", 90], ["Makeup", 60]] },
  { category: "Body", items: [["Half-leg wax", 30], ["Full-leg wax", 45], ["Massage", 60], ["Moroccan bath", 75]] },
  { category: "Barber", items: [["Men's haircut", 30], ["Beard trim", 20], ["Hot towel shave", 30]] },
];
