import { test } from "node:test";
import assert from "node:assert/strict";
import { fullPhone, whatsAppNumber } from "./phone";

test("the leading zero is dropped after the country code, except in Italy", () => {
  assert.equal(fullPhone("+20", "01012345678"), "+201012345678");
  assert.equal(fullPhone("+20", "101 234 5678"), "+201012345678");
  assert.equal(fullPhone("+44", "07700 900123"), "+447700900123");
  assert.equal(fullPhone("+39", "06 1234 5678"), "+390612345678");
});

test("a number pasted with its own country code is kept", () => {
  assert.equal(fullPhone("+20", "+20 101 234 5678"), "+201012345678");
  assert.equal(fullPhone("+20", "00971501234567"), "+971501234567");
});

test("something too short or too long is refused", () => {
  assert.equal(fullPhone("+20", "123"), null);
  assert.equal(fullPhone("+20", "1234567890123456"), null);
  assert.equal(fullPhone("+20", ""), null);
});

test("WhatsApp links repair numbers saved the old way", () => {
  assert.equal(whatsAppNumber("+2001012345678"), "201012345678");
  assert.equal(whatsAppNumber("+201012345678"), "201012345678");
  assert.equal(whatsAppNumber("010 1234 5678"), "201012345678");
  assert.equal(whatsAppNumber("0020 101 234 5678"), "201012345678");
  assert.equal(whatsAppNumber("+390612345678"), "390612345678");
  assert.equal(whatsAppNumber("n/a"), "");
});
