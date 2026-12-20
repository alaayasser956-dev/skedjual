import { strict as assert } from "node:assert";
import { test } from "node:test";
import { canReceiveBookingEmail } from "./team-notification-policy";

const member = { email: "team@example.com", access: "full", booking_emails_enabled: true };
test("team booking emails require explicit opt-in", () => {
  assert.equal(canReceiveBookingEmail({ ...member, booking_emails_enabled: false }, null), false);
  assert.equal(canReceiveBookingEmail({ ...member, booking_emails_enabled: undefined }, null), false);
  assert.equal(canReceiveBookingEmail(member, null), true);
});
test("custom accounts must have booking access", () => {
  assert.equal(canReceiveBookingEmail({ ...member, access: "custom", permissions: { bookings: false } }, null), false);
});
test("team emails respect assigned locations", () => {
  const limited = { ...member, access: "custom", permissions: { bookings: true }, location_ids: ["location-a"] };
  assert.equal(canReceiveBookingEmail(limited, "location-a"), true);
  assert.equal(canReceiveBookingEmail(limited, "location-b"), false);
  assert.equal(canReceiveBookingEmail(limited, null), false);
});