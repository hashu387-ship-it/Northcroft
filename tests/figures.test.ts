import assert from "node:assert/strict";
import { test } from "node:test";
import { amountText, figureOf, readAmount, shortAmount, shortSubject, sumOf } from "../src/next/figures.ts";

test("an item that isn't in the log keeps its own side", () => {
  assert.deepEqual(figureOf({ submitted: 10, estimated: null }, null), { submitted: 10, estimated: null });
  assert.deepEqual(figureOf({ submitted: null, estimated: -255289 }, null), { submitted: null, estimated: -255289 });
});
test("an item in the log goes by its status there", () => {
  const est = { submitted: null, estimated: 695000 };
  assert.deepEqual(figureOf(est, { bucket: "in_progress", amount: null }), est);
  // Sent, with what went in: it moves over by itself.
  assert.deepEqual(figureOf(est, { bucket: "closed", amount: 701200.5 }), { submitted: 701200.5, estimated: null });
  // Sent, but nobody typed the amount: an estimate is never shown as submitted.
  assert.deepEqual(figureOf(est, { bucket: "closed", amount: null }), est);
  assert.deepEqual(figureOf(null, { bucket: "in_progress", amount: null }), { submitted: null, estimated: null });
});
test("the file's own decimals while the log agrees, the log's figure once it changes", () => {
  const line = { submitted: null, estimated: -15922.73854767557 };
  assert.equal(figureOf(line, { bucket: "completed", amount: -15922.74 }).estimated, -15922.73854767557);
  assert.equal(figureOf(line, { bucket: "completed", amount: -16000 }).estimated, -16000);
});
test("sums keep submitted and estimated apart", () => {
  assert.deepEqual(sumOf([{ submitted: 5, estimated: null }, { submitted: null, estimated: -2 }, { submitted: null, estimated: null }]), { submitted: 5, estimated: -2, total: 3 });
});
test("amounts in words", () => {
  assert.equal(amountText(65992816.655743), "65,992,816.66");
  assert.equal(amountText(-255289), "(255,289.00)");
  assert.equal(amountText(-0.001), "0.00");
  assert.equal(shortAmount(65992816.66), "65.99M");
  assert.equal(shortAmount(999600), "1.00M");
  assert.equal(shortAmount(452470), "452.5K");
  assert.equal(shortAmount(-255289), "(255.3K)");
  assert.equal(shortAmount(0), "0");
});
test("subjects without the contract in front", () => {
  assert.equal(shortSubject("P188-SCA-044 – Fit-Out WP 1 [Bawabah] – Additional Female Toilet at Basement 1 (Bawabah Offices)"), "Additional Female Toilet at Basement 1 (Bawabah Offices)");
  assert.equal(shortSubject("P188-SCA-044 – Fit Out WP1 [KSU] – Library Changes (Rev.E)"), "Library Changes (Rev.E)");
  assert.equal(shortSubject("ECJ-KSKD-400-SEL-LTR-002686 - Sundial on Landmark Tower (Revision O) – EI-308"), "Sundial on Landmark Tower (Revision O)");
  assert.equal(shortSubject("[Capella] – IFC Coordinated Package (Excluding FF&E)"), "IFC Coordinated Package (Excluding FF&E)");
  assert.equal(shortSubject("P188-SCA-054 and P188-SCA-044 – Issue 100% Detailed Design"), "Issue 100% Detailed Design");
  assert.equal(shortSubject("Fit-Out WP 1 [HoAS] – IFC Collection Care"), "IFC Collection Care");
  assert.equal(shortSubject("KONE Lifts (Service to Passenger)"), "KONE Lifts (Service to Passenger)");
});
test("typed amounts", () => {
  assert.equal(readAmount("1,250.50"), 1250.5);
  assert.equal(readAmount("(300)"), -300);
  assert.equal(readAmount("-300"), -300);
  assert.equal(readAmount("SAR 12 000"), 12000);
  assert.equal(readAmount("  "), null);
  assert.equal(readAmount("twelve"), undefined);
  assert.equal(readAmount("1.2.3"), undefined);
});
