import { test } from "node:test";
import assert from "node:assert/strict";
import { startingHours, summarizeHours } from "./service-hours";
import { DEFAULT_WORKING_HOURS, type WorkingHours } from "./availability";

const week = (days: number[], open = "10:00", close = "21:30"): WorkingHours =>
  Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), { enabled: days.includes(d), open, close }]));
const svc = (location_id: string | null, working_hours: WorkingHours) => ({ location_id, working_hours });

test("schedules read as one short line", () => {
  assert.equal(summarizeHours(DEFAULT_WORKING_HOURS), "Mon to Fri, 9 AM to 5 PM");
  assert.equal(summarizeHours(week([0, 1, 2, 3, 4, 5, 6])), "Every day, 10 AM to 9:30 PM");
  assert.equal(summarizeHours(week([0, 1, 2, 3, 4, 6])), "Sun to Thu, Sat, 10 AM to 9:30 PM");
  assert.equal(summarizeHours(week([5, 6]), false), "Fri, Sat");
  assert.equal(summarizeHours(week([])), "No days open");
  const mixed = week([1, 2, 3, 5]);
  mixed["5"] = { enabled: true, open: "14:00", close: "00:00" };
  assert.equal(summarizeHours(mixed), "Mon to Wed, 10 AM to 9:30 PM · Fri, 2 PM to 12 AM");
});

test("a new service copies the hours most used at its location", () => {
  const list = [svc("a", week([1])), svc("b", week([2])), svc("b", week([3])), svc("b", week([3]))];
  assert.deepEqual(startingHours(list, "a", "Africa/Cairo"), { hours: week([1]), inherited: true });
  assert.deepEqual(startingHours(list, "b", "Africa/Cairo").hours, week([3]));
  assert.deepEqual(startingHours(list, "new", "Africa/Cairo").hours, week([3]));
});

test("the first service starts with the local work week", () => {
  assert.equal(summarizeHours(startingHours([], null, "Africa/Cairo").hours), "Sun to Thu, 9 AM to 5 PM");
  assert.equal(summarizeHours(startingHours([], null, "Europe/London").hours), "Mon to Fri, 9 AM to 5 PM");
  assert.equal(DEFAULT_WORKING_HOURS["0"].enabled, false);
});
