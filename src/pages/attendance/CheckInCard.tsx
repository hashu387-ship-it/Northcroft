import { useMemo, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Clock, Clock3, LocateFixed, LogIn, LogOut, MapPinOff, Navigation, RotateCcw, Send, Trash2 } from "lucide-react";
import { useInvalidate, useSettings } from "@/lib/api";
import { celebrateEarlyStart } from "@/lib/celebrate";
import { sendsDailyUpdate, useMyDailyUpdate } from "@/lib/dailyUpdates";
import { useMe } from "@/lib/auth";
import { getPosition, mapsLink, nearestOffice, reverseGeocode, roughDistance } from "@/lib/geo";
import { queueAttendance, removeItem, retryItem, usePendingAttendance, type OutboxAttendance } from "@/lib/outbox";
import { errorMessage, isNetworkError, supabase } from "@/lib/supabase";
import { DOW_LONG, fmtClock, fmtDuration, fmtLongDate, fmtTime12, isWorkday, todayISO } from "@/lib/time";
import type { Attendance } from "@/lib/types";
import { Pill, Sheet, useToast } from "@/components/ui";
import { UpdateForm } from "../updates/UpdateForm";
import { MapBox, PlacePill, clockParts, useNow, usePlaces } from "./shared";
import { SentLater } from "./SentLater";
import { CheckInAction } from "@/glass/buttons";
import { useGlassOn } from "@/glass/useGlass";

type Phase = "idle" | "locating" | "saving";

function workDaysText(days: number[]) {
  const sorted = [...days].sort((a, b) => a - b);
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (sorted.length > 2 && contiguous) return `${DOW_LONG[sorted[0]]} to ${DOW_LONG[sorted[sorted.length - 1]]}`;
  return sorted.map((d) => DOW_LONG[d]).join(", ");
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => window.setTimeout(() => r(fallback), ms))]);
}

