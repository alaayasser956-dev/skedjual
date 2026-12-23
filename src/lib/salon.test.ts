import { test } from "node:test";
import assert from "node:assert/strict";
import { collapseVisits, layoutLanes, lengthLabel, visitSummary } from "./salon";

const row = (id: string, hour: string, minutes: number, status = "confirmed", visit_id: string | null = "v") =>
  ({ id, visit_id, starts_at: `2030-01-07T${hour}:00Z`, duration_minutes: minutes, status });

test("a visit's rows become one entry, led by its first service", () => {
  const [visit, single, ...rest] = collapseVisits([row("b", "11:00", 90), row("x", "10:00", 30, "pending", null), row("a", "10:00", 60)]);
  assert.equal(rest.length, 0);
  assert.equal(visit.id, "a");
  assert.equal(visit.duration_minutes, 150);
  assert.deepEqual(visit.parts.map((p) => p.id), ["a", "b"]);
  assert.equal(single.id, "x");
});

test("a service cancelled on its own leaves the rest of the visit standing", () => {
  const [visit] = collapseVisits([row("a", "10:00", 60, "cancelled"), row("b", "11:00", 90, "pending"), row("c", "12:30", 30, "completed")]);
  assert.equal(visit.id, "b");
  assert.equal(visit.status, "pending");
  assert.equal(visit.duration_minutes, 120);
  const [gone] = collapseVisits([row("a", "10:00", 60, "cancelled"), row("b", "11:00", 90, "cancelled")]);
  assert.equal(gone.status, "cancelled");
  assert.equal(gone.parts.length, 2);
});

test("the summary names one person once", () => {
  assert.equal(visitSummary([{ name: "Haircut", staff: "Sara" }, { name: "Colour", staff: "Sara" }]), "Haircut and Colour with Sara");
  assert.equal(visitSummary([{ name: "Haircut", staff: "Mona" }, { name: "Wax", staff: null }]), "Haircut with Mona, Wax");
  assert.equal(visitSummary([{ name: "Wax", staff: null }]), "Wax");
});

test("lengths read naturally", () => {
  assert.deepEqual([45, 60, 135].map(lengthLabel), ["45 min", "1 h", "2 h 15 min"]);
});

test("only overlapping bookings share a column's width", () => {
  const lanes = layoutLanes([row("a", "10:00", 60), row("b", "10:30", 60), row("c", "11:00", 30), row("d", "12:00", 30)]);
  assert.deepEqual(lanes.map((l) => [l.item.id, l.lane, l.lanes]), [["a", 0, 2], ["b", 1, 2], ["c", 0, 2], ["d", 0, 1]]);
});
