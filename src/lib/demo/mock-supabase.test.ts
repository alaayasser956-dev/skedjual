import { strict as assert } from "node:assert";
import { test } from "node:test";
import { demoClient, resetDemoDb } from "./mock-supabase";
import { DEMO_USER_ID } from "./demo-mode";

const clients = async () => (await demoClient.from("imported_clients").select("id, name, email, client_code").eq("user_id", DEMO_USER_ID).order("client_seq", { ascending: true })).data as any[];

test("a booking from a known email joins that client's history instead of creating a client", async () => {
  resetDemoDb();
  const before = await clients();
  const known = before[0];
  const { error } = await demoClient.from("bookings").insert({ user_id: DEMO_USER_ID, customer_name: "Someone else", customer_email: known.email.toUpperCase(), starts_at: new Date().toISOString(), duration_minutes: 30 });
  assert.equal(error, null);
  const after = await clients();
  assert.equal(after.length, before.length);
  const { data } = await demoClient.from("bookings").select("client_ref").eq("customer_name", "Someone else").single();
  assert.equal((data as any).client_ref, known.id);
});

test("a brand-new customer gets the next sequential client ID", async () => {
  resetDemoDb();
  const before = await clients();
  await demoClient.from("bookings").insert({ user_id: DEMO_USER_ID, customer_name: "Brand New", customer_email: "brand.new@example.com", starts_at: new Date().toISOString(), duration_minutes: 30 });
  const after = await clients();
  assert.equal(after.at(-1)!.client_code, `CL-${String(before.length + 1).padStart(7, "0")}`);
});

test("a supplied client ID that is already taken is rejected, and cancelled bookings free the slot count", async () => {
  resetDemoDb();
  const dup = await demoClient.from("imported_clients").insert({ user_id: DEMO_USER_ID, name: "Dup", client_code: "1" });
  assert.ok(dup.error);
  const at = new Date(Date.now() + 5 * 86400000).toISOString();
  const { data: b } = await demoClient.from("bookings").insert({ user_id: DEMO_USER_ID, customer_name: "Slot", customer_email: "slot@example.com", starts_at: at, duration_minutes: 30 }).select("id").single();
  const count = async () => ((await demoClient.rpc("get_slot_counts", { p_business_id: DEMO_USER_ID, p_from: new Date(Date.now() + 4 * 86400000).toISOString(), p_to: new Date(Date.now() + 6 * 86400000).toISOString() })).data as any[]).find((r) => r.starts_at === at)?.taken_count ?? 0;
  assert.equal(await count(), 1);
  await demoClient.from("bookings").update({ status: "cancelled" }).eq("id", (b as any).id);
  assert.equal(await count(), 0);
});

test("the sample booking link stays fixed when business settings are saved", async () => {
  resetDemoDb();
  await demoClient.from("profiles").update({ business_name: "Renamed", slug: "renamed" }).eq("id", DEMO_USER_ID);
  const { data } = await demoClient.from("profiles").select("business_name, slug").eq("id", DEMO_USER_ID).single();
  assert.equal((data as any).business_name, "Renamed");
  assert.equal((data as any).slug, "skedjual-live-demo");
});
