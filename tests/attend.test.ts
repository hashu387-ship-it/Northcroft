import assert from "node:assert/strict";
import { test } from "node:test";
import { clockMinutes, clockWords, lastOf, monthDays, monthSum, moveMonth, span, weekStart, type DayRow } from "../src/next/attend.ts";

const row = (d: string, i: string, o: string | null, late = 0): DayRow => ({ work_date: d, check_in_at: `${d}T${i}:00+03:00`, check_out_at: o && `${d}T${o}:00+03:00`, late_minutes: late, early_minutes: 0 });
const base = { today: "2026-12-23", leave: new Set(["2026-12-17"]), workDays: [0, 1, 2, 3, 4], since: "2026-12-14" };
test("dates and clock", () => {
  assert.equal(lastOf("2026-02"), "2026-02-28");
  assert.equal(moveMonth("2027-01", -1), "2026-12");
  assert.equal(moveMonth("2026-12", 1), "2027-01");
  assert.equal(weekStart("2026-12-23"), "2026-12-20");
  assert.equal(weekStart("2026-12-20"), "2026-12-20");
  assert.equal(clockMinutes("2026-12-23T05:31:20Z"), 511);
  assert.equal(clockWords(511), "8:31 am");
  assert.equal(clockWords(750), "12:30 pm");
});
test("each day of a month", () => {
  const days = monthDays("2026-12", { ...base, rows: [row("2026-12-14", "08:20", "17:30"), row("2026-12-15", "08:47", "17:35", 17), row("2026-12-18", "10:00", "12:00"), row("2026-12-20", "08:10", null), row("2026-12-21", "08:25", "17:31"), row("2026-12-22", "08:29", "17:40")] });
  const k = (d: number) => days[d - 1].kind;
  assert.equal(days.length, 31);
  assert.equal(k(13), "off", "before they started");
  assert.equal(k(14), "ontime");
  assert.equal(k(15), "late");
  assert.equal(k(16), "missing");
  assert.equal(k(17), "leave");
  assert.equal(k(18), "ontime", "a Friday worked");
  assert.equal(k(19), "off");
  assert.equal(k(23), "today");
  assert.equal(k(24), "ahead");
  const s = monthSum(days);
  assert.deepEqual([s.in, s.late, s.missing, s.leave, s.streak], [6, 1, 1, 1, 4]);
  assert.equal(s.minutes, 550 + 528 + 120 + 546 + 551);
  assert.equal(s.lateMinutes, 17);
});
test("nothing yet", () => {
  const s = monthSum(monthDays("2026-12", { ...base, rows: [], since: null }));
  assert.deepEqual([s.in, s.missing, s.arrival, s.streak], [0, 0, null, 0]);
});
test("where a day sits on the bar", () => {
  assert.deepEqual(span(7 * 60, 19 * 60), { left: 0, width: 100 });
  assert.equal(span(13 * 60, 19 * 60).left, 50);
  assert.equal(span(5 * 60, 6 * 60).left, 0);
});
