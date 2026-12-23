import assert from "node:assert/strict";
import { test } from "node:test";
import { dueWords, isLate, sinceWords, weekOf } from "../src/next/words.ts";

const T = "2026-12-23"; // a Wednesday
test("due dates in words", () => {
  assert.equal(dueWords(null, T), "");
  assert.equal(dueWords("2026-12-23", T), "due today");
  assert.equal(dueWords("2026-12-24", T), "due tomorrow");
  assert.equal(dueWords("2026-12-22", T), "1 day late");
  assert.equal(dueWords("2026-12-10", T), "13 days late");
  assert.equal(dueWords("2027-01-03", T), "due Sun 3 Jan");
});
test("how long ago, in words", () => {
  const now = Date.parse("2026-12-23T10:00:00Z");
  assert.equal(sinceWords("2026-12-23T09:59:30Z", now), "just now");
  assert.equal(sinceWords("2026-12-23T09:20:00Z", now), "40 min ago");
  assert.equal(sinceWords("2026-12-23T09:00:00Z", now), "an hour ago");
  assert.equal(sinceWords("2026-12-22T14:00:00Z", now), "20 hours ago");
  assert.equal(sinceWords("2026-12-18T10:00:00Z", now), "5 days ago");
  assert.equal(sinceWords("2026-12-23T10:05:00Z", now), "just now"); // a phone clock a little ahead
});
test("late means past its date and still with the person", () => {
  const t = { status: "in_progress", hold: null, due_date: "2026-12-10" };
  assert.equal(isLate(t, T), true);
  assert.equal(isLate({ ...t, status: "in_review" }, T), false);
  assert.equal(isLate({ ...t, status: "done" }, T), false);
  assert.equal(isLate({ ...t, hold: "on" }, T), false);
  assert.equal(isLate({ ...t, due_date: null }, T), false);
  assert.equal(isLate({ ...t, due_date: T }, T), false);
});
test("the week runs Sunday to Thursday, and a weekend looks ahead", () => {
  const days = [0, 1, 2, 3, 4];
  const w = weekOf(T, days, [{ status: "todo", due_date: "2026-12-24" }, { status: "todo", due_date: "2026-12-24" }, { status: "todo", due_date: "2026-12-20" }]);
  assert.deepEqual(w.map((d) => `${d.name} ${d.count}${d.today ? " today" : ""}${d.due ? " due" : ""}`), ["Sun 1", "Mon 0", "Tue 0", "Wed 0 today", "Thu 2 due"]);
  assert.equal(weekOf("2026-12-25", days, [])[0].date, "2026-12-27"); // Friday
  assert.equal(weekOf("2026-12-26", days, [])[0].date, "2026-12-27"); // Saturday
  assert.equal(weekOf("2026-12-27", days, [])[0].date, "2026-12-27"); // Sunday
});
