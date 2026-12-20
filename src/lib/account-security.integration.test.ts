import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../integrations/supabase/types";

const sessionFile = process.env["SECURITY_TEST_SESSION_FILE"];
const url = process.env["VITE_SUPABASE_URL"];
const key = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

test("pending accounts cannot self-approve, reactivate, publish, or enroll team accounts", { skip: !sessionFile || process.env["SECURITY_TEST_APPROVED"] === "true" }, async () => {
  assert.ok(url && key && sessionFile);
  const saved = JSON.parse(readFileSync(sessionFile, "utf8"));
  const session = saved.session ?? saved;
  assert.equal(typeof session.access_token, "string");
  const client = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: user } = await client.auth.getUser(session.access_token);
  assert.ok(user.user);
  const id = user.user.id;
  const initial = await client.from("profiles").select("approval_status, is_active, full_name").eq("id", id).single();
  assert.equal(initial.data?.approval_status, "pending", "Use an isolated pending test account");
  const approval = await client.from("profiles").update({ approval_status: "approved" }).eq("id", id);
  assert.equal(approval.error?.code, "42501");
  const activation = await client.from("profiles").update({ is_active: !initial.data?.is_active }).eq("id", id);
  assert.equal(activation.error?.code, "42501");
  const settings = await client.from("profiles").update({ full_name: initial.data?.full_name ?? null }).eq("id", id).select("id");
  assert.equal(settings.error, null);
  assert.equal(settings.data?.length, 1, "Normal settings edits remain available");
  const service = await client.from("services").insert({ user_id: id, name: "Blocked pending security test", duration_minutes: 30, price_cents: 0 });
  assert.equal(service.error?.code, "42501");
  const team = await client.from("team_members").insert({ owner_id: id, member_id: id, email: "blocked@example.com", access: "full" });
  assert.equal(team.error?.code, "42501");
  const credential = await client.from("reminder_scheduler_credentials").select("id");
  assert.equal(credential.error?.code, "42501");
  const services = await client.rpc("get_active_services_for_business", { p_business_id: id });
  assert.equal(services.error, null);
  assert.deepEqual(services.data, []);
});

test("approved owners retain public services but cannot bypass team-management checks", { skip: !sessionFile || process.env["SECURITY_TEST_APPROVED"] !== "true" }, async () => {
  assert.ok(url && key && sessionFile);
  const saved = JSON.parse(readFileSync(sessionFile, "utf8"));
  const session = saved.session ?? saved;
  const client = createClient<Database>(url, key, {
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: user } = await client.auth.getUser(session.access_token);
  assert.ok(user.user);
  const id = user.user.id;
  const profile = await client.from("profiles").select("approval_status, is_active").eq("id", id).single();
  assert.equal(profile.data?.approval_status, "approved");
  assert.equal(profile.data?.is_active, true);
  const service = await client.from("services").insert({ user_id: id, name: "Isolated security test service", duration_minutes: 30, price_cents: 0 }).select("id").single();
  assert.equal(service.error, null);
  assert.ok(service.data);
  try {
    const publicClient = createClient<Database>(url, key, { auth: { persistSession: false } });
    const listed = await publicClient.rpc("get_active_services_for_business", { p_business_id: id });
    assert.equal(listed.error, null);
    assert.ok(listed.data?.some((row) => row.id === service.data?.id));
    const insert = await client.from("team_members").insert({ owner_id: id, member_id: id, email: "blocked@example.com", access: "full" });
    assert.equal(insert.error?.code, "42501");
    const update = await client.from("team_members").update({ access: "full" }).eq("owner_id", id);
    assert.equal(update.error?.code, "42501");
    const remove = await client.from("team_members").delete().eq("owner_id", id);
    assert.equal(remove.error?.code, "42501");
  } finally {
    const cleanup = await client.from("services").delete().eq("id", service.data.id);
    assert.equal(cleanup.error, null);
  }
});

test("a public project key cannot trigger scheduled reminder sending", async () => {
  assert.ok(key);
  const attempts: Record<string, string>[] = [{ apikey: key }, { Authorization: `Bearer ${key}` }, { "x-cron-secret": "not-the-private-scheduler-credential" }];
  for (const headers of attempts) {
    const response = await fetch("http://localhost:8080/api/public/hooks/send-reminders", { method: "POST", headers });
    assert.equal(response.status, 401);
  }
});
