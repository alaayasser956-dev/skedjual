import assert from "node:assert/strict";
import test from "node:test";
import { groupClasses, planChanges, planDates, slotsLabel } from "./studio-plan";
import type { ClassSession } from "./studio";

const now = new Date(2026, 5, 1, 8, 0); // a Monday
let n = 0;
const session = (start: Date, over: Partial<ClassSession> = {}): ClassSession => ({
  id: `s${(n += 1)}`, user_id: "u", recurrence_group: "g", name: "Barre", description: null, class_type: null, kind: "group", instructor_id: "laila",
  room_id: null, location_id: null, starts_at: start.toISOString(), duration_minutes: 60, capacity: 8, price_cents: 0, status: "scheduled", ...over,
});
const monWed = () => [1, 3, 8, 10, 15, 17].map((d) => session(new Date(2026, 5, d, 18, 0)));
const day = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${d.getMinutes()}`;

test("a weekly class is one entry with its times, whatever one date was changed to", () => {
  const list = monWed();
  list[1]!.instructor_id = "omar";
  list[2]!.starts_at = new Date(2026, 5, 9, 10, 0).toISOString();
  const [c, ...rest] = groupClasses([...list, session(new Date(2026, 4, 25, 18, 0)), session(new Date(2026, 5, 24, 18, 0), { status: "cancelled" })], now);
  assert.equal(rest.length, 0);
  assert.equal(c!.base.instructor_id, "laila");
  assert.deepEqual(c!.slots, [{ day: 1, time: "18:00" }, { day: 3, time: "18:00" }]);
  assert.equal(c!.sessions.length, 6);
});

test("a one-time class stands alone", () => {
  const out = groupClasses([session(new Date(2026, 5, 2, 9, 0), { recurrence_group: null }), session(new Date(2026, 5, 4, 9, 0), { recurrence_group: null })], now);
  assert.deepEqual(out.map((c) => c.weekly), [false, false]);
});

test("planned dates cover several times and skip what has passed", () => {
  const dates = planDates([{ day: 1, time: "07:00" }, { day: 1, time: "18:00" }, { day: 3, time: "09:30" }], now, new Date(2026, 5, 8), now);
  assert.deepEqual(dates.map(day), ["6/1 18:0", "6/3 9:30", "6/8 7:0", "6/8 18:0"]);
});

test("a new time on the same weekday moves the dates and keeps the bookings", () => {
  const [c] = groupClasses(monWed(), now);
  const r = planChanges(c!, [{ day: 1, time: "19:00" }, { day: 3, time: "18:00" }], new Date(2026, 5, 17), now);
  assert.deepEqual(r.move.map((m) => day(m.to)), ["6/1 19:0", "6/8 19:0", "6/15 19:0"]);
  assert.equal(r.add.length + r.cancel.length, 0);
});

test("dropping a day cancels it and a new day is added to the same last day", () => {
  const [c] = groupClasses(monWed(), now);
  const r = planChanges(c!, [{ day: 1, time: "18:00" }, { day: 5, time: "09:00" }], new Date(2026, 5, 17), now);
  assert.deepEqual(r.cancel.map((s) => day(new Date(s.starts_at))), ["6/3 18:0", "6/10 18:0", "6/17 18:0"]);
  assert.deepEqual(r.add.map(day), ["6/5 9:0", "6/12 9:0"]);
  assert.equal(r.move.length, 0);
});

test("a later last day only adds dates after the current ones, and an earlier one cancels the rest", () => {
  const list = monWed().filter((_, i) => i !== 2); // June 8 was cancelled by hand
  const [c] = groupClasses(list, now);
  assert.deepEqual(planChanges(c!, c!.slots, new Date(2026, 5, 24), now), { add: [new Date(2026, 5, 22, 18, 0), new Date(2026, 5, 24, 18, 0)], move: [], cancel: [] });
  assert.equal(planChanges(c!, c!.slots, new Date(2026, 5, 10), now).cancel.length, 2);
});

test("times read as a sentence", () => {
  assert.equal(slotsLabel([{ day: 3, time: "18:00" }, { day: 1, time: "18:00" }]), "Mon and Wed at 6:00 PM");
  assert.equal(slotsLabel([{ day: 1, time: "09:00" }, { day: 3, time: "18:30" }]), "Mon at 9:00 AM, Wed at 6:30 PM");
  assert.equal(slotsLabel([{ day: 0, time: "00:15" }]), "Sunday at 12:15 AM");
});