export function CheckInCard({ today }: { today: Attendance | undefined }) {
  const { data: settings } = useSettings();
  const toast = useToast();
  const invalidate = useInvalidate();
  const now = useNow(1000);
  const [phase, setPhase] = useState<Phase>("idle");
  const [locError, setLocError] = useState<string | null>(null);
  // Refused because they're not at the office (or the server said so).
  const [placeError, setPlaceError] = useState<string | null>(null);
  const places = usePlaces();
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);

  const me = useMe();
  const clock = clockParts(now);
  const date = todayISO();
  const working = settings ? isWorkday(date, settings.work_days) : true;
  // Check-ins and check-outs made with no signal, still waiting on this phone.
  const pending = usePendingAttendance(me.id);
  const pendingIn = pending.find((p) => p.workDate === date && p.entry === "in" && p.status !== "failed");
  const pendingOut = pending.find((p) => p.workDate === date && p.entry === "out" && p.status !== "failed");
  const inAt = today?.check_in_at ?? pendingIn?.at ?? null;
  const outAt = today?.check_out_at ?? pendingOut?.at ?? null;
  const mode: "in" | "out" | "done" = !inAt ? "in" : outAt ? "done" : "out";
  // Check-out asks for today's daily update first (they can still check out without it).
  const asksUpdate = mode === "out" && sendsDailyUpdate(me);
  const todayUpdate = useMyDailyUpdate(me.id, date, asksUpdate);
  const [updateSheet, setUpdateSheet] = useState(false);
  const glass = useGlassOn();
  // Check in and out only at the office (Settings > Places), unless a manager has switched it off.
  const officeOnly = settings?.office_only_checkin !== false;
  const office = (places.data ?? []).find((p) => p.active && p.kind === "office");

  function tapMain() {
    const needsUpdate = asksUpdate && !todayUpdate.data && !todayUpdate.isLoading && !todayUpdate.isError;
    if (needsUpdate && navigator.onLine !== false) {
      setUpdateSheet(true);
      return;
    }
    void record(true);
  }

  /** Records the check-in or check-out. Resolves true once it's saved (or kept on the phone with no signal). `holdRefresh` waits a moment before the card moves on, so the glass Check in button can show Checked in first. */
  async function record(withLocation: boolean, holdRefresh = false): Promise<boolean> {
    let saved = false;
    setLocError(null);
    setPlaceError(null);
    const verb = mode === "in" ? "check in" : "check out";
    if (officeOnly) withLocation = true;
    // With no signal, this is the time that's recorded.
    const tappedAt = new Date().toISOString();
    const offline = navigator.onLine === false;
    let fix: { lat: number; lng: number; accuracy: number } | null = null;
    let address: string | null = null;
    if (withLocation) {
      setPhase("locating");
      try {
        fix = await getPosition();
      } catch (e) {
        setLocError(errorMessage(e));
        setPhase("idle");
        return false;
      }
      // Not at the office: say so straight away (with no signal too), rather than saving it to be refused later.
      const near = officeOnly ? nearestOffice(fix, places.data ?? []) : null;
      if (near && near.distance > near.place.radius_m) {
        setPlaceError(
          `You're ${roughDistance(near.distance)} from ${near.place.name}. You can only ${verb} at the office.` +
            (fix.accuracy > near.place.radius_m ? ` Your location was only accurate to about ${Math.round(fix.accuracy)} m, so step near a window and try again.` : ""),
        );
        setPhase("idle");
        return false;
      }
      setPhase("saving");
      if (!offline) address = await withTimeout(reverseGeocode(fix.lat, fix.lng), 4500, null);
    } else {
      setPhase("saving");
    }
    try {
      if (offline) throw new TypeError("Failed to fetch");
      const fn = mode === "in" ? "check_in" : "check_out";
      const { data, error } = await supabase.rpc(fn, {
        p_lat: fix?.lat ?? null,
        p_lng: fix?.lng ?? null,
        p_accuracy: fix?.accuracy ?? null,
        p_address: address,
        p_note: note.trim() || null,
      });
      if (error) throw error;
      const rec = data as Attendance;
      const where = mode === "in" ? rec.in_place_name : rec.out_place_name;
      toast(`${mode === "in" ? "Checked in" : "Checked out"} at ${fmtTime12(mode === "in" ? rec.check_in_at : rec.check_out_at)}${where ? `, ${where}` : ""}`);
      setNote("");
      setShowNote(false);
      saved = true;
      if (holdRefresh) window.setTimeout(() => void invalidate("attendance"), 1600);
      else await invalidate("attendance");
      // In before 8:00 am: confetti and a "Great job" card with this week's early starts.
      if (mode === "in") void celebrateEarlyStart(me.id, me.short_name, rec.check_in_at);
    } catch (e) {
      if (isNetworkError(e)) {
        // No signal: keep the time and place on the phone; it's sent, marked "sent later", once back online.
        try {
          await queueAttendance({
            userId: me.id,
            entry: mode === "in" ? "in" : "out",
            at: tappedAt,
            workDate: date,
            lat: fix?.lat ?? null,
            lng: fix?.lng ?? null,
            accuracy: fix?.accuracy ?? null,
            address,
            note: note.trim() || null,
          });
          toast(`${mode === "in" ? "Checked in" : "Checked out"} at ${fmtTime12(tappedAt)}. There's no signal, so it's saved on this phone and goes out when you're back online.`);
          setNote("");
          setShowNote(false);
          saved = true;
          if (mode === "in") void celebrateEarlyStart(me.id, me.short_name, tappedAt);
        } catch {
          toast("There's no signal and this phone couldn't save it. Try again when you're back online.", "error");
        }
      } else {
        const msg = errorMessage(e);
        // The office rule's answers stay on the card, so they can read it and try again.
        if (/at the office|office location isn't set up|Turn on location/.test(msg)) setPlaceError(msg);
        else toast(msg, "error");
      }
    } finally {
      setPhase("idle");
    }
    return saved;
  }

  const points = useMemo(() => {
    if (!today) return [];
    const pts = [];
    if (today.in_lat != null && today.in_lng != null)
      pts.push({ id: "in", lat: today.in_lat, lng: today.in_lng, label: `In ${fmtTime12(today.check_in_at)}`, color: "#30D158" });
    if (today.out_lat != null && today.out_lng != null && today.check_out_at)
      pts.push({ id: "out", lat: today.out_lat, lng: today.out_lng, label: `Out ${fmtTime12(today.check_out_at)}`, color: "#FF375F" });
    return pts;
  }, [today]);

  const busyLabel = phase === "locating" ? "Finding your location..." : phase === "saving" ? "Saving..." : null;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="glass-strong checkin-hero">
        <div className="checkin-top">
          <div>
            <div className="clock" aria-live="off">
              {clock.hm}
              <span className="clock-sec">:{clock.s}</span>
              <span className="clock-ampm">{clock.ampm}</span>
            </div>
            <div className="bold" style={{ marginTop: 8, fontSize: 15 }}>
              {fmtLongDate(date)}
            </div>
            {settings && (
              <div className="muted small" style={{ marginTop: 2 }}>
                Work hours {fmtClock(settings.work_start)} to {fmtClock(settings.work_end)}, {workDaysText(settings.work_days)}
              </div>
            )}
            {!working && (
              <div style={{ marginTop: 8 }}>
                <Pill tone="teal">It's the weekend. You can still check in if you're working.</Pill>
              </div>
            )}
          </div>
          <div className="checkin-status">
            {mode === "in" && <Pill tone="gray" lg>Not checked in yet</Pill>}
            {mode === "out" && (
              <Pill tone="green" lg>
                <Clock /> In since {fmtTime12(inAt!)} · {fmtDuration(inAt!, null)}
              </Pill>
            )}
            {mode === "done" && (
              <Pill tone="blue" lg>
                <CircleCheck /> Done for today · {fmtDuration(inAt!, outAt)}
              </Pill>
            )}
          </div>
        </div>

        {mode !== "done" ? (
          <div className="stack" style={{ gap: 10 }}>
            {glass && mode === "in" ? (
              <CheckInAction
                icon={<LogIn />}
                pendingLabel="Checking in"
                successLabel="Checked in"
                errorLabel="Not checked in"
                onAction={async () => {
                  if (!(await record(true, true))) throw new Error("not saved");
                }}
              >
                Check in
              </CheckInAction>
            ) : (
            <button
              className={`btn large btn-wide checkin-btn ${mode === "in" ? "success" : "primary"}`}
              onClick={tapMain}
              disabled={phase !== "idle"}
              type="button"
            >
              {busyLabel ? (
                <>
                  <LocateFixed /> {busyLabel}
                </>
              ) : mode === "in" ? (
                <>
                  <LogIn /> Check in
                </>
              ) : (
                <>
                  <LogOut /> Check out
                </>
              )}
            </button>
            )}
            {showNote ? (
              <input
                className="input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note"
                maxLength={500}
              />
            ) : (
              <button className="btn small ghost" style={{ alignSelf: "center" }} onClick={() => setShowNote(true)} type="button">
                Add a note
              </button>
            )}
            {locError && (
              <div className="solid stack" style={{ padding: 14, gap: 10, borderRadius: 10 }} role="alert">
                <div className="row" style={{ alignItems: "flex-start" }}>
                  <MapPinOff size={20} className="danger-text" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div className="small">
                    <b>We couldn't get your location.</b>
                    <div className="muted">{locError}</div>
                    <div className="muted" style={{ marginTop: 4 }}>
                      {officeOnly
                        ? `You can only ${mode === "in" ? "check in" : "check out"} at the office, so the app needs your location. Turn location on for Northcroft and try again.`
                        : `You can still ${mode === "in" ? "check in" : "check out"}. It will be recorded as "Location unavailable" so Hassan knows why.`}
                    </div>
                  </div>
                </div>
                <div className="row wrap">
                  <button className="btn small primary" onClick={() => record(true)} type="button" disabled={phase !== "idle"}>
                    Try again
                  </button>
                  {!officeOnly && (
                    <button className="btn small" onClick={() => record(false)} type="button" disabled={phase !== "idle"}>
                      {mode === "in" ? "Check in" : "Check out"} without location
                    </button>
                  )}
                </div>
              </div>
            )}
            {placeError && (
              <div className="solid stack office-refused" style={{ padding: 14, gap: 10, borderRadius: 10 }} role="alert">
                <div className="row" style={{ alignItems: "flex-start" }}>
                  <MapPinOff size={20} className="danger-text" style={{ flexShrink: 0, marginTop: 2 }} />
                  <div className="small">
                    <b>{mode === "in" ? "Not checked in" : "Not checked out"}</b>
                    <div className="muted">{placeError}</div>
                  </div>
                </div>
                <div className="row wrap">
                  <button className="btn small primary" onClick={() => record(true)} type="button" disabled={phase !== "idle"}>
                    Try again
                  </button>
                </div>
              </div>
            )}
            {officeOnly && office && !locError && !placeError && (
              <div className="muted small office-only-hint" style={{ textAlign: "center" }}>
                {mode === "in" ? "Check in" : "Check out"} at {office.name}, within {office.radius_m} m.
              </div>
            )}
          </div>
        ) : (
          <div className="muted small" style={{ textAlign: "center" }}>
            Checked out at {fmtTime12(outAt!)}. See you tomorrow.
          </div>
        )}
        {pending.length > 0 && <WaitingToSend items={pending} />}
      </div>

      <Sheet open={updateSheet} onClose={() => setUpdateSheet(false)} title="Before you check out" wide>
        <p className="muted small du-sheet-note">Say how far your tasks got today and what you did on them.</p>
        <UpdateForm
          existing={null}
          footer={(send, busy) => (
            <div className="stack" style={{ gap: 8 }}>
              <button
                className="btn primary large btn-wide"
                type="button"
                disabled={busy || phase !== "idle"}
                onClick={async () => {
                  if (await send()) {
                    setUpdateSheet(false);
                    void record(true);
                  }
                }}
              >
                <Send /> {busy ? "Sending..." : "Send update and check out"}
              </button>
              <button
                className="btn ghost btn-wide"
                type="button"
                disabled={busy || phase !== "idle"}
                onClick={() => {
                  setUpdateSheet(false);
                  void record(true);
                }}
              >
                Check out without it
              </button>
              <p className="faint tiny" style={{ textAlign: "center", margin: 0 }}>
                Managers see who checked out without sending one.
              </p>
            </div>
          )}
        />
      </Sheet>

      {today && (
        <div className="glass card stack" style={{ gap: 14 }}>
          <div className="card-head" style={{ marginBottom: 0 }}>
            <h2>Today's record</h2>
            {today.late_minutes > 0 && <Pill tone="orange">Late by {today.late_minutes} min</Pill>}
          </div>
          <div className="grid-2">
            <RecordSide
              label="Checked in"
              time={today.check_in_at}
              kind={today.in_place_kind}
              place={today.in_place_name}
              address={today.in_address}
              accuracy={today.in_accuracy}
              lat={today.in_lat}
              lng={today.in_lng}
              extra={today.in_sent_later ? <SentLater receivedAt={today.in_received_at} /> : null}
            />
            {today.check_out_at ? (
              <RecordSide
                label="Checked out"
                time={today.check_out_at}
                kind={today.out_place_kind}
                place={today.out_place_name}
                address={today.out_address}
                accuracy={today.out_accuracy}
                lat={today.out_lat}
                lng={today.out_lng}
                extra={
                  <>
                    {today.early_minutes > 0 && <Pill tone="orange">Left {today.early_minutes} min early</Pill>}
                    {today.out_sent_later && <SentLater receivedAt={today.out_received_at} />}
                  </>
                }
              />
            ) : (
              <div className="solid record-side" style={{ display: "grid", placeItems: "center", color: "var(--text-2)" }}>
                <span className="small">Not checked out yet</span>
              </div>
            )}
          </div>
          {today.note && (
            <div className="small">
              <span className="muted">Note: </span>
              {today.note}
            </div>
          )}
          {points.length > 0 && <MapBox points={points} />}
        </div>
      )}
    </div>
  );
}

