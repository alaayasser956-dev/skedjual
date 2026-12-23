import { supabase } from "@/lib/data-client";
import { callServer } from "@/lib/call-server";
import { studioCancelClass, studioNotifyClassMoved } from "@/lib/studio.functions";
import type { PlanChanges, PlannedClass } from "@/lib/studio-plan";
import type { ClassSession } from "@/lib/studio";

export type ClassFields = Pick<ClassSession,
  "name" | "description" | "class_type" | "kind" | "instructor_id" | "room_id" | "location_id" | "duration_minutes" | "capacity" | "price_cents">;

const chunks = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/** Runs a few at a time; a long class has dozens of dates. */
async function eachOf<T, R>(list: T[], run: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (const part of chunks(list, 6)) out.push(...(await Promise.all(part.map(run))));
  return out;
}

export async function addClassDates(bizId: string, fields: ClassFields, dates: Date[], group: string | null) {
  if (!dates.length) return;
  const { error } = await supabase.from("class_sessions").insert(dates.map((d) => ({ ...fields, user_id: bizId, recurrence_group: group, starts_at: d.toISOString() })));
  if (error) throw error;
}

/** Bookings per class date that are not cancelled, and which dates have any booking at all. */
async function bookingsOf(ids: string[]) {
  const booked = new Set<string>(), any = new Set<string>();
  let people = 0;
  for (const part of chunks(ids, 100)) {
    const { data, error } = await supabase.from("bookings").select("class_session_id, status").in("class_session_id", part).limit(5000);
    if (error) throw error;
    for (const b of data ?? []) {
      if (!b.class_session_id) continue;
      any.add(b.class_session_id);
      if (b.status !== "cancelled") { booked.add(b.class_session_id); people += 1; }
    }
  }
  return { booked, any, people };
}

export const countBooked = async (sessions: ClassSession[]) => (await bookingsOf(sessions.map((s) => s.id))).people;

/** Cancels dates, emails whoever is booked, and removes the dates nobody ever booked. Returns how many were emailed. */
export async function stopClassDates(sessions: ClassSession[]): Promise<number> {
  const ids = sessions.map((s) => s.id);
  if (!ids.length) return 0;
  // Closed first, so nobody can book a date while it is being removed.
  for (const part of chunks(ids, 100)) {
    const { error } = await supabase.from("class_sessions").update({ status: "cancelled" }).in("id", part);
    if (error) throw error;
  }
  const { booked, any } = await bookingsOf(ids);
  const emailed = await eachOf([...booked], (sessionId) => callServer(studioCancelClass({ data: { sessionId } })));
  for (const part of chunks(ids.filter((id) => !any.has(id)), 100)) {
    const { error } = await supabase.from("class_sessions").delete().in("id", part);
    if (error) throw error;
  }
  return emailed.reduce((n, r) => n + r.emailed, 0);
}

/** Emails the new time to everyone booked. The dates are already moved, so a failed email is only counted. */
export async function emailMoved(ids: string[]): Promise<{ emailed: number; failed: boolean }> {
  const { booked } = await bookingsOf(ids);
  let failed = false;
  const sent = await eachOf([...booked], (sessionId) => callServer(studioNotifyClassMoved({ data: { sessionId } })).catch(() => { failed = true; return { emailed: 0 }; }));
  return { emailed: sent.reduce((n, r) => n + r.emailed, 0), failed };
}

/** Saves a weekly class: changed details on every upcoming date, then the new times and last day. */
export async function saveWeeklyClass(c: PlannedClass, changed: Partial<ClassFields>, fields: ClassFields, plan: PlanChanges) {
  const cancelled = new Set(plan.cancel.map((s) => s.id));
  const keep = c.sessions.filter((s) => !cancelled.has(s.id)).map((s) => s.id);
  if (Object.keys(changed).length) {
    for (const part of chunks(keep, 100)) {
      const { error } = await supabase.from("class_sessions").update(changed).in("id", part);
      if (error) throw error;
    }
  }
  await eachOf(plan.move, async ({ session, to }) => {
    const { error } = await supabase.from("class_sessions").update({ starts_at: to.toISOString() }).eq("id", session.id);
    if (error) throw error;
  });
  await addClassDates(c.base.user_id, fields, plan.add, c.base.recurrence_group);
  const stopped = await stopClassDates(plan.cancel);
  const moved = await emailMoved(plan.move.map((m) => m.session.id));
  return { emailed: stopped + moved.emailed, failed: moved.failed };
}
