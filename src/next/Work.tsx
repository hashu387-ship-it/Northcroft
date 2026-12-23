// Work: the way in to everything the team is doing. Each card answers one question and opens the full screen.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { TaskForm } from "@/components/TaskForm";
import { usePeople, useProjectMap, useTasks } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { sendsDailyUpdate } from "@/lib/dailyUpdates";
import { useProjectTeams } from "@/lib/projectTeam";
import { sortSubmissions, submissionDue, useSubmissions } from "@/lib/submissions";
import { todayISO } from "@/lib/time";
import { useTrackers } from "@/lib/trackers";
import { useVoAmounts } from "@/lib/voAmounts";
import { isNorthcroft, voFollowUps, voSummary, type QsStage } from "@/lib/volog";
import { useVariations } from "@/pages/project/api";
import { shortAmount } from "./figures";
import { TaskLine, TeamWork } from "./Today";
import { Mark, Tile, deep, type IconName, type Tone } from "./icons";
import { Bar, Btn, Card, Head, List, Page, Row, Status, Waiting } from "./ui";
import { count, isLate } from "./words";

export default function Work() {
  const [adding, setAdding] = useState(false);
  const { canAssign } = useAuth();
  return (
    <Page title="Work" sub="Tasks, projects, VOs and deadlines">
      <div className="nx-cols">
        <Tasks onAdd={() => setAdding(true)} />
        <Vos />
        <Projects />
        <Submissions />
        <Trackers />
        <Elsewhere canAssign={canAssign} />
      </div>
      <TaskForm open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}

/** What's late, longest first; the week when nothing is. */
function Tasks({ onAdd }: { onAdd: () => void }) {
  const me = useMe();
  const today = todayISO();
  const projects = useProjectMap();
  const { canAssign } = useAuth();
  const team = canAssign || me.assignable === false;
  const q = useTasks(team ? { openOnly: true } : { assigneeId: me.id, openOnly: true });
  const late = (q.data ?? []).filter((t) => isLate(t, today));
  if (team && !q.isLoading && !late.length) return <TeamWork onAdd={onAdd} />;
  return (
    <Card>
      <Head title={team ? "Late tasks" : "Your tasks"} side="All tasks" to={team ? "/my-tasks?view=team" : "/my-tasks"} />
      {q.isLoading ? (
        <Waiting rows={3} />
      ) : (
        <>
          <p>{count((q.data ?? []).length, "open task")}, {late.length ? `${late.length} late` : "nothing late"}</p>
          <List>
            {(team ? late : q.data ?? []).slice(0, 4).map((t) => (
              <TaskLine key={t.id} t={t} today={today} project={projects.get(t.project_id)} />
            ))}
          </List>
        </>
      )}
      <Btn quiet wide icon="plus" onClick={onAdd}>New task</Btn>
    </Card>
  );
}

const STAGE: Record<QsStage, { label: string; colour: string }> = {
  submitted: { label: "Submitted", colour: "var(--nx-good)" },
  completed: { label: "Ready to submit", colour: "var(--nx-task)" },
  in_progress: { label: "In progress", colour: "var(--nx-wait)" },
  to_start: { label: "To start", colour: "var(--nx-slate)" },
  closed_out: { label: "Closed out", colour: "var(--nx-off)" },
};
/** Northcroft's own VOs by where they stand, counted as the VO log's Summary counts them. */
function Vos() {
  const projects = useProjectMap();
  const q = useVariations();
  const money = useVoAmounts();
  const { stages, total, act } = useMemo(() => {
    const all = q.data ?? [];
    const s = voSummary(all, projects);
    return {
      stages: s.qs.filter((x) => x.key !== "closed_out" && x.rows.length),
      total: s.qs.filter((x) => x.key !== "closed_out").reduce((n, x) => n + x.rows.length, 0),
      act: new Set(voFollowUps(all.filter(isNorthcroft)).filter((f) => f.kind !== "check").map((f) => f.v.id)).size,
    };
  }, [q.data, projects]);
  if (!q.isLoading && !total) return null;
  return (
    <Card>
      <Head title="Northcroft VOs" side="VO log" to="/vo-log" />
      {q.isLoading ? (
        <Waiting />
      ) : (
        <>
          <div className="nx-hd">
            <div>
              <div className="nx-big">{total}</div>
              <p>EIs and VOs in hand</p>
            </div>
            {act > 0 && <Link to="/vo-log?view=action"><Status kind="wait">{count(act, "needs", "need")} action</Status></Link>}
          </div>
          <div className="nx-split" aria-hidden>
            {stages.map((s) => <i key={s.key} style={{ ["--n" as string]: s.rows.length, ["--c" as string]: STAGE[s.key].colour }} />)}
          </div>
          <dl className="nx-key">
            {stages.map((s) => (
              <div key={s.key}>
                <i style={{ ["--c" as string]: STAGE[s.key].colour }} />
                <dt>{STAGE[s.key].label}</dt>
                <dd>{s.rows.length}</dd>
              </div>
            ))}
          </dl>
          {money.groups.length > 0 && (
            <List>
              <Row lead={<Tile n="coins" tone="gold" small />} title="Amounts by package" sub={`${shortAmount(money.all.submitted)} submitted, ${shortAmount(money.all.estimated)} in progress`} side={<b className="nx-n">{shortAmount(money.all.total)}</b>} to="/vo-amounts" />
            </List>
          )}
        </>
      )}
    </Card>
  );
}

function Projects() {
  const me = useMe();
  const today = todayISO();
  const { list, loading } = useProjectMap();
  const { canAssign } = useAuth();
  const people = usePeople();
  const teams = useProjectTeams();
  const mine = teams.projectsOf(me.id);
  const open = useTasks({ openOnly: true }).data ?? [];
  const active = list.filter((p) => p.status === "active").sort((a, b) => Number(mine.includes(b.id)) - Number(mine.includes(a.id)) || a.name.localeCompare(b.name));
  return (
    <Card>
      <Head title="Projects" side="All projects" to="/projects" />
      {loading ? (
        <Waiting rows={3} />
      ) : !active.length ? (
        <p>No projects are under way{canAssign ? ". Add one from All projects." : "."}</p>
      ) : (
        <List>
          {active.slice(0, 6).map((p) => {
            const ts = open.filter((t) => t.project_id === p.id);
            const late = ts.filter((t) => isLate(t, today)).length;
            const done = ts.length ? Math.round(ts.reduce((n, t) => n + (t.progress ?? 0), 0) / ts.length) : 0;
            const leader = people.get(teams.leader(p.id))?.short_name;
            return (
              <Row
                key={p.id}
                lead={<Mark name={p.name} colour={p.color} />}
                title={p.name}
                sub={<>{leader && `Led by ${leader}. `}{ts.length ? count(ts.length, "open task") : "Nothing open"}{late ? <span className="nx-bad">, {late} late</span> : null}</>}
                to={`/projects/${p.id}`}
                under={ts.length > 0 && (
                  <span className="nx-r" style={{ marginTop: 7, gap: 10 }}>
                    <Bar label={`${p.name}, open tasks`} value={done} colour={deep(p.color)} />
                    <b className="nx-n" style={{ fontSize: 14 }}>{done}%</b>
                  </span>
                )}
              />
            );
          })}
        </List>
      )}
    </Card>
  );
}

function Submissions() {
  const today = todayISO();
  const projects = useProjectMap();
  const q = useSubmissions();
  const open = sortSubmissions(q.data ?? []).filter((s) => s.status === "open");
  if (!q.isLoading && !open.length) return null;
  return (
    <Card>
      <Head title="To send" side="Submissions" to="/submissions" />
      {q.isLoading ? (
        <Waiting />
      ) : (
        <List>
          {open.slice(0, 4).map((s) => {
            const d = submissionDue(s, today);
            return <Row key={s.id} lead={<Tile n="sub" tone="sub" small />} title={s.title} sub={<>{projects.get(s.project_id)?.name}<span className={(d.days ?? 0) <= 0 ? "nx-bad" : undefined}>, {d.text.toLowerCase()}</span></>} to="/submissions" />;
          })}
        </List>
      )}
    </Card>
  );
}

function Trackers() {
  const list = (useTrackers().data ?? []).filter((t) => t.active);
  if (!list.length) return null;
  return (
    <Card>
      <Head title="Excel trackers" />
      <List>
        {list.map((t) => (
          <Row
            key={t.id}
            lead={<Tile n="xl" tone="excel" small />}
            title={t.title}
            to={`/trackers/${t.id}`}
            side={t.overall != null ? <b className="nx-n">{Math.round(t.overall)}%</b> : undefined}
            under={t.overall != null ? <span style={{ display: "block", marginTop: 8 }}><Bar value={t.overall} label={t.title} colour="var(--nx-excel)" /></span> : <small>{t.status === "error" ? "The last read failed" : "Waiting for the first read"}</small>}
          />
        ))}
      </List>
    </Card>
  );
}

function Elsewhere({ canAssign }: { canAssign: boolean }) {
  const me = useMe();
  const rows: [IconName, Tone, string, string, string][] = [
    ["cal", "cyan", "Calendar", "Meetings, visits and deadlines", "/calendar"],
    ...(sendsDailyUpdate(me) || canAssign ? ([["note", "good", "Daily updates", "What moved each day", "/updates"]] as [IconName, Tone, string, string, string][]) : []),
    ["timer", "teal", "Time report", "Hours on each task", "/time"],
    ...(canAssign
      ? ([
          ["chart", "ei", "Weekly summary", "The week for the report", "/week"],
          ["layers", "gold", "Workload", "Who has how much", "/workload"],
        ] as [IconName, Tone, string, string, string][])
      : []),
  ];
  return (
    <Card>
      <Head title="Reports and dates" />
      <List>
        {rows.map(([icon, tone, title, sub, to]) => (
          <Row key={to} lead={<Tile n={icon} tone={tone} small />} title={title} sub={sub} to={to} />
        ))}
      </List>
    </Card>
  );
}
