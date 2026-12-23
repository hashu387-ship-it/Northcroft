// How late is late, and the words for it. Hassan's rule, 23 December 2026: work starts at 8:30 and up to
// 5 minutes after is fine. Over 5 is red, 10 is double red, 15 is a disaster. The database has the same
// rule (0071), for every way of checking in.
// No imports, so it can be tested alone.

/** Minutes after the start that are fine. */
export const FINE = 5;
/** 0 fine, 1 red, 2 double red, 3 disaster. */
export type LateLevel = 0 | 1 | 2 | 3;
export const lateLevel = (minutes: number): LateLevel => (minutes <= FINE ? 0 : minutes >= 15 ? 3 : minutes >= 10 ? 2 : 1);
export const LATE_TAG = ["", "Red alert", "Double red alert", "Disaster alert"] as const;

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

/** What to say about how often it has happened. `days` is the late days in the last 30, today included. */
export function lateAsk(days: number): string {
  if (days <= 1) return "This is your first late day in 30 days. Please keep it the only one.";
  const nth = days % 10 === 1 && days % 100 !== 11 ? "st" : days % 10 === 2 && days % 100 !== 12 ? "nd" : days % 10 === 3 && days % 100 !== 13 ? "rd" : "th";
  return `This is your ${days}${nth} late day in 30 days. Please don't repeat this.`;
}
