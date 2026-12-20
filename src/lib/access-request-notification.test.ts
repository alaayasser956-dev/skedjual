import { strict as assert } from "node:assert";
import { test } from "node:test";
import { notifyAccessRequest } from "./access-request-notification.server";

const request = { id: "request-123", businessName: "The Studio", fullName: "Alex", email: "alex@example.com" };

test("each access request emails both specified owners separately", async () => {
  const calls: { name: string; to: string; key?: string }[] = [];
  await notifyAccessRequest(request, async (name, to, options) => {
    calls.push({ name, to, ...(options?.idempotencyKey ? { key: options.idempotencyKey } : {}) });
    return { sent: true };
  });
  assert.deepEqual(calls, [
    { name: "access-request", to: "alaayasser115@yahoo.com", key: "access-request-request-123-alaayasser115@yahoo.com" },
    { name: "access-request", to: "alaayhanafy@gmail.com", key: "access-request-request-123-alaayhanafy@gmail.com" },
  ]);
});

test("a suppressed owner does not stop the other owner's notification", async () => {
  const recipients: string[] = [];
  const result = await notifyAccessRequest(request, async (_name, to) => {
    recipients.push(to);
    return to === "alaayasser115@yahoo.com" ? { sent: false, reason: "recipient_suppressed" } : { sent: true };
  });
  assert.deepEqual(recipients, ["alaayasser115@yahoo.com", "alaayhanafy@gmail.com"]);
  assert.equal(result.notified, true);
});