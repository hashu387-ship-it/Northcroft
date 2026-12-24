import assert from "node:assert/strict";
import { test } from "node:test";
import { axisOf, paceOf, windowsOf, workDaysIn, type Planned } from "../src/next/target.ts";

const DAYS = [0, 1, 2, 3, 4];
const T = "2026-12-24"; // a Thursday
const p = (id: string, due: string | null, o: Partial<Planned> = {}): Planned => ({ id, who: ["a", "b"], since: "2026-12-23", due, progress: 0, moved: false, status: "todo", hold: null, ended: null, ...o });

test("work days, both ends counted", () => {
  assert.equal(workDaysIn("2026-12-23", "2026-12-24", DAYS), 2);
  assert.equal(workDaysIn("2026-12-25", "2026-12-26", DAYS), 0); // Friday and Saturday
  assert.equal(workDaysIn("2026-12-23", "2027-01-10", DAYS), 13);
  assert.equal(workDaysIn("2026-12-24", "2026-12-23", DAYS), 0);
});
test("a team's EIs follow one another; the same date runs side by side", () => {
  const w = windowsOf([p("1", "2027-01-10"), p("2", "2027-01-24"), p("3", "2027-01-24"), p("4", "2027-02-14"), p("x", "2027-01-15", { who: ["c"] })], DAYS);
  assert.deepEqual(["1", "2", "3", "4", "x"].map((k) => w.get(k)), ["2026-12-23", "2027-01-11", "2027-01-11", "2027-01-25", "2026-12-23"]);
  // The order of the names doesn't make another team, and a start never falls on a weekend.
  const v = windowsOf([p("1", "2027-01-07"), p("2", "2027-01-24", { who: ["b", "a"] })], DAYS);
  assert.equal(v.get("2"), "2027-01-10");
});
test("one finished early lets the next start early, one finished late holds it back", () => {
  const early = windowsOf([p("1", "2027-01-10", { status: "done", ended: "2027-01-05" }), p("2", "2027-01-24")], DAYS);
  assert.equal(early.get("2"), "2027-01-06");
  const late = windowsOf([p("1", "2027-01-10", { status: "done", ended: "2027-01-13" }), p("2", "2027-01-24")], DAYS);
  assert.equal(late.get("2"), "2027-01-14");
  // One made after the last was due starts when it was made.
  assert.equal(windowsOf([p("1", "2027-01-10"), p("2", "2027-03-24", { since: "2027-02-01" })], DAYS).get("2"), "2027-02-01");
});
test("where it should be, and the words", () => {
  const f = "2026-12-23";
  const at = (o: Partial<Planned>, today: string, from = f) => paceOf(p("1", "2027-01-10", o), from, today, DAYS);
  assert.deepEqual([at({}, T).state, at({}, T).expected, at({}, T).week], ["fresh", 8, 15]);
  assert.equal(at({}, T).words, "Planned from Wed 23 Dec");
  assert.equal(paceOf(p("1", "2026-12-31"), f, T, DAYS).state, "fresh"); // a short one, on its second morning
  assert.equal(paceOf(p("1", "2026-12-31"), f, "2026-12-27", DAYS).state, "quiet");
  assert.equal(at({}, "2026-12-30").state, "quiet"); // 5 of 13 days gone and nobody has said anything
  assert.equal(at({}, "2026-12-30").words, "No progress given yet");
  const b = at({ progress: 20, moved: true }, "2026-12-30"); // should be 38
  assert.deepEqual([b.state, b.words], ["behind", "Behind, should be near 38%"]);
  assert.equal(at({ progress: 30, moved: true }, "2026-12-30").state, "ontrack");
  assert.equal(at({}, "2027-01-11").words, "1 day late");
  assert.equal(at({ status: "in_review" }, "2027-01-11").state, "review");
  assert.equal(at({ hold: "on" }, "2027-01-11").state, "hold");
  assert.equal(paceOf(p("1", null), f, T, DAYS).state, "undated");
  assert.equal(paceOf(p("2", "2027-01-24"), "2027-01-11", T, DAYS).words, "Starts Mon 11 Jan");
  assert.equal(paceOf(p("2", "2027-01-24", { progress: 10, moved: true }), "2027-01-11", T, DAYS).words, "Started early");
  assert.equal(at({ progress: 90, moved: true }, "2027-01-10").words, "Due today");
  assert.equal(at({ progress: 20, moved: true }, "2027-01-10").state, "behind");
});
test("the programme's scale", () => {
  const a = axisOf("2026-12-20", "2027-01-31");
  assert.equal(a.x("2026-12-20"), 0);
  assert.equal(a.x("2026-12-01"), 0);
  assert.equal(Math.round(a.end("2027-01-31")), 100);
  assert.deepEqual(a.months.map((m) => m.name), ["Dec", "Jan"]);
  assert.ok(a.x("2027-01-01") > 27 && a.x("2027-01-01") < 28);
  // A month with no room for its name is left without one.
  assert.deepEqual(axisOf("2026-12-29", "2027-03-31").months.map((m) => m.name), ["Jan", "Feb", "Mar"]);
});
