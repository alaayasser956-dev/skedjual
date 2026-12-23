import { strict as assert } from "node:assert";
import { test } from "node:test";
import { classesToFinish, clientBalances, clientsToRenew, currentRate, isPackageUsable, weeklyOccurrences, type ClassSession, type CustomerPackage } from "./studio";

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

test("a client's balance adds up their usable packages", () => {
  const b = clientBalances([pkg({ id: "1" }), pkg({ id: "2", sessions_remaining: 2, expires_at: "2026-06-10T00:00:00Z" }), pkg({ id: "3", client_id: "d", sessions_remaining: 0 }), pkg({ id: "4", client_id: "e", sessions_total: null, sessions_remaining: null, expires_at: "2026-06-05T00:00:00Z" })], at);
  assert.deepEqual(b.get("c"), { left: 5, expiresAt: null });
  assert.deepEqual(b.get("d"), { left: 0, expiresAt: null });
  assert.deepEqual(b.get("e"), { left: -1, expiresAt: "2026-06-05T00:00:00Z" });
});

test("renewals list low, ending and recently finished packages, not people who left long ago", () => {
  const list = clientsToRenew([
    pkg({ client_id: "plenty", sessions_remaining: 6 }),
    pkg({ client_id: "low", sessions_remaining: 2 }),
    pkg({ client_id: "ending", sessions_total: null, sessions_remaining: null, expires_at: "2026-06-05T00:00:00Z" }),
    pkg({ client_id: "finished", sessions_remaining: 0, expires_at: "2026-06-20T00:00:00Z" }),
    pkg({ client_id: "gone", sessions_remaining: 0, expires_at: "2026-02-01T00:00:00Z" }),
    pkg({ client_id: "renewed", sessions_remaining: 0 }), pkg({ client_id: "renewed", sessions_remaining: 8 }),
  ], at);
  assert.deepEqual(list.map((r) => r.clientId), ["finished", "low", "ending"]);
});

test("the rate that counts today is the latest one that has started", () => {
  const rate = (starts_on: string, pay_value: number) => ({ employee_id: "e", starts_on, pay_type: "percent" as const, pay_value });
  const rates = [rate("2000-01-01", 30), rate("2026-06-01", 40), rate("2026-07-01", 50)];
  assert.equal(currentRate(rates, "e", "2026-06-15")?.pay_value, 40);
  assert.equal(currentRate(rates, "other", "2026-06-15"), null);
});

test("classes to finish are over, not cancelled, and have someone unmarked", () => {
  const s = (id: string, starts_at: string, status = "scheduled") => ({ id, starts_at, status, duration_minutes: 60 }) as ClassSession;
  const c = (booked: number, attended: number, absent = 0) => ({ booked, attended, absent, capacity: 8 });
  const list = classesToFinish(
    [s("open", "2026-06-01T08:00:00Z"), s("done", "2026-06-01T07:00:00Z"), s("running", "2026-06-01T09:30:00Z"), s("off", "2026-06-01T06:00:00Z", "cancelled")],
    { open: c(4, 2, 1), done: c(3, 2, 1), running: c(3, 0), off: c(2, 0) }, at);
  assert.deepEqual(list.map((x) => [x.session.id, x.open]), [["open", 1]]);
});
