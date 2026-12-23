import { strict as assert } from "node:assert";
import { test } from "node:test";
import { FEATURE_GROUPS, FEATURE_KEYS, attentionReason, describeActivity, isBusiness, type AdminAccount } from "./admin-accounts";

const now = Date.parse("2026-12-23T00:00:00Z");
const base = {
  approval_status: "approved", is_active: true, business_module: "standard", is_admin: false, business_id: null,
  service_count: 3, booking_count: 5, last_booking_at: "2026-12-20T00:00:00Z",
} as AdminAccount;

test("team logins and admin-only logins are not businesses", () => {
  assert.equal(isBusiness(base), true);
  assert.equal(isBusiness({ ...base, business_id: "owner" }), false);
  assert.equal(isBusiness({ ...base, is_admin: true }), true);
  assert.equal(isBusiness({ ...base, is_admin: true, service_count: 0, booking_count: 0 }), false);
});
test("only active businesses that have not started or went quiet need a check", () => {
  assert.equal(attentionReason(base, now), null);
  assert.equal(attentionReason({ ...base, service_count: 0 }, now), "No services yet");
  assert.equal(attentionReason({ ...base, service_count: 0, business_module: "studios" }, now), null);
  assert.equal(attentionReason({ ...base, booking_count: 0, last_booking_at: null }, now), "No bookings yet");
  assert.equal(attentionReason({ ...base, last_booking_at: "2026-12-01T00:00:00Z" }, now), "No new bookings for 22 days");
  assert.equal(attentionReason({ ...base, service_count: 0, is_active: false }, now), null);
  assert.equal(attentionReason({ ...base, service_count: 0, approval_status: "pending" }, now), null);
});
test("every switch is shown once", () => {
  assert.deepEqual(FEATURE_GROUPS.flatMap((g) => g.items.map((i) => i.key)).sort(), [...FEATURE_KEYS].sort());
});
test("activity reads as words", () => {
  assert.equal(describeActivity("switch_changed", "qr_enabled:off"), "Turned off QR check-in");
  assert.equal(describeActivity("switch_changed", "lead_form:on"), "Turned on Lead form");
  assert.equal(describeActivity("account_deleted", "2 team logins deleted too"), "Deleted the account. 2 team logins deleted too");
});
