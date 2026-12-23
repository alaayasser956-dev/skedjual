import { strict as assert } from "node:assert";
import { test } from "node:test";
import { findPage, resolveLocationIds, resolveOwnStaffId, resolvePermissions } from "./team-access";

const custom = { access: "custom" as const, permissions: { bookings: true, settings: true }, location_ids: ["a"], own_bookings_only: true, employee_id: "e" };
const full = { ...custom, access: "full" as const };

test("owners and full accounts get every section, custom accounts only what is on, and never settings", () => {
  assert.ok(Object.values(resolvePermissions(null)).every((v) => v === true));
  assert.ok(Object.values(resolvePermissions(full)).every((v) => v === true));
  assert.deepEqual(resolvePermissions(custom), { overview: false, bookings: true, clients: false, services: false, scan: false, settings: false });
  assert.ok(Object.values(resolvePermissions(null, true)).every((v) => v === false));
});

test("location and own-booking limits apply to custom accounts only", () => {
  assert.deepEqual(resolveLocationIds(custom), ["a"]);
  assert.equal(resolveLocationIds({ ...custom, location_ids: [] }), null);
  assert.equal(resolveLocationIds(full), null);
  assert.equal(resolveOwnStaffId(custom), "e");
  assert.equal(resolveOwnStaffId({ ...custom, employee_id: null }), "none");
  assert.equal(resolveOwnStaffId(full), null);
});

test("an address is matched to its own page", () => {
  const pages = [{ to: "/dashboard", exact: true }, { to: "/dashboard/studio", exact: true }, { to: "/dashboard/studio/setup", exact: false }, { to: "/dashboard/clients", exact: false }];
  assert.equal(findPage(pages, "/dashboard/")?.to, "/dashboard");
  assert.equal(findPage(pages, "/dashboard/studio/setup")?.to, "/dashboard/studio/setup");
  assert.equal(findPage(pages, "/dashboard/clients")?.to, "/dashboard/clients");
  assert.equal(findPage(pages, "/dashboard/unknown"), undefined);
});
