import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { addDays, format, isSameDay, isToday, startOfDay } from "date-fns";
import { bizDate, businessZone, fromPicker, setBusinessZone, toPicker } from "./business-clock";

const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
// Far from any usual device clock, and never the device's own.
const far = device === "Pacific/Auckland" ? "Africa/Cairo" : "Pacific/Auckland";
afterEach(() => setBusinessZone(null));

test("a business on the device's own clock gets plain dates", () => {
  setBusinessZone(device);
  assert.equal(businessZone(), null);
  assert.equal(bizDate("2030-01-07T10:00:00Z").constructor, Date);
});

test("times show, and are typed in, on the business's clock", () => {
  setBusinessZone("Pacific/Auckland");
  if (!businessZone()) return;
  const at = bizDate("2030-01-07T21:30:00Z"); // UTC+13 in January
  assert.equal(format(at, "yyyy-MM-dd HH:mm"), "2030-01-08 10:30");
  assert.equal(bizDate("2030-01-08T10:30").toISOString(), "2030-01-07T21:30:00.000Z");
  assert.equal(bizDate("2030-01-08").toISOString(), "2030-01-07T11:00:00.000Z");
  assert.equal(bizDate(2030, 0, 8, 10, 30).getTime(), at.getTime());
});

test("days worked out from a date stay on that clock and are saved in UTC", () => {
  setBusinessZone("Pacific/Auckland");
  if (!businessZone()) return;
  const next = addDays(startOfDay(bizDate("2030-01-07T21:30:00Z")), 1);
  assert.equal(next.toISOString(), "2030-01-08T11:00:00.000Z");
  assert.equal(JSON.stringify({ next }), '{"next":"2030-01-08T11:00:00.000Z"}');
  assert.equal(isSameDay(bizDate("2030-01-07T11:00:00Z"), bizDate("2030-01-08T10:59:00Z")), true);
});

test("an hour skipped by daylight saving does not move other days", () => {
  setBusinessZone("Africa/Cairo"); // clocks go forward on the last Friday of April
  assert.equal(bizDate("2030-04-25T10:00").toISOString(), "2030-04-25T08:00:00.000Z");
  assert.equal(addDays(bizDate("2030-04-25T10:00"), 2).toISOString(), "2030-04-27T07:00:00.000Z");
});

test("the date picker keeps the same calendar day both ways", () => {
  setBusinessZone(far);
  assert.equal(isToday(bizDate()), true);
  const day = bizDate(2030, 0, 8);
  const picked = toPicker(day);
  assert.deepEqual([picked.getFullYear(), picked.getMonth(), picked.getDate()], [2030, 0, 8]);
  assert.equal(fromPicker(picked).getTime(), day.getTime());
  assert.equal(fromPicker(undefined), undefined);
});
