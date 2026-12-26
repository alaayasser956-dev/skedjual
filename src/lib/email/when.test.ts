import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingWhen } from "./when";

test("emails show only the date and time a service really has", () => {
  const start = new Date("2030-01-07T10:00:00Z");
  const dateText = "Monday, January 7, 2030";
  assert.deepEqual(bookingWhen(start, "Africa/Cairo", null), { dateText, timeText: "12:00 PM" });
  assert.deepEqual(bookingWhen(start, "Africa/Cairo", { has_time: false }), { dateText, timeText: "" });
  assert.deepEqual(bookingWhen(start, "Africa/Cairo", { has_schedule: false }), { dateText: "", timeText: "" });
});
