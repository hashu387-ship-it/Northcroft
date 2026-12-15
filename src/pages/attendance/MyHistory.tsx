import { CalendarClock } from "lucide-react";
import { useMemo } from "react";
import { useSettings } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { addDays, fmtDate, fmtDuration, fmtTime12, todayISO } from "@/lib/time";
import type { Attendance } from "@/lib/types";
import { Empty, Loading, Pill } from "@/components/ui";
import { PlacePill } from "./shared";
import { SentLater } from "./SentLater";
import { LunchLine, lunchBadges, lunchRules, useMyLunchHistory } from "./lunch";

/** Check-in and out for each earlier day: yours on the Attendance page, or someone's on their profile. */
export function MyHistory({
  rows,
  loading,
  userId,
  title = "My history",
  from,
  emptyText = "Your check-ins from the last 30 days will show up here.",
}: {
  rows: Attendance[];
  loading: boolean;
  /** Whose days these are (you, unless given). */
  userId?: string;
  title?: string;
  /** The first day shown, for the lunch breaks (45 days ago unless given). */
  from?: string;
  emptyText?: string;
}) {
  const past = rows.filter((r) => r.work_date !== todayISO()).slice(0, from ? 31 : 30);
  const late = past.filter((r) => r.late_minutes > 0).length;
  // Lunch breaks and office checks for the same days.
  const me = useMe();
  const { data: settings } = useSettings();
  const lunch = useMyLunchHistory(userId ?? me.id, from ?? addDays(todayISO(), -45));
  const lunchByDay = useMemo(() => new Map((lunch.data ?? []).map((b) => [b.work_date, b])), [lunch.data]);
  const rules = lunchRules(settings);
  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-purple">
          <CalendarClock /> {title}
        </h2>
        {past.length > 0 && (
          <span className="muted small">
            {past.length} {past.length === 1 ? "day" : "days"}
            {late > 0 ? ` · late ${late}` : ""}
          </span>
        )}
      </div>
      {loading ? (
        <Loading />
      ) : past.length === 0 ? (
        <Empty icon={<CalendarClock />} title="No earlier days yet">
          {emptyText}
        </Empty>
      ) : (
        <div className="list">
          {past.map((r) => (
            <div key={r.id} className="list-item history-row">
              <div className="history-date">
                <b>{fmtDate(r.work_date, { day: "numeric" })}</b>
                <span>{fmtDate(r.work_date, { weekday: "short", month: "short" })}</span>
              </div>
              <div className="grow stack" style={{ gap: 6 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="num small bold">{fmtTime12(r.check_in_at)}</span>
                  <PlacePill kind={r.in_place_kind} name={r.in_place_name} />
                  {r.late_minutes > 0 && <Pill tone="orange">Late {r.late_minutes} min</Pill>}
                  {r.in_sent_later && <SentLater receivedAt={r.in_received_at} />}
                </div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {r.check_out_at ? (
                    <>
                      <span className="num small bold">{fmtTime12(r.check_out_at)}</span>
                      <PlacePill kind={r.out_place_kind} name={r.out_place_name} />
                      {r.early_minutes > 0 && <Pill tone="orange">Left {r.early_minutes} min early</Pill>}
                      {r.out_sent_later && <SentLater receivedAt={r.out_received_at} />}
                    </>
                  ) : (
                    <span className="small faint">No check-out recorded</span>
                  )}
                </div>
                <LunchLine badges={lunchBadges(lunchByDay.get(r.work_date), rules, false)} />
              </div>
              <div className="num bold small nowrap" style={{ textAlign: "right" }}>
                {r.check_out_at ? fmtDuration(r.check_in_at, r.check_out_at) : "–"}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
