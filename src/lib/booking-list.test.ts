import { test } from "node:test";
import assert from "node:assert/strict";
import { dayLabel, groupByDay, listBookings, type BookingFilter } from "./booking-list";

const now = new Date(2030, 0, 9, 14, 0);
const at = (day: number, hour: number) => new Date(2030, 0, day, hour).toISOString();
const row = (id: string, starts_at: string, status = "confirmed", extra = {}) => ({
  id, starts_at, status, customer_name: id, customer_email: `${id}@example.com`, customer_phone: null, booking_code: null, ...extra,
});
const rows = [
  row("later", at(20, 10)),
  row("thisMorning", at(9, 9), "completed"),
  row("tomorrow", at(10, 10), "pending"),
  row("tonight", at(9, 18)),
  row("yesterday", at(8, 10)),
  row("lastWeek", at(2, 10)),
  row("called off", at(9, 16), "cancelled", { customer_phone: "+20 100 555 0102", booking_code: "BK-23AEE" }),
];
const ids = (f: Partial<BookingFilter>) => listBookings(rows, { range: "upcoming", status: "active", search: "", ...f }, now).map((b) => b.id);

test("upcoming is soonest first, keeps all of today and leaves out cancelled", () => {
  assert.deepEqual(ids({}), ["thisMorning", "tonight", "tomorrow", "later"]);
});

test("quick dates", () => {
  assert.deepEqual(ids({ range: "today" }), ["thisMorning", "tonight"]);
  assert.deepEqual(ids({ range: "tomorrow" }), ["tomorrow"]);
  assert.deepEqual(ids({ range: "week" }), ["thisMorning", "tonight", "tomorrow"]);
  assert.deepEqual(ids({ range: "past" }), ["yesterday", "lastWeek"]);
  assert.deepEqual(ids({ from: new Date(2030, 0, 8) }), ["yesterday"]);
  assert.deepEqual(ids({ from: new Date(2030, 0, 2), to: new Date(2030, 0, 8) }), ["lastWeek", "yesterday"]);
});

test("status filter", () => {
  assert.deepEqual(ids({ status: "pending" }), ["tomorrow"]);
  assert.deepEqual(ids({ status: "cancelled" }), ["called off"]);
});

test("search covers every date and cancelled bookings", () => {
  assert.deepEqual(ids({ search: "LASTWEEK" }), ["lastWeek"]);
  assert.deepEqual(ids({ search: "bk-23" }), ["called off"]);
  assert.deepEqual(ids({ search: "01005550102" }), ["called off"]);
  assert.deepEqual(ids({ search: "nobody" }), []);
});

test("days are grouped and named", () => {
  const groups = groupByDay(listBookings(rows, { range: "upcoming", status: "active", search: "" }, now));
  assert.deepEqual(groups.map((g) => [dayLabel(g.day, now), g.items.length]), [
    ["Today · Wednesday, Jan 9", 2], ["Tomorrow · Thursday, Jan 10", 1], ["Sunday, Jan 20", 1],
  ]);
});
