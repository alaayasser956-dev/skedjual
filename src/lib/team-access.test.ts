import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ROLE_ACCESS, findPage, mergePeople, roleOf, resolveLocationIds, resolveOwnStaffId, resolvePermissions } from "./team-access";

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

test("access is shown as the ready-made role it matches", () => {
  for (const id of ["manager", "front_desk", "staff"] as const) assert.equal(roleOf(ROLE_ACCESS[id]), id);
  assert.equal(roleOf({ ...ROLE_ACCESS.front_desk, own_bookings_only: true }), "custom");
  assert.equal(roleOf({ access: "custom", permissions: { ...ROLE_ACCESS.front_desk.permissions, services: true } }), "custom");
  assert.equal(roleOf({ access: "custom", permissions: null }), "custom");
});

test("someone who takes bookings and signs in is listed once", () => {
  const emp = (id: string, name: string) => ({ id, name, email: `${id}@old.test`, image_url: null, is_active: true });
  const people = mergePeople(
    [emp("e1", "Nour"), emp("e2", "Dina")],
    [{ member_id: "m1", email: "nour@x.test", full_name: "N", employee_id: "e1" }, { member_id: "m2", email: "ali@x.test", full_name: null, employee_id: null }, { member_id: "m3", email: "z@x.test", full_name: "Zed", employee_id: "gone" }],
  );
  assert.deepEqual(people.map((p) => [p.name, p.email, !!p.employee, !!p.login]), [
    ["ali@x.test", "ali@x.test", false, true], ["Dina", "e2@old.test", true, false], ["Nour", "nour@x.test", true, true], ["Zed", "z@x.test", false, true],
  ]);
});
