import assert from "node:assert/strict";
import { test } from "node:test";
import { lateAsk, lateLevel, lateWords, minutesLate } from "../src/next/late.ts";

const at = (hm: string) => `2026-12-24T${hm}+03:00`;
test("minutes count from 8:31, by Riyadh time", () => {
  assert.equal(minutesLate(at("08:29:59"), "08:30:00"), 0);
  assert.equal(minutesLate(at("08:30:59"), "08:30:00"), 0);
  assert.equal(minutesLate(at("08:31:00"), "08:30:00"), 1);
  assert.equal(minutesLate(at("09:39:38"), "08:30:00"), 69);
  assert.equal(minutesLate("2026-12-24T05:45:10Z", "08:30:00"), 15);
});
test("the four levels", () => {
  assert.deepEqual([0, 1, 2, 5, 6, 9, 10, 14, 15, 69].map(lateLevel), [0, 1, 1, 1, 2, 2, 3, 3, 4, 4]);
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
