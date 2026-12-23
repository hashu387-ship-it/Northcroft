// The sums behind the attendance screens: what each day of a month was, and what a month adds up to.
// No imports, so they can be tested alone. Days are ISO dates, clock times are Riyadh's (UTC+3, no change in summer).

export interface DayRow {
  work_date: string;
  check_in_at: string;
  check_out_at: string | null;
  /** Null when you may see the times but not the lateness. */
  late_minutes: number | null;
  early_minutes: number | null;
  in_place_name?: string | null;
  out_place_name?: string | null;
}
/** What a day was. "today" is today without a check-in yet, "off" a weekend or before they started. */
export type DayKind = "ontime" | "late" | "leave" | "missing" | "today" | "ahead" | "off";
export interface MonthDay {
  date: string;
  kind: DayKind;
  row?: DayRow;
}

const at = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12);
export const weekday = (iso: string) => new Date(at(iso)).getUTCDay();
const step = (iso: string, n: number) => new Date(at(iso) + n * 86_400_000).toISOString().slice(0, 10);
export const lastOf = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0, 12)).toISOString().slice(0, 10);
/** "2026-12" and -1 give "2026-11". */
export const moveMonth = (month: string, n: number) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1, 12)).toISOString().slice(0, 7);
/** The Sunday of the week a day is in. */
export const weekStart = (iso: string) => step(iso, -weekday(iso));

/** Minutes into the day, by Riyadh's clock. */
export const clockMinutes = (ts: string | number) => {
  const d = new Date(ts);
  return ((d.getUTCHours() + 3) % 24) * 60 + d.getUTCMinutes();
};
/** 511 is "8:31 am". */
export function clockWords(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export function monthDays(month: string, o: { today: string; rows: DayRow[]; leave: Set<string>; workDays: number[]; since: string | null }): MonthDay[] {
  const rows = new Map(o.rows.map((r) => [r.work_date, r]));
  const out: MonthDay[] = [];
  for (let d = `${month}-01`; d <= lastOf(month); d = step(d, 1)) {
    const row = rows.get(d);
    const kind: DayKind = row
      ? (row.late_minutes ?? 0) > 0 ? "late" : "ontime"
      : o.leave.has(d) ? "leave"
      : !o.workDays.includes(weekday(d)) ? "off"
      : d > o.today ? "ahead"
      : d === o.today ? "today"
      : !o.since || d < o.since ? "off"
      : "missing";
    out.push({ date: d, kind, row });
  }
  return out;
}

export function monthSum(days: MonthDay[]) {
  const n = (k: DayKind) => days.filter((d) => d.kind === k).length;
  const rows = days.flatMap((d) => (d.row ? [d.row] : []));
  const finished = rows.filter((r) => r.check_out_at);
  const minutes = finished.reduce((s, r) => s + Math.max(0, Math.round((Date.parse(r.check_out_at!) - Date.parse(r.check_in_at)) / 60_000)), 0);
  const streak = (() => {
    let s = 0;
    for (const d of [...days].reverse()) {
      if (d.kind === "ontime") s++;
      else if (d.kind === "late" || d.kind === "missing") break;
    }
    return s;
  })();
  return {
    in: rows.length,
    /** Working days so far that they should have been in. */
    due: n("ontime") + n("late") + n("missing"),
    ontime: n("ontime"),
    late: n("late"),
    missing: n("missing"),
    leave: n("leave"),
    minutes,
    /** Average arrival in minutes into the day, or null. */
    arrival: rows.length ? rows.reduce((s, r) => s + clockMinutes(r.check_in_at), 0) / rows.length : null,
    lateMinutes: rows.reduce((s, r) => s + (r.late_minutes ?? 0), 0),
    /** Days in a row on time, up to now. */
    streak,
  };
}

/** Where a day sits on the bar: from 7:00 to 19:00, wider when someone came earlier or left later. Percent. */
export function span(from: number, to: number, open = 7 * 60, close = 19 * 60) {
  const a = Math.max(0, Math.min(100, ((from - open) / (close - open)) * 100));
  const b = Math.max(a, Math.min(100, ((to - open) / (close - open)) * 100));
  return { left: a, width: Math.max(1.5, b - a) };
}
