import { test } from "node:test";
import assert from "node:assert/strict";
import { getCancelState } from "./booking-ticket";

const now = Date.parse("2026-12-22T10:00:00Z");
const base = { status: "confirmed", startsAt: "2026-12-22T12:00:00Z", hasSchedule: true, cutoffHours: 0 };

test("an upcoming booking can be cancelled", () => {
  assert.equal(getCancelState(base, now).allowed, true);
  assert.equal(getCancelState({ ...base, status: "pending" }, now).allowed, true);
});

test("a started booking cannot be cancelled", () => {
  assert.deepEqual(getCancelState({ ...base, startsAt: "2026-12-22T10:00:00Z" }, now), {
    allowed: false, reason: "too_late", cutoffHours: 0,
  });
});

test("the studio cut-off is respected", () => {
  assert.equal(getCancelState({ ...base, cutoffHours: 1 }, now).allowed, true);
  assert.equal(getCancelState({ ...base, cutoffHours: 2 }, now).allowed, false);
});

test("finished and cancelled bookings are closed", () => {
  for (const status of ["completed", "cancelled"]) {
    const state = getCancelState({ ...base, status }, now);
    assert.equal(state.allowed === false && state.reason, "closed");
  }
});

test("a service without a schedule stays cancellable after its booking moment", () => {
  assert.equal(getCancelState({ ...base, hasSchedule: false, startsAt: "2026-12-22T09:00:00Z" }, now).allowed, true);
});
