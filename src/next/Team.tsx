// Team: who is in, when they came and went, what each person has on, and the team's own pages. Everyone
// sees the times; lateness only shows where team_attendance gives it (0072).
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { usePeople, useTasks } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { peopleOn } from "@/lib/people";
import { fmtMinutes, fmtTime12, todayISO } from "@/lib/time";
import { InToday } from "./Today";
import { Tile, type IconName, type Tone } from "./icons";
import { useTeamTimes } from "./times";
import { Card, Face, Head, List, Page, Row, Waiting } from "./ui";
import { isLate } from "./words";

export default function Team() {
  const me = useMe();
  const people = usePeople();
  const { isManager } = useAuth();
  const seesTimes = me.attendance_times !== false;
  return (
    <Page title="Team" sub={people.loading ? "Northcroft" : `${people.active.length} people`}>
      <div className="nx-cols">
        <InToday to="/attendance" link="Attendance" />
        {seesTimes && <Arrivals />}
        <Everyone />
        <Card>
          <Head title="Team pages" />
          <List>
            {(
              [
                ["clock", "good", "Attendance and leave", "Everyone's times, your own days, corrections and leave", "/attendance"],
                ["megaphone", "rose", "Announcements", "What everyone should know", "/announcements"],
                ["phone", "teal", "Calls", "Voice and video", "/calls"],
              ] as [IconName, Tone, string, string, string][]
            ).map(([icon, tone, title, sub, to]) => (
              <Row key={to} lead={<Tile n={icon} tone={tone} small />} title={title} sub={sub} to={to} />
            ))}
            {isManager && <Row lead={<Tile n="play" tone="ei" small />} title="Practice as a team member" sub="Their screens, on your phone. Nothing is saved" to="/practice" />}
          </List>
        </Card>
      </div>
    </Page>
  );
}

function Arrivals() {
  const today = todayISO();
  const people = usePeople();
  const q = useTeamTimes(today, today);
  const late = (q.data ?? []).some((r) => r.late_minutes != null);
  const rows = [...(q.data ?? [])].sort((a, b) => a.check_in_at.localeCompare(b.check_in_at));
  return (
    <Card>
      <Head title="Times today" side="All days" to="/attendance?tab=team" />
      {q.isLoading ? (
        <Waiting rows={3} />
      ) : !rows.length ? (
        <p>Nobody has checked in yet today.</p>
      ) : (
        <table className="nx-table">
          <thead>
            <tr><th scope="col">Name</th><th scope="col">In</th><th scope="col">Out</th>{late && <th scope="col">Late</th>}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.user_id}>
                <th scope="row">{people.get(r.user_id)?.short_name ?? "Someone"}</th>
                <td>{fmtTime12(r.check_in_at)}</td>
                <td>{r.check_out_at ? fmtTime12(r.check_out_at) : "In"}</td>
                {late && <td className={(r.late_minutes ?? 0) > 0 ? "nx-bad" : undefined}>{r.late_minutes == null ? "" : r.late_minutes > 0 ? fmtMinutes(r.late_minutes) : "On time"}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function Everyone() {
  const today = todayISO();
  const people = usePeople();
  const open = useTasks({ openOnly: true });
  const load = useMemo(() => {
    const m = new Map<string, { open: number; late: number }>();
    for (const t of open.data ?? [])
      for (const id of peopleOn(t)) {
        const c = m.get(id) ?? { open: 0, late: 0 };
        c.open++;
        if (isLate(t, today)) c.late++;
        m.set(id, c);
      }
    return m;
  }, [open.data, today]);
  return (
    <Card>
      <Head title="Everyone" />
      {people.loading ? (
        <Waiting rows={4} />
      ) : (
        <List>
          {people.active.map((p) => {
            const c = load.get(p.id);
            return (
              <Link key={p.id} className="nx-row line" to={`/people/${p.id}`}>
                <Face person={p} />
                <span className="nx-g">
                  <b>{p.full_name}</b>
                  <small>{p.title}</small>
                </span>
                <span className="side nx-n" style={{ textAlign: "end" }}>
                  {p.assignable === false ? null : <>{c?.open ?? 0} open{c?.late ? <><br /><span className="nx-bad">{c.late} late</span></> : null}</>}
                </span>
              </Link>
            );
          })}
        </List>
      )}
    </Card>
  );
}
