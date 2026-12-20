import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isApprovedOwner, canSendAutomaticReminder } from "./account-security";
import { requireApprovedOwner } from "./team-owner.server";

const approved = { approval_status: "approved", is_active: true, features: {} };
const paid = { tier: "pro", status: "active", current_period_end: null };
const now = Date.parse("2026-12-07T04:45:00Z");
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
test("automatic reminders require a paid subscription, including legacy max", () => {
  assert.equal(canSendAutomaticReminder(approved, paid, now), true);
  assert.equal(canSendAutomaticReminder(approved, { ...paid, tier: "max" }, now), true);
  assert.equal(canSendAutomaticReminder(approved, { ...paid, tier: "starter" }, now), false);
  assert.equal(canSendAutomaticReminder(approved, undefined, now), false);
});
test("automatic reminders reject inactive or expired subscriptions", () => {
  for (const status of ["none", "canceled", "past_due", "incomplete"]) {
    assert.equal(canSendAutomaticReminder(approved, { ...paid, status }, now), false);
  }
  assert.equal(canSendAutomaticReminder(approved, { ...paid, status: "trialing" }, now), true);
  assert.equal(canSendAutomaticReminder(approved, { ...paid, current_period_end: "2026-12-07T04:44:00Z" }, now), false);
});
test("automatic reminders respect approval, activation and the owner's opt-out", () => {
  assert.equal(canSendAutomaticReminder({ ...approved, approval_status: "pending" }, paid, now), false);
  assert.equal(canSendAutomaticReminder({ ...approved, is_active: false }, paid, now), false);
  assert.equal(canSendAutomaticReminder({ ...approved, features: { email_reminders_enabled: false } }, paid, now), false);
  assert.equal(canSendAutomaticReminder(undefined, paid, now), false);
});
test("manual reminders need an approved active business on a paid plan, even if automatic reminders are switched off", async () => {
  const { hasReminderEntitlement } = await import("./account-security");
  assert.equal(hasReminderEntitlement(approved, paid, now), true);
  assert.equal(hasReminderEntitlement(approved, { ...paid, tier: "starter" }, now), false);
  assert.equal(hasReminderEntitlement(approved, null, now), false);
  assert.equal(hasReminderEntitlement({ ...approved, is_active: false }, paid, now), false);
  assert.equal(hasReminderEntitlement({ ...approved, approval_status: "pending" }, paid, now), false);
  assert.equal(hasReminderEntitlement(approved, paid, now), true);
});
