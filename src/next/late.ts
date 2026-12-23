// How late is late, and the words for it. Hassan's rule, 23 December 2026: work starts at 8:30 and up to
// 5 minutes after is fine. Over 5 is red, from 10 redder, from 15 solid red. The database has the same
// rule (0071), for every way of checking in.
// No imports, so it can be tested alone.

/** Minutes after the start that are fine. */
export const FINE = 5;
/** 0 fine, then a stronger red at 6, 10 and 15 minutes. */
export type LateLevel = 0 | 1 | 2 | 3;
export const lateLevel = (minutes: number): LateLevel => (minutes <= FINE ? 0 : minutes >= 15 ? 3 : minutes >= 10 ? 2 : 1);

/** Whole minutes after the start of work, by Riyadh time; 0 while it's fine. 8:35:59 is still fine. */
export function minutesLate(at: string | number, workStart: string): number {
  const d = new Date(at);
  const now = ((d.getUTCHours() + 3) % 24) * 60 + d.getUTCMinutes();
  const n = now - (Number(workStart.slice(0, 2)) * 60 + Number(workStart.slice(3, 5)));
  return n > FINE ? n : 0;
}

/** "1 minute", "17 minutes", "1 hour 9 minutes". */
export function lateWords(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "");
  return [part(h, "hour"), part(m, "minute")].filter(Boolean).join(" ") || "0 minutes";
}

export interface LateDay {
  work_date: string;
  late_minutes: number;
}
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`);
/** "Also late on Tue 22 Dec (13 min), Sun 20 Dec (7 min) and 5 more days." Newest first; "" for none. */
export function alsoLate(days: LateDay[]): string {
  if (!days.length) return "";
  const named = days.slice(0, 3).map((d) => {
    const t = new Date(`${d.work_date}T12:00:00Z`);
    return `${DOW[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]} (${short(d.late_minutes)})`;
  });
  const more = days.length - named.length;
  const last = more ? `${more} more day${more === 1 ? "" : "s"}` : named.length > 1 ? named.pop()! : "";
  return `Also late on ${named.join(", ")}${last ? ` and ${last}` : ""}.`;
}
