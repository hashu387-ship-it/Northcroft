import assert from "node:assert/strict";
import { test } from "node:test";
import { lateAsk, lateLevel, lateWords, minutesLate } from "../src/next/late.ts";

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
  assert.match(lateAsk(1), /first late day/);
  assert.match(lateAsk(2), /2nd late day/);
  assert.match(lateAsk(3), /3rd/);
  assert.match(lateAsk(11), /11th/);
  assert.match(lateAsk(21), /21st/);
  assert.match(lateAsk(8), /don't repeat/);
});
