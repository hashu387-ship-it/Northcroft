// How late is late, and the words for it. Hassan's rule, 23 December 2026: work starts at 8:30 and every
// minute counts. Up to 5 minutes is late, over 5 is red, 10 is double red, 15 is a disaster.
// No imports, so it can be tested alone.

/** 0 on time, 1 late, 2 red, 3 double red, 4 disaster. */
export type LateLevel = 0 | 1 | 2 | 3 | 4;
export const lateLevel = (minutes: number): LateLevel => (minutes < 1 ? 0 : minutes >= 15 ? 4 : minutes >= 10 ? 3 : minutes > 5 ? 2 : 1);
export const LATE_TAG = ["", "Late", "Red alert", "Double red alert", "Disaster alert"] as const;

/** Whole minutes after the start of work, by Riyadh time. 8:30:59 is still on time. */
export function minutesLate(at: string | number, workStart: string): number {
  const d = new Date(at);
  const now = ((d.getUTCHours() + 3) % 24) * 60 + d.getUTCMinutes();
  return Math.max(0, now - (Number(workStart.slice(0, 2)) * 60 + Number(workStart.slice(3, 5))));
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
