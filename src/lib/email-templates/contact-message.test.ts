import { strict as assert } from "node:assert";
import { test } from "node:test";
import { template } from "./contact-message";

test("contact submissions go to the owner's chosen Yahoo address", () => {
  assert.equal(template.to, "alaayasser115@yahoo.com");
});