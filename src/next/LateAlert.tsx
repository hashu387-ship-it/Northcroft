// The late warning: it covers the screen as soon as someone's check-in is recorded after the start of
// work, louder the later it is, with the other days they were late. Only that person sees it.
// It watches the day's record, so it doesn't matter where they checked in: Today, Attendance, the
// phone's shortcut, or with no signal.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { unwrap, useSettings } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { extrasOn } from "@/lib/celebrate";
import { usePendingAttendance } from "@/lib/outbox";
import { supabase } from "@/lib/supabase";
import { addDays, fmtClock, fmtDate, fmtMinutes, fmtTime12, isWorkday, todayISO } from "@/lib/time";
import { useAttendanceOn } from "@/pages/home/data";
import { Icon } from "./icons";
import { LATE_TAG, lateAsk, lateLevel, lateWords, minutesLate } from "./late";

export interface LateDay {
  work_date: string;
  check_in_at: string;
  late_minutes: number;
}

/* ---------------------------------------------------------------- the sound */

let audio: AudioContext | null = null;
/** Phones only allow sound that starts from a tap, so the tap on Check in opens it. */
function openSound() {
  if (!extrasOn()) return;
  try {
    // Like a game's sound: the silent switch on an iPhone mutes it.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "ambient";
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    /* no sound is fine */
  }
}
/** One low note for red, a two-note alarm twice for double red, four times for the last level. */
function alarm(level: number) {
  if (level < 2 || !extrasOn()) return;
  try {
    navigator.vibrate?.(level === 2 ? [120] : level === 3 ? [180, 90, 180] : [260, 90, 260, 90, 260]);
  } catch {
    /* not on iPhones */
  }
  if (!audio || audio.state !== "running") return;
  const notes = level === 2 ? [587] : Array.from({ length: level === 3 ? 4 : 8 }, (_, i) => (i % 2 ? 622 : 831));
  const from = audio.currentTime + 0.05;
  notes.forEach((hz, i) => {
    const t = from + i * 0.24;
    const o = audio!.createOscillator();
    const g = audio!.createGain();
    o.type = "triangle";
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(audio!.destination);
    o.start(t);
    o.stop(t + 0.24);
  });
}

/* ---------------------------------------------------------------- the warning */

export function LateAlert({ minutes, at, workStart, before, waiting, onClose, onWrong }: { minutes: number; at: string; workStart: string; /** Other late days, newest first. */ before: LateDay[]; /** Kept on this phone until there's signal. */ waiting?: boolean; onClose: () => void; onWrong?: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const level = lateLevel(minutes);
  // The two loudest stay up long enough to be read.
  const hold = level === 4 ? 4 : level === 3 ? 2 : 0;
  const [ready, setReady] = useState(hold === 0);
  useLayoutEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
    title.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    alarm(level);
    if (!hold) return;
    const t = window.setTimeout(() => setReady(true), hold * 1000);
    return () => window.clearTimeout(t);
  }, [level, hold]);
  const h = Math.floor(minutes / 60);
  return createPortal(
    <dialog ref={box} className="nx nx-late" data-level={level} role="alertdialog" aria-labelledby="nx-late-t" aria-describedby="nx-late-d" onCancel={(e) => (e.preventDefault(), ready && onClose())}>
      <div className="nx-late-in">
        <div className="nx-late-sig" aria-hidden>
          {Array.from({ length: Math.max(0, level - 1) }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
          <span>
            {h ? <b className="hm">{fmtMinutes(minutes)}</b> : <b>{minutes}</b>}
            <small>{h ? "late" : minutes === 1 ? "minute late" : "minutes late"}</small>
          </span>
        </div>
        <p className="nx-late-tag"><Icon n="alert" />{LATE_TAG[level]}</p>
        <h2 id="nx-late-t" ref={title} tabIndex={-1}>You're {lateWords(minutes)} late</h2>
        <p id="nx-late-d">
          You checked in at {fmtTime12(at)}. Work starts at {fmtClock(workStart)}.
          {waiting && " No signal, so it's kept on this phone and sent later."}
        </p>
        {before.length > 0 && (
          <section aria-label="Other days you were late">
            <h3>You were also late on</h3>
            <ol>
              {before.map((d) => (
                <li key={d.work_date}>
                  <span>{fmtDate(d.work_date, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span>{fmtTime12(d.check_in_at)}</span>
                  <b>{fmtMinutes(d.late_minutes)}</b>
                </li>
              ))}
            </ol>
          </section>
        )}
        <p className="nx-late-ask">{lateAsk(before.length + 1)}</p>
        <button type="button" className="nx-late-ok" disabled={!ready} style={{ ["--hold" as string]: `${hold}s` }} onClick={onClose}>
          <span>{ready ? "I understand" : "Please read this"}</span>
        </button>
        {onWrong && <button type="button" className="nx-late-no" disabled={!ready} onClick={onWrong}>Is this wrong? Ask to correct it</button>}
      </div>
    </dialog>,
    document.body,
  );
}

const KEY = "nx-late-seen";
const seen = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function LateHost() {
  const me = useMe();
  return me.attendance_exempt ? null : <Watch />;
}

function Watch() {
  const me = useMe();
  const go = useNavigate();
  const today = todayISO();
  const settings = useSettings().data;
  const start = settings?.work_start ?? "08:30:00";
  const day = useAttendanceOn(today, me.id);
  const row = day.data?.[0];
  const waiting = usePendingAttendance(me.id).find((p) => p.workDate === today && p.entry === "in" && p.status !== "failed");
  const at = row?.check_in_at ?? waiting?.at ?? null;
  const minutes = row ? row.late_minutes : waiting && isWorkday(today, settings?.work_days) ? minutesLate(waiting.at, start) : 0;
  const [done, setDone] = useState(seen);
  // Only a check-in made just now: not one seen again on another device, nor one a manager corrected.
  const fresh = !!at && row?.in_place_kind !== "approved" && Date.now() - Date.parse(at) < 15 * 60_000;
  const due = !!settings && minutes > 0 && fresh && done !== today;
  const before = useQuery({
    queryKey: ["attendance", "late", me.id, today],
    enabled: !day.isLoading && (!at || due),
    queryFn: () => unwrap<LateDay[]>(supabase.from("attendance").select("work_date,check_in_at,late_minutes").eq("user_id", me.id).gte("work_date", addDays(today, -30)).lt("work_date", today).gt("late_minutes", 0).order("work_date", { ascending: false })),
  });
  const open = !day.isLoading && !at;
  useEffect(() => {
    if (!open) return;
    document.addEventListener("pointerdown", openSound);
    return () => document.removeEventListener("pointerdown", openSound);
  }, [open]);
  if (!due || before.isLoading) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, today);
    } catch {
      /* private mode: it can show again after a reload */
    }
    setDone(today);
  };
  return <LateAlert minutes={minutes} at={at!} workStart={start} before={(before.data ?? []).filter((d) => d.work_date !== today)} waiting={!row} onClose={close} onWrong={() => (close(), go("/attendance"))} />;
}
