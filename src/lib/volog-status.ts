// What a VO's status means, from its words. No imports, so it can be tested on its own.

export type VoBucket = "completed" | "in_progress" | "closed" | "open" | "rejected" | "duplicated" | "reference";

/** Which of the seven groups a status in the tracker's words belongs to. */
export function bucketOfStatus(logStatus: string | null | undefined): VoBucket | null {
  const s = (logStatus ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith("reference")) return "reference";
  if (s.includes("reject")) return "rejected";
  if (s.includes("duplicat") || s.includes("supersed")) return "duplicated";
  // The EI list's own words: ready to go in, being prepared, or already sent.
  if (s.startsWith("completed") || s.includes("ready for submission")) return "completed";
  if (s.includes("in progress") || s.includes("under preparation")) return "in_progress";
  if (s.startsWith("closed") || s.startsWith("submitted") || s.startsWith("sent")) return "closed";
  return "open";
}
