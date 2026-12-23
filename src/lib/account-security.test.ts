import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isApprovedOwner, canSendAutomaticReminder, canSendReminder } from "./account-security";
import { requireApprovedOwner } from "./team-owner.server";

const approved = { approval_status: "approved", is_active: true, features: {} };
test("only an approved active owner can manage team accounts", () => {
  assert.equal(isApprovedOwner(approved, false), true);
  assert.equal(isApprovedOwner({ ...approved, approval_status: "pending" }, false), false);
  assert.equal(isApprovedOwner({ ...approved, is_active: false }, false), false);
  assert.equal(isApprovedOwner(approved, true), false);
  assert.equal(isApprovedOwner(null, false), false);
});
test("team owner gate fails closed on profile or membership lookup errors", async () => {
  for (const failedTable of ["profiles", "team_members"]) {
    const fake = { from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({
      data: table === "profiles" ? approved : null, error: table === failedTable ? { message: "unavailable" } : null,
    }) }) }) }) } as unknown as Parameters<typeof requireApprovedOwner>[0];
    await assert.rejects(requireApprovedOwner(fake, "owner"), (error: unknown) => error instanceof Response && error.status === 403);
  }
});
test("reminders need an approved, active account with the admin's switch on", () => {
  for (const can of [canSendReminder, canSendAutomaticReminder]) {
    assert.equal(can(approved), true);
    assert.equal(can({ ...approved, features: { email_reminders_enabled: true } }), true);
    assert.equal(can({ ...approved, features: { email_reminders_enabled: false } }), false);
    assert.equal(can({ ...approved, approval_status: "pending" }), false);
    assert.equal(can({ ...approved, is_active: false }), false);
    assert.equal(can(undefined), false);
  }
});
test("an owner who turns automatic reminders off can still send one by hand", () => {
  const off = { ...approved, features: { reminders_off_by_owner: true } };
  assert.equal(canSendAutomaticReminder(off), false);
  assert.equal(canSendReminder(off), true);
});
