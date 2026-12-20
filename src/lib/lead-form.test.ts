import { test } from "node:test";
import assert from "node:assert/strict";
import { validateLeadContact, cleanRecipientEmails, parseLeadQuestions, validateLeadAnswers, type LeadQuestion } from "./lead-form";

const questions: LeadQuestion[] = [
  { id: "a", label: "Company", type: "text", required: true, options: [] },
  { id: "b", label: "Team size", type: "select", required: false, options: ["1-10", "11-50"] },
];

test("a required question must be answered", () => {
  const r = validateLeadAnswers(questions, { b: "1-10" });
  assert.equal(r.ok, false);
});

test("a dropdown answer must be one of the owner's options", () => {
  const r = validateLeadAnswers(questions, { a: "Acme", b: "500+" });
  assert.equal(r.ok, false);
});

test("valid answers are kept with their question labels, unknown questions ignored", () => {
  const r = validateLeadAnswers(questions, { a: "Acme", b: "11-50", z: "ignored" });
  assert.deepEqual(r, { ok: true, answers: [{ question: "Company", answer: "Acme" }, { question: "Team size", answer: "11-50" }] });
});

test("recipient emails are cleaned, de-duplicated and capped at 10", () => {
  const many = Array.from({ length: 12 }, (_, i) => `p${i}@x.com`);
  const { emails, invalid } = cleanRecipientEmails([" Sales@X.com ", "sales@x.com", "nope", ...many]);
  assert.equal(emails[0], "sales@x.com");
  assert.equal(emails.length, 10);
  assert.deepEqual(invalid, ["nope"]);
});

test("dropdowns without options are dropped from stored questions", () => {
  assert.equal(parseLeadQuestions([{ id: "x", label: "Pick", type: "select", required: true, options: [] }]).length, 0);
});

test("individual contact questions reject blank names and invalid emails", () => {
  assert.deepEqual(validateLeadContact(" ", "invalid", "", false), { name: "Please enter your full name.", email: "Please enter a valid email address." });
});
test("phone is required only when enabled; valid contact can continue", () => {
  assert.deepEqual(validateLeadContact("Sam", "sam@example.com", "", true), { phone: "Please add your phone number." });
  assert.deepEqual(validateLeadContact("Sam", "sam@example.com", "", false), {});
});
