import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../integrations/supabase/types";

const url = process.env["VITE_SUPABASE_URL"];
const key = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url || !key) throw new Error("Public backend configuration is required for access tests.");
const anonymous = createClient<Database>(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

test("anonymous callers cannot browse the category table", async () => {
  const { data, error } = await anonymous.from("service_categories").select("id");
  assert.equal(error?.code, "42501");
  assert.equal(data, null);
});

test("public booking categories are limited to the requested business", async () => {
  const { data: businesses, error: businessError } = await anonymous.rpc("get_business_by_slug", { p_slug: "skedjual" });
  assert.equal(businessError, null);
  const business = businesses?.[0];
  assert.ok(business, "Public test business must exist");
  const { data: services, error: servicesError } = await anonymous.rpc("get_active_services_for_business", { p_business_id: business.id });
  assert.equal(servicesError, null);
  const { data: categories, error } = await anonymous.rpc("get_booking_categories_for_business", { p_business_id: business.id });
  assert.equal(error, null);
  assert.ok(categories && categories.length > 0, "Bookable categories must remain available");
  for (const category of categories) {
    assert.ok(services?.some((service) => service.category_id === category.id));
  }
  const { data: unrelated, error: unrelatedError } = await anonymous.rpc("get_booking_categories_for_business", {
    p_business_id: "00000000-0000-0000-0000-000000000000",
  });
  assert.equal(unrelatedError, null);
  assert.deepEqual(unrelated, []);
});

test("anonymous callers cannot list business assets", async () => {
  const { data, error } = await anonymous.storage.from("business-assets").list("", { limit: 100 });
  assert.equal(error, null);
  assert.deepEqual(data, []);
});