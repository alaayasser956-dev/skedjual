import { test } from "node:test";
import assert from "node:assert/strict";
import { generateDaySlots, peakLoad, DEFAULT_WORKING_HOURS, type BusyBlock } from "./availability";

const at = (iso: string) => new Date(iso);
const block = (starts_at: string, duration_minutes: number, staff_id: string | null = null): BusyBlock => ({
  starts_at, duration_minutes, staff_id, service_id: null,
});

test("a booking blocks every slot it overlaps, not just its start", () => {
  const blocks = [block("2030-01-07T08:00:00Z", 60)];
  assert.equal(peakLoad(blocks, null, at("2030-01-07T08:30:00Z"), at("2030-01-07T09:00:00Z")), 1);
  assert.equal(peakLoad(blocks, null, at("2030-01-07T07:30:00Z"), at("2030-01-07T08:30:00Z")), 1);
  assert.equal(peakLoad(blocks, null, at("2030-01-07T09:00:00Z"), at("2030-01-07T10:00:00Z")), 0);
  assert.equal(peakLoad(blocks, null, at("2030-01-07T07:00:00Z"), at("2030-01-07T08:00:00Z")), 0);
});

test("with a staff member chosen only their bookings count", () => {
  const blocks = [block("2030-01-07T08:00:00Z", 60, "sara")];
  assert.equal(peakLoad(blocks, "ahmed", at("2030-01-07T08:00:00Z"), at("2030-01-07T09:00:00Z")), 0);
  assert.equal(peakLoad(blocks, "sara", at("2030-01-07T08:00:00Z"), at("2030-01-07T09:00:00Z")), 1);
  assert.equal(peakLoad(blocks, null, at("2030-01-07T08:00:00Z"), at("2030-01-07T09:00:00Z")), 1);
});

test("peak counts bookings running at the same moment, not every overlap", () => {
  // 09:30-10:30 and 10:30-11:30 never run together, so a 10:00-11:00 booking meets only one at a time.
  const blocks = [block("2030-01-07T09:30:00Z", 60), block("2030-01-07T10:30:00Z", 60)];
  assert.equal(peakLoad(blocks, null, at("2030-01-07T10:00:00Z"), at("2030-01-07T11:00:00Z")), 1);
  const stacked = [block("2030-01-07T10:00:00Z", 60), block("2030-01-07T10:30:00Z", 60)];
  assert.equal(peakLoad(stacked, null, at("2030-01-07T10:15:00Z"), at("2030-01-07T11:15:00Z")), 2);
});

test("opening hours follow the business time zone, not the device", () => {
  // Monday 2030-01-07; Cairo is UTC+2 in January. 09:00-17:00 Cairo = 07:00-15:00 UTC.
  const slots = generateDaySlots(at("2030-01-07T12:00:00Z"), DEFAULT_WORKING_HOURS, 60, 60, "Africa/Cairo");
  assert.equal(slots[0].getTime(), Date.parse("2030-01-07T07:00:00.000Z"));
  assert.equal(slots[slots.length - 1].getTime(), Date.parse("2030-01-07T14:00:00.000Z"));
  assert.equal(slots.length, 8);
  // The same day in New York (UTC-5) gives different instants.
  const ny = generateDaySlots(at("2030-01-07T12:00:00Z"), DEFAULT_WORKING_HOURS, 60, 60, "America/New_York");
  assert.equal(ny[0].getTime(), Date.parse("2030-01-07T14:00:00.000Z"));
});

test("weekday is read on the business clock", () => {
  // 23:30 UTC Saturday is already Sunday 01:30 in Cairo: closed by default.
  assert.equal(generateDaySlots(at("2030-01-05T23:30:00Z"), DEFAULT_WORKING_HOURS, 60, 60, "Africa/Cairo").length, 0);
  // ...but it is still Saturday in New York, also closed; Friday 23:30 UTC is Saturday in Cairo (closed) but Friday in New York (open).
  assert.equal(generateDaySlots(at("2030-01-04T23:30:00Z"), DEFAULT_WORKING_HOURS, 60, 60, "Africa/Cairo").length, 0);
  assert.equal(generateDaySlots(at("2030-01-04T23:30:00Z"), DEFAULT_WORKING_HOURS, 60, 60, "America/New_York").length, 8);
});

test("closing at midnight means the end of the day", () => {
  const late = Object.fromEntries(Object.keys(DEFAULT_WORKING_HOURS).map((d) => [d, { enabled: true, open: "20:00", close: "00:00" }]));
  const slots = generateDaySlots(at("2030-01-07T12:00:00Z"), late, 60, 60, "Africa/Cairo");
  assert.deepEqual(slots.map((s) => new Date(s.getTime()).toISOString()), [
    "2030-01-07T18:00:00.000Z", "2030-01-07T19:00:00.000Z", "2030-01-07T20:00:00.000Z", "2030-01-07T21:00:00.000Z",
  ]);
});