/** Check-ins and check-outs made with no signal: waiting to go, or refused when they arrived. */
function WaitingToSend({ items }: { items: OutboxAttendance[] }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      {items.map((p) => {
        const what = p.entry === "in" ? "check-in" : "check-out";
        const day = p.workDate === todayISO() ? "" : ` on ${fmtLongDate(p.workDate)}`;
        if (p.status === "failed") {
          return (
            <div key={p.id} className="solid stack waiting-att failed" style={{ gap: 10 }} role="alert">
              <div className="row" style={{ alignItems: "flex-start" }}>
                <CircleAlert size={18} className="danger-text" style={{ flexShrink: 0, marginTop: 1 }} />
                <div className="small">
                  <b>
                    Your {what} at {fmtTime12(p.at)}
                    {day} wasn't sent.
                  </b>
                  <div className="muted">{p.error}</div>
                </div>
              </div>
              <div className="row wrap">
                <button className="btn small" type="button" onClick={() => void retryItem(p.id)}>
                  <RotateCcw /> Try again
                </button>
                <button className="btn small ghost" type="button" onClick={() => void removeItem(p.id)}>
                  <Trash2 /> Remove
                </button>
              </div>
            </div>
          );
        }
        return (
          <div key={p.id} className="solid row waiting-att" style={{ alignItems: "flex-start" }} role="status">
            <Clock3 size={18} style={{ flexShrink: 0, marginTop: 1, color: "var(--accent)" }} />
            <div className="small">
              <b>
                Your {what} at {fmtTime12(p.at)}
                {day} is saved on this phone.
              </b>
              <div className="muted">
                {p.status === "sending" ? "Sending now..." : "It goes out by itself when you're back online, marked as sent later."}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RecordSide({
  label,
  time,
  kind,
  place,
  address,
  accuracy,
  lat,
  lng,
  extra,
}: {
  label: string;
  time: string;
  kind: Attendance["in_place_kind"];
  place: string | null;
  address: string | null;
  accuracy: number | null;
  lat: number | null;
  lng: number | null;
  extra?: ReactNode;
}) {
  return (
    <div className="solid record-side stack" style={{ gap: 8 }}>
      <div className="row">
        <span className="muted small bold">{label}</span>
        <span className="spacer" />
        <span className="bold num" style={{ fontSize: 16 }}>
          {fmtTime12(time)}
        </span>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <PlacePill kind={kind} name={place} />
        {extra}
      </div>
      {address && <div className="small muted">{address}</div>}
      {lat != null && lng != null && (
        <div className="row tiny faint" style={{ gap: 10 }}>
          {accuracy != null && <span>Accurate to about {Math.round(accuracy)} m</span>}
          <a href={mapsLink(lat, lng)} target="_blank" rel="noreferrer" className="row" style={{ gap: 4 }}>
            <Navigation size={12} /> Open in Maps
          </a>
        </div>
      )}
    </div>
  );
}
