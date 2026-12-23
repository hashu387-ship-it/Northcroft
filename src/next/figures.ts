// The sums and words of the amounts screen. No imports beyond types, so they can be tested alone.
import type { VoBucket } from "../lib/volog-status";

/** A line of the status summary: what was submitted, or what it's expected to come to. */
export interface Figure {
  submitted: number | null;
  estimated: number | null;
}
/** What the VO log says about the same item. */
export interface InLog {
  bucket: VoBucket;
  amount: number | null;
}

// The log keeps two decimals and the Excel file more. While both say the same, the file's is used, so
// the totals here are the file's to the last halala.
const pick = (log: number | null, line: number | null) => (log == null || (line != null && Math.abs(log - line) < 0.01) ? line ?? log : log);

/** The figure to show, and on which side. An item in the log goes by its status there. */
export function figureOf(line: Figure | null, log: InLog | null): Figure {
  if (!log) return { submitted: line?.submitted ?? null, estimated: line?.estimated ?? null };
  if (log.bucket === "closed") {
    const sent = pick(log.amount, line?.submitted ?? null);
    // Sent without its amount yet: the estimate stays an estimate.
    return sent != null ? { submitted: sent, estimated: null } : { submitted: null, estimated: line?.estimated ?? null };
  }
  return { submitted: null, estimated: pick(log.amount, line?.estimated ?? line?.submitted ?? null) };
}

export function sumOf(rows: Figure[]) {
  let submitted = 0;
  let estimated = 0;
  for (const r of rows) {
    submitted += r.submitted ?? 0;
    estimated += r.estimated ?? 0;
  }
  return { submitted, estimated, total: submitted + estimated };
}

const two = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 1,234.50, with an omission in brackets as in the tracker. */
export const amountText = (n: number) => (n <= -0.005 ? `(${two.format(-n)})` : two.format(Math.abs(n)));

/** 65.99M, 452.5K, 750: for a headline, never for a line. */
export function shortAmount(n: number): string {
  const a = Math.abs(n);
  const s = a >= 999_500 ? `${(a / 1e6).toFixed(2)}M` : a >= 1000 ? `${(a / 1e3).toFixed(1)}K` : a.toFixed(0);
  return n < 0 && !/^0/.test(s) ? `(${s})` : s;
}

/** The subject without the contract, the package and the letter number in front of it. */
export function shortSubject(title: string): string {
  const t = title
    .replace(/^P188-SCA-\d+(\s+and\s+P188-SCA-\d+)?\s*[–-]\s*/i, "")
    .replace(/^ECJ-[A-Z0-9-]+?-LTR-\d+\s*[–-]\s*/i, "")
    .replace(/^Fit[- ]?Out\s+W?P?[^[\]]{0,6}\[[^\]]+\]\s*[–-]\s*/i, "")
    .replace(/^\[[^\]]+\]\s*[–-]\s*/, "")
    .replace(/\s+[–-]\s+EIV?-\d+$/i, "")
    .trim();
  return t || title;
}

/** What someone typed as an amount: "1,250.50", "(300)" or "-300". Null when it's empty, undefined when it isn't a number. */
export function readAmount(text: string): number | null | undefined {
  const t = text.replace(/[\s,]/g, "").replace(/^SAR/i, "");
  if (!t) return null;
  const m = /^\((\d+(?:\.\d+)?)\)$/.exec(t);
  const n = Number(m ? `-${m[1]}` : t);
  return Number.isFinite(n) && Math.abs(n) < 1e12 ? n : undefined;
}
