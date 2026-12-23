// Recording a check-in or check-out: the location, the office rule, the address, the save, and keeping
// it on the phone when there's no signal. One piece of code for the Check in page and the new app, so
// the two can never record differently. It shows nothing itself: it says what happened and each screen
// chooses the words around it.
import { getPosition, nearestOffice, reverseGeocode, roughDistance } from "./geo";
import { queueAttendance } from "./outbox";
import { errorMessage, isNetworkError, supabase } from "./supabase";
import type { Attendance, Place } from "./types";

export type RecordPhase = "locating" | "saving";

export interface RecordRequest {
  entry: "in" | "out";
  userId: string;
  /** The Riyadh day it belongs to (YYYY-MM-DD). */
  workDate: string;
  note: string;
  /** False: record it without a location (only when checking in away from the office is allowed). */
  withLocation: boolean;
  /** Check in and out only at the office (Settings > Places). */
  officeOnly: boolean;
  places: Place[];
  onPhase?: (phase: RecordPhase) => void;
}

export type RecordResult =
  /** Saved. */
  | { kind: "saved"; row: Attendance }
  /** No signal: kept on this phone with the time it was tapped, and sent later. */
  | { kind: "queued"; at: string }
  /** The phone gave no location. */
  | { kind: "no-location"; message: string }
  /** Not at the office, or the office rule refused it. */
  | { kind: "refused"; message: string }
  | { kind: "error"; message: string };

/** What the screens need to record an entry. The practice view passes its own, which saves nothing. */
export type Recorder = (r: RecordRequest) => Promise<RecordResult>;

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => window.setTimeout(() => r(fallback), ms))]);
}

export const recordAttendance: Recorder = async ({ entry, userId, workDate, note, withLocation, officeOnly, places, onPhase }) => {
  const verb = entry === "in" ? "check in" : "check out";
  // With no signal, this is the time that's recorded.
  const tappedAt = new Date().toISOString();
  const offline = navigator.onLine === false;
  let fix: { lat: number; lng: number; accuracy: number } | null = null;
  let address: string | null = null;
  if (officeOnly || withLocation) {
    onPhase?.("locating");
    try {
      fix = await getPosition();
    } catch (e) {
      return { kind: "no-location", message: errorMessage(e) };
    }
    // Not at the office: say so straight away (with no signal too), rather than saving it to be refused later.
    const near = officeOnly ? nearestOffice(fix, places) : null;
    if (near && near.distance > near.place.radius_m) {
      return {
        kind: "refused",
        message:
          `You're ${roughDistance(near.distance)} from ${near.place.name}. You can only ${verb} at the office.` +
          (fix.accuracy > near.place.radius_m ? ` Your location was only accurate to about ${Math.round(fix.accuracy)} m, so step near a window and try again.` : ""),
      };
    }
    onPhase?.("saving");
    if (!offline) address = await withTimeout(reverseGeocode(fix.lat, fix.lng), 4500, null);
  } else {
    onPhase?.("saving");
  }
  try {
    if (offline) throw new TypeError("Failed to fetch");
    const { data, error } = await supabase.rpc(entry === "in" ? "check_in" : "check_out", {
      p_lat: fix?.lat ?? null,
      p_lng: fix?.lng ?? null,
      p_accuracy: fix?.accuracy ?? null,
      p_address: address,
      p_note: note.trim() || null,
    });
    if (error) throw error;
    return { kind: "saved", row: data as Attendance };
  } catch (e) {
    if (isNetworkError(e)) {
      // No signal: keep the time and place on the phone; it's sent, marked "sent later", once back online.
      try {
        await queueAttendance({
          userId,
          entry,
          at: tappedAt,
          workDate,
          lat: fix?.lat ?? null,
          lng: fix?.lng ?? null,
          accuracy: fix?.accuracy ?? null,
          address,
          note: note.trim() || null,
        });
        return { kind: "queued", at: tappedAt };
      } catch {
        return { kind: "error", message: "There's no signal and this phone couldn't save it. Try again when you're back online." };
      }
    }
    const message = errorMessage(e);
    // The office rule's answers stay on the screen, so they can be read and tried again.
    return { kind: /at the office|office location isn't set up|Turn on location/.test(message) ? "refused" : "error", message };
  }
};
