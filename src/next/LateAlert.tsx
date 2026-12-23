// The late note: a small pop-up at the top when someone's check-in is recorded more than 5 minutes after
// the start of work, with the other days they were late. It goes by itself, or with a tap. Only that
// person sees it. It watches the day's record, so it doesn't matter where they checked in: Today,
// Attendance, the phone's shortcut, or with no signal.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { unwrap, useSettings } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { usePendingAttendance } from "@/lib/outbox";
import { supabase } from "@/lib/supabase";
import { addDays, fmtClock, fmtTime12, isWorkday, todayISO } from "@/lib/time";
import { useAttendanceOn } from "@/pages/home/data";
import { moves } from "./flag";
import { Icon } from "./icons";
import { alsoLate, lateLevel, lateWords, minutesLate, type LateDay } from "./late";

export function LateAlert({ minutes, at, workStart, before, onClose }: { minutes: number; at: string; workStart: string; /** Other late days, newest first. */ before: LateDay[]; onClose: () => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (moves()) box.current?.animate([{ opacity: 0, transform: "translateY(-34px) scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: "cubic-bezier(.3,1.25,.4,1)" });
    const t = window.setTimeout(() => close.current(), before.length ? 12_000 : 8000);
    return () => window.clearTimeout(t);
  }, [before.length]);
  const also = alsoLate(before);
  return createPortal(
    <div className="nx nx-late" role="alert">
      <button ref={box} type="button" data-level={lateLevel(minutes)} onClick={onClose} aria-describedby="nx-late-d">
        <span className="m"><Icon n="clock" /></span>
        <span className="t">
          <b>You're {lateWords(minutes)} late</b>
          <span id="nx-late-d">
            In at {fmtTime12(at)}, work starts at {fmtClock(workStart)}.{also && ` ${also} Please don't repeat it.`}
          </span>
        </span>
        <Icon n="close" />
      </button>
    </div>,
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
    queryFn: () => unwrap<LateDay[]>(supabase.from("attendance").select("work_date,late_minutes").eq("user_id", me.id).gte("work_date", addDays(today, -30)).lt("work_date", today).gt("late_minutes", 0).order("work_date", { ascending: false })),
  });
  if (!due || before.isLoading) return null;
  return (
    <LateAlert
      minutes={minutes}
      at={at!}
      workStart={start}
      before={(before.data ?? []).filter((d) => d.work_date !== today)}
      onClose={() => {
        try {
          localStorage.setItem(KEY, today);
        } catch {
          /* private mode: it can show again after a reload */
        }
        setDone(today);
      }}
    />
  );
}
