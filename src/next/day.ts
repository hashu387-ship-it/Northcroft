// Someone's working day: in, today's update, out. `useMyDay` is the real one; the practice view passes
// one that keeps everything in memory (practice.tsx). The screens in checkin.tsx can't tell them apart,
// so what is practised is exactly what the team gets.
import { useCallback, useMemo } from "react";
import { useInvalidate, useProjectMap, useSettings, useTasks } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { sendsDailyUpdate, submitDailyUpdate, useMyDailyUpdate, type UpdateLine } from "@/lib/dailyUpdates";
import { useTeamLeave } from "@/lib/leave";
import { usePendingAttendance } from "@/lib/outbox";
import { recordAttendance, type RecordPhase, type RecordResult } from "@/lib/recordAttendance";
import { supabase } from "@/lib/supabase";
import { isWorkday, todayISO } from "@/lib/time";
import { setStepDone, useTrackedSteps } from "@/lib/tracked";
import type { ChecklistItem, Task } from "@/lib/types";
import { useAttendanceOn } from "@/pages/home/data";
import { usePlaces } from "@/pages/attendance/shared";
import { minutesLate } from "./late";

export interface DayStep {
  id: string;
  text: string;
  done: boolean;
}
export interface DayTask {
  id: string;
  title: string;
  project: string | null;
  due: string | null;
  progress: number;
  /** Being worked on (it belongs in today's update), not just waiting to start. */
  underWay: boolean;
  /** A tracked task's own steps for this person: ticked, not slid. */
  steps: DayStep[];
}
export interface Day {
  loading: boolean;
  date: string;
  workStart: string;
  workEnd: string;
  /** Check in and out only at the office. */
  officeOnly: boolean;
  inAt: string | null;
  outAt: string | null;
  lateMinutes: number;
  /** A working day, and not on leave: only then can they be late. */
  expected: boolean;
  place: string | null;
  /** Kept on this phone, waiting for signal. */
  waiting: boolean;
  /** One that was sent later and refused: it needs a look on the Attendance page. */
  failed: boolean;
  /** The day started a while ago: they may be in and have missed it. */
  startedLongAgo(now: number): boolean;
  tasks: DayTask[];
  /** Today's update still has to be sent, and can be (there's signal). */
  wantsUpdate: () => boolean;
  updateSent: boolean;
  /** They send one each day, and today's hasn't gone. */
  owesUpdate: boolean;
  record(entry: "in" | "out", o: { note: string; withLocation: boolean; onPhase: (p: RecordPhase) => void }): Promise<RecordResult>;
  /** The screen catches up once a message has been shown. */
  refresh(): Promise<unknown>;
  sendUpdate(lines: UpdateLine[], other: string, blockers: string): Promise<{ handed_in: number }>;
  tick(task: DayTask, step: DayStep): Promise<unknown>;
  undoOut(): Promise<void>;
}

const NONE: ChecklistItem[] = [];

export function useMyDay(): Day {
  const me = useMe();
  const date = todayISO();
  const { data: settings } = useSettings();
  const att = useAttendanceOn(date, me.id);
  const row = att.data?.[0];
  const places = usePlaces().data;
  const pending = usePendingAttendance(me.id);
  const invalidate = useInvalidate();
  const projects = useProjectMap();
  const open = useTasks({ assigneeId: me.id, openOnly: true });
  const asks = sendsDailyUpdate(me);
  const update = useMyDailyUpdate(me.id, date, asks);
  const mine = useMemo(() => (open.data ?? []).filter((t: Task) => (t.status === "todo" || t.status === "in_progress") && t.hold !== "on"), [open.data]);
  const steps = useTrackedSteps(useMemo(() => mine.filter((t) => t.tracked).map((t) => t.id), [mine])).data ?? NONE;

  const wait = (entry: "in" | "out") => pending.find((p) => p.workDate === date && p.entry === entry && p.status !== "failed")?.at ?? null;
  const inAt = row?.check_in_at ?? wait("in");
  const outAt = row?.check_out_at ?? wait("out");

  const tasks = useMemo<DayTask[]>(
    () =>
      mine
        .map((t) => ({
          id: t.id,
          title: t.title,
          project: projects.get(t.project_id)?.name ?? null,
          due: t.due_date,
          progress: t.progress ?? 0,
          underWay: t.status === "in_progress" || (t.progress ?? 0) > 0 || !!t.tracked,
          steps: t.tracked
            ? steps
                .filter((s) => s.task_id === t.id && s.assignee_id === me.id)
                .sort((a, b) => a.position - b.position)
                .map((s) => ({ id: s.id, text: s.text, done: s.done }))
            : [],
        }))
        .sort((a, b) => Number(b.underWay) - Number(a.underWay) || (a.due ?? "9999").localeCompare(b.due ?? "9999")),
    [mine, steps, projects, me.id],
  );
  const away = useTeamLeave(date, date);
  const expected = !!settings && isWorkday(date, settings.work_days) && !!away.data && !away.data.some((l) => l.user_id === me.id);
  const refresh = useCallback(() => invalidate("attendance", "daily_updates", "tasks"), [invalidate]);

  return {
    loading: att.isLoading || !settings,
    date,
    workStart: settings?.work_start ?? "08:30:00",
    workEnd: settings?.work_end ?? "17:30:00",
    officeOnly: settings?.office_only_checkin !== false,
    inAt,
    outAt,
    lateMinutes: row?.late_minutes ?? (inAt && expected ? minutesLate(inAt, settings?.work_start ?? "08:30:00") : 0),
    expected,
    place: row ? (row.check_out_at ? row.out_place_name : row.in_place_name) : null,
    waiting: !!(outAt ? !row?.check_out_at : inAt && !row),
    startedLongAgo: (now) => isWorkday(date, settings?.work_days) && now > Date.parse(`${date}T${settings?.work_start ?? "08:30:00"}+03:00`) + 45 * 60_000,
    failed: pending.some((p) => p.status === "failed"),
    tasks,
    // Not known yet, or no signal: checking out never waits for it.
    wantsUpdate: () => asks && !update.data && !update.isLoading && !update.isError && navigator.onLine !== false,
    updateSent: !!update.data,
    owesUpdate: asks && !update.data && !update.isLoading && !update.isError,
    record: (entry, o) => recordAttendance({ entry, userId: me.id, workDate: date, officeOnly: settings?.office_only_checkin !== false, places: places ?? [], ...o }),
    refresh,
    sendUpdate: submitDailyUpdate,
    async tick(_task, step) {
      const item = steps.find((s) => s.id === step.id);
      if (item) await setStepDone(item, !item.done);
      await invalidate("task_checklist", "tasks");
    },
    async undoOut() {
      const { error } = await supabase.rpc("undo_check_out");
      if (error) throw error;
      await invalidate("attendance");
    },
  };
}
