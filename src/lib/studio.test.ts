import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isPackageUsable, weeklyOccurrences, type CustomerPackage } from "./studio";

const pkg = (over: Partial<CustomerPackage>): CustomerPackage => ({
  id: "p", client_id: "c", package_id: null, name: "Standard", sessions_total: 8, sessions_remaining: 3, price_cents: 0,
  purchased_at: "2026-01-01T00:00:00Z", expires_at: null, status: "active", ...over,
});
const at = new Date("2026-06-01T10:00:00Z");

test("a package is usable while sessions remain and it has not expired", () => {
  assert.equal(isPackageUsable(pkg({}), at), true);
  assert.equal(isPackageUsable(pkg({ expires_at: "2026-06-02T00:00:00Z" }), at), true);
});

test("a package is not usable once used up, expired or cancelled", () => {
  assert.equal(isPackageUsable(pkg({ sessions_remaining: 0 }), at), false);
  assert.equal(isPackageUsable(pkg({ expires_at: "2026-05-31T00:00:00Z" }), at), false);
  assert.equal(isPackageUsable(pkg({ status: "cancelled" }), at), false);
});

test("an unlimited membership is usable with no session balance", () => {
  assert.equal(isPackageUsable(pkg({ sessions_total: null, sessions_remaining: null }), at), true);
});

test("a recurring class creates one class per chosen weekday up to the end date", () => {
  // Mon 1 Jun 2026 to Sun 14 Jun 2026, Mondays and Wednesdays at 09:30
  const dates = weeklyOccurrences(new Date(2026, 5, 1), new Date(2026, 5, 14), [1, 3], 9, 30);
  assert.deepEqual(dates.map((d) => d.getDate()), [1, 3, 8, 10]);
  assert.ok(dates.every((d) => d.getHours() === 9 && d.getMinutes() === 30));
});

test("a recurring class creates nothing when no chosen weekday falls in the range", () => {
  assert.deepEqual(weeklyOccurrences(new Date(2026, 5, 1), new Date(2026, 5, 2), [5], 9, 0), []);
});
