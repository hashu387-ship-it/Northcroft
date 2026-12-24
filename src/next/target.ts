// The sums behind targets. A target is a whole EI: its team, its date and a percentage moved by hand.
// The dates come from Hassan's EI list, where each team's EIs follow one another, so an EI's window
// starts when the same people's one before it is due (or was finished). No imports, so they can be
// tested alone.

export interface Planned {
  id: string;
  who: string[];
  /** The day it was given out. */
  since: string;
  due: string | null;
  progress: number;
  /** Someone has said how far it is at least once. */
  moved: boolean;
  status: string;
  hold: string | null;
  /** The day it was handed in or finished. */
  ended: string | null;
}
export type PaceState = "late" | "behind" | "quiet" | "fresh" | "ontrack" | "ahead" | "review" | "hold" | "undated" | "done";
export interface Pace {
  state: PaceState;
  /** Where it should be by the end of yesterday, and by the end of this week. */
  expected: number;
  week: number;
  words: string;
}

const DAY = 86_400_000;
const at = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12);
const daysTo = (iso: string, from: string) => Math.round((at(iso) - at(from)) / DAY);
const step = (iso: string, n: number) => new Date(at(iso) + n * DAY).toISOString().slice(0, 10);
const dow = (iso: string) => new Date(at(iso)).getUTCDay();
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Sun 10 Jan" */
export const dayWords = (iso: string) => `${DOW[dow(iso)]} ${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}`;
/** "10 Jan" */
export const shortDay = (iso: string) => `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}`;

/** Work days from one day to another, both counted. */
export function workDaysIn(from: string, to: string, days: number[]): number {
  let n = 0;
  for (let d = from; d <= to; d = step(d, 1)) if (days.includes(dow(d))) n++;
  return n;
}
const nextWorkDay = (iso: string, days: number[]) => {
  let d = iso;
  for (let i = 0; i < 7 && !days.includes(dow(d)); i++) d = step(d, 1);
  return d;
};

/** The day each one starts. */
export function windowsOf(list: Planned[], days: number[]): Map<string, string> {
  const out = new Map<string, string>();
  const teams = new Map<string, Planned[]>();
  for (const t of list) {
    const key = [...t.who].sort().join();
    teams.set(key, [...(teams.get(key) ?? []), t]);
  }
  const end = (t: Planned) => t.ended ?? t.due!;
  for (const team of teams.values()) {
    const dated = team.filter((t) => t.due).sort((a, b) => a.due!.localeCompare(b.due!));
    for (const t of team) {
      // The end of everything this team had to finish before it.
      const before = t.due ? dated.filter((x) => x.due! < t.due!).map(end) : [];
      const last = before.reduce((a, b) => (a > b ? a : b), "");
      const from = last ? nextWorkDay(step(last, 1), days) : t.since;
      const start = from > t.since ? from : t.since;
      out.set(t.id, t.due && start > t.due ? t.due : start);
    }
  }
  return out;
}

const lateWords = (n: number) => (n === 1 ? "1 day late" : `${n} days late`);

/** How far it is against how far it should be. The words are plain, and only for the people on it and who leads them. */
export function paceOf(t: Planned, from: string, today: string, days: number[]): Pace {
  const none = { expected: 0, week: 0 };
  if (t.status === "done") return { state: "done", ...none, words: "Approved" };
  if (t.status === "in_review") return { state: "review", ...none, words: "Being checked" };
  if (t.hold === "on") return { state: "hold", ...none, words: "On hold" };
  if (!t.due) return { state: "undated", ...none, words: "No date yet" };
  if (t.due < today) return { state: "late", expected: 100, week: 100, words: lateWords(-daysTo(t.due, today)) };
  if (today < from) return { state: "ahead", ...none, words: t.progress > 0 ? "Started early" : `Starts ${dayWords(from)}` };
  const all = Math.max(1, workDaysIn(from, t.due, days));
  const share = (to: string) => Math.min(100, Math.round((100 * workDaysIn(from, to < t.due! ? to : t.due!, days)) / all));
  const gone = workDaysIn(from, step(today, -1), days);
  const expected = share(step(today, -1));
  // Weeks end on Saturday, so on a weekend it's the week just worked.
  const week = share(step(today, 6 - dow(today)));
  if (!t.moved && t.progress === 0) {
    // Two full days first: nobody is chased on the second morning.
    return gone >= 2 && expected > 10 ? { state: "quiet", expected, week, words: "No progress given yet" } : { state: "fresh", expected, week, words: `Planned from ${dayWords(from)}` };
  }
  if (gone >= 2 && t.progress < expected - 10) return { state: "behind", expected, week, words: `Behind, should be near ${expected}%` };
  const n = daysTo(t.due, today);
  return { state: "ontrack", expected, week, words: n === 0 ? "Due today" : "On track" };
}

/** A programme's scale: where a day falls across it, in percent, and its months. */
export function axisOf(from: string, to: string) {
  const all = Math.max(7, daysTo(to, from) + 1);
  const pct = (n: number) => Math.max(0, Math.min(100, (n / all) * 100));
  const x = (iso: string) => pct(daysTo(iso, from));
  const months: { name: string; at: number; tick: boolean }[] = [];
  for (let m = `${from.slice(0, 7)}-01`; m <= to; m = step(m, 32).slice(0, 7) + "-01") {
    const here = Math.max(0, daysTo(m, from));
    const next = daysTo(step(m, 32).slice(0, 7) + "-01", from);
    if (((Math.min(next, all) - here) / all) * 100 < 12) continue;
    months.push({ name: MON[+m.slice(5, 7) - 1], at: pct(here), tick: m > from });
  }
  return { from, to, x, /** The end of a day. */ end: (iso: string) => pct(daysTo(iso, from) + 1), months };
}
export type Axis = ReturnType<typeof axisOf>;
