// Small sentences and sums the new screens share. No imports beyond dates, so they can be tested alone.

const DAY = 86_400_000;
const at = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Days from `today` to `iso`: negative when it has passed. */
export const daysTo = (iso: string, today: string) => Math.round((at(iso) - at(today)) / DAY);

/** "due today", "due Tue 29 Dec", "3 days late". Empty without a date. */
export function dueWords(iso: string | null | undefined, today: string): string {
  if (!iso) return "";
  const n = daysTo(iso, today);
  if (n < 0) return n === -1 ? "1 day late" : `${-n} days late`;
  if (n === 0) return "due today";
  if (n === 1) return "due tomorrow";
  const d = new Date(at(iso));
  return `due ${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
}

/** "just now", "20 min ago", "3 hours ago", "yesterday", "4 days ago". */
export function sinceWords(ts: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(ts)) / 60_000));
  if (min < 2) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Dated = { status: string; hold?: string | null; due_date: string | null };
/** Past its date and still with the person on it: not one waiting for a check, not one on hold. */
export const isLate = (t: Dated, today: string) => !!t.due_date && t.due_date < today && t.status !== "in_review" && t.status !== "done" && t.hold !== "on";

/** The work days of the week `today` is in (or the next one, on a weekend), with how much falls due on each. */
export function weekOf(today: string, workDays: number[], tasks: Dated[]) {
  const iso = (n: number) => new Date(at(today) + n * DAY).toISOString().slice(0, 10);
  const dow = (d: string) => new Date(at(d)).getUTCDay();
  // Weeks start on Sunday here; after the last work day it's next week that matters.
  let start = -dow(today);
  if (!Array.from({ length: 7 - dow(today) }, (_, i) => dow(iso(i))).some((d) => workDays.includes(d))) start += 7;
  return Array.from({ length: 7 }, (_, i) => iso(start + i))
    .filter((d) => workDays.includes(dow(d)))
    .map((d) => ({ date: d, name: DOW[dow(d)], count: tasks.filter((t) => t.due_date === d).length, due: d > today, today: d === today }));
}
