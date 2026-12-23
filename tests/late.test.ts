import assert from "node:assert/strict";
import { test } from "node:test";
import { alsoLate, lateLevel, lateWords, minutesLate } from "../src/next/late.ts";

const at = (hm: string) => `2026-12-24T${hm}+03:00`;
test("up to 5 minutes is fine, then every minute since 8:30 counts, by Riyadh time", () => {
  assert.equal(minutesLate(at("08:29:59"), "08:30:00"), 0);
  assert.equal(minutesLate(at("08:35:59"), "08:30:00"), 0);
  assert.equal(minutesLate(at("08:36:00"), "08:30:00"), 6);
  assert.equal(minutesLate(at("09:39:38"), "08:30:00"), 69);
  assert.equal(minutesLate("2026-12-24T05:45:10Z", "08:30:00"), 15);
});
test("the levels", () => {
  assert.deepEqual([0, 1, 5, 6, 9, 10, 14, 15, 69].map(lateLevel), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
});
test("words", () => {
  assert.equal(lateWords(1), "1 minute");
  assert.equal(lateWords(17), "17 minutes");
  assert.equal(lateWords(60), "1 hour");
  assert.equal(lateWords(69), "1 hour 9 minutes");
});
test("the other late days, three by name", () => {
  const d = (work_date: string, late_minutes: number) => ({ work_date, late_minutes });
  assert.equal(alsoLate([]), "");
  assert.equal(alsoLate([d("2026-12-22", 13)]), "Also late on Tue 22 Dec (13 min).");
  assert.equal(alsoLate([d("2026-12-22", 13), d("2026-12-20", 7)]), "Also late on Tue 22 Dec (13 min) and Sun 20 Dec (7 min).");
  assert.equal(alsoLate([d("2026-12-22", 13), d("2026-12-20", 7), d("2026-12-09", 69), d("2026-12-08", 8)]), "Also late on Tue 22 Dec (13 min), Sun 20 Dec (7 min), Wed 9 Dec (1h 9m) and 1 more day.");
});
