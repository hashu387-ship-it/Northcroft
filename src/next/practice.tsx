// Practice: a team member's day on a manager's own phone. Everything is made up and kept in memory.
// Nothing here may write to the database, ask for a location or touch the shared data: the day it
// passes to the check-in screens has its own answers, and it forgets them when the page closes.
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { RecordResult } from "@/lib/recordAttendance";
import { addDays, isWorkday, todayISO } from "@/lib/time";
import type { Attendance } from "@/lib/types";
import { DayCard } from "./checkin";
import type { Day, DayTask } from "./day";
import { minutesLate } from "./late";
import { LateAlert } from "./LateAlert";
import { TaskLine } from "./Today";
import { Btn, Card, Head, List, Page, Seg } from "./ui";
import { count } from "./words";

type Where = "office" | "away" | "offline";

export const sampleTasks = (today: string): DayTask[] => [
  {
    id: "practice-1",
    title: "Joinery take-off, level 3",
    project: "Sample project A",
    due: addDays(today, 2),
    progress: 40,
    underWay: true,
    steps: [],
  },
  {
    id: "practice-2",
    title: "Ceiling rates for the VO",
    project: "Sample project B",
    due: addDays(today, 1),
    progress: 67,
    underWay: true,
    steps: [
      { id: "s1", text: "Measure the drawings", done: true },
      { id: "s2", text: "Build up the rates", done: true },
      { id: "s3", text: "Check against the BOQ", done: false },
    ],
  },
  { id: "practice-3", title: "Compare two marble quotations", project: "Sample project A", due: addDays(today, 6), progress: 0, underWay: false, steps: [] },
];

/** Sample times, so the day reads the same whenever it is practised. */
const clock = (today: string, hm: string) => new Date(`${today}T${hm}:00+03:00`).toISOString();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** When to pretend to check in: in good time, within the 5 minutes, then once in each late level. */
const TIMES = [
  { value: "08:24", label: "8:24" },
  { value: "08:35", label: "8:35" },
  { value: "08:37", label: "8:37" },
  { value: "08:42", label: "8:42" },
  { value: "08:47", label: "8:47" },
] as const;
type At = (typeof TIMES)[number]["value"];

export function usePracticeDay(where: Where, arrives: At = "08:24"): Day {
  const today = todayISO();
  const [inAt, setIn] = useState<string | null>(null);
  const [outAt, setOut] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [sent, setSent] = useState(false);
  const [tasks, setTasks] = useState(() => sampleTasks(today));
  return useMemo<Day>(
    () => ({
      loading: false,
      date: today,
      workStart: "08:30:00",
      workEnd: "17:30:00",
      officeOnly: true,
      inAt,
      outAt,
      lateMinutes: inAt ? minutesLate(inAt, "08:30:00") : 0,
      expected: false,
      place: "Head office",
      waiting,
      failed: false,
      startedLongAgo: () => false,
      tasks,
      wantsUpdate: () => !sent && where !== "offline",
      updateSent: sent,
      owesUpdate: false,
      async record(entry, { onPhase }): Promise<RecordResult> {
        onPhase("locating");
        await pause(700);
        const verb = entry === "in" ? "check in" : "check out";
        if (where === "away") return { kind: "refused", message: `You're 4.2 km from Head office. You can only ${verb} at the office.` };
        onPhase("saving");
        await pause(400);
        const at = clock(today, entry === "in" ? arrives : "17:31");
        (entry === "in" ? setIn : setOut)(at);
        setWaiting(where === "offline");
        if (where === "offline") return { kind: "queued", at };
        return { kind: "saved", row: { check_in_at: entry === "in" ? at : inAt, check_out_at: entry === "out" ? at : null, in_place_name: "Head office", out_place_name: "Head office" } as Attendance };
      },
      refresh: async () => undefined,
      async sendUpdate(lines) {
        await pause(500);
        setSent(true);
        setTasks((ts) => ts.map((t) => ({ ...t, progress: lines.find((l) => l.task_id === t.id)?.progress ?? t.progress })).map((t) => ({ ...t, underWay: t.underWay || t.progress > 0 })));
        return { handed_in: lines.filter((l) => l.progress === 100).length };
      },
      tick: async (task, step) => setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, steps: t.steps.map((s) => (s.id === step.id ? { ...s, done: !s.done } : s)) } : t))),
      undoOut: async () => setOut(null),
    }),
    [today, inAt, outAt, waiting, sent, tasks, where, arrives],
  );
}

export default function Practice() {
  const [round, setRound] = useState(0);
  return <PracticeDay key={round} again={() => setRound((n) => n + 1)} />;
}

function PracticeDay({ again }: { again: () => void }) {
  const navigate = useNavigate();
  const [where, setWhere] = useState<Where>("office");
  const [arrives, setArrives] = useState<At>("08:24");
  const [read, setRead] = useState(false);
  const day = usePracticeDay(where, arrives);
  const workdays = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => addDays(day.date, -n)).filter((d) => isWorkday(d));
  const pct = (t: DayTask) => (t.steps.length ? Math.round((100 * t.steps.filter((s) => s.done).length) / t.steps.length) : t.progress);
  return (
    <Page plain title="A team member's day" sub="Practice">
      <div className="nx-cols two">
        <Card>
          <Head title="Nothing here is saved or sent" />
          <p>The tasks and times are samples. Your team doesn't see any of it.</p>
          <Seg<Where>
            label="Pretend you are"
            value={where}
            onChange={setWhere}
            options={[
              { value: "office", label: "At the office" },
              { value: "away", label: "Away" },
              { value: "offline", label: "No signal" },
            ]}
          />
          <Seg<At> label="Check in at" value={arrives} onChange={setArrives} options={[...TIMES]} />
          <p>Up to 8:35 is fine. Pick a later time and check in to see the warning.</p>
          <div className="nx-btns">
            <Btn quiet grow onClick={again}>Start again</Btn>
            <Btn quiet grow onClick={() => navigate("/")}>Leave practice</Btn>
          </div>
        </Card>
        <DayCard day={day} />
        <Card>
          <Head title="Your tasks" />
          <p>{count(day.tasks.length, "open task")}, nothing late</p>
          <List>
            {day.tasks.map((t) => (
              <TaskLine key={t.id} link={false} today={day.date} project={t.project ? { name: t.project, color: t.project.endsWith("A") ? "#0c8c91" : "#7552e0" } : undefined} t={{ id: t.id, title: t.title, due_date: t.due, status: pct(t) === 100 && day.updateSent ? "in_review" : "in_progress", hold: null, progress: pct(t) }} />
            ))}
          </List>
        </Card>
      </div>
      {day.inAt && day.lateMinutes > 0 && !read && (
        <LateAlert minutes={day.lateMinutes} at={day.inAt} workStart={day.workStart} waiting={day.waiting} before={[{ work_date: workdays[0], check_in_at: clock(workdays[0], "08:43"), late_minutes: 13 }, { work_date: workdays[2], check_in_at: clock(workdays[2], "08:37"), late_minutes: 7 }]} onClose={() => setRead(true)} />
      )}
    </Page>
  );
}
