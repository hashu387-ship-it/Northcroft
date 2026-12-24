// The programme: every EI with its window, how far it is and today, on one scale, like the programme on
// a site office wall. By project or by date, yours or the whole team's. Tap one to move it or plan it.
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { usePeople } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { useProjectTeams } from "@/lib/projectTeam";
import { errorMessage } from "@/lib/supabase";
import { todayISO } from "@/lib/time";
import { Mark } from "./icons";
import { shortDay, type Axis } from "./target";
import { Lane, PaceChip, Scale, byWords, programmeAxis, useEiSheet } from "./targets";
import { Card, Page, Seg, Status, Waiting } from "./ui";
import { useTargets, type Target } from "./useTargets";
import { count } from "./words";

type Who = "mine" | "team";
type By = "project" | "date";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function Programme() {
  const me = useMe();
  const go = useNavigate();
  const today = todayISO();
  const [params, setParams] = useSearchParams();
  const has = me.assignable !== false;
  const who: Who = has && params.get("who") !== "team" ? "mine" : "team";
  const by: By = params.get("by") === "date" ? "date" : "project";
  const q = useTargets();
  const s = useEiSheet(q.list);
  const [asked, setAsked] = useState(false);
  // A link to one EI opens it once.
  const link = params.get("ei");
  if (link && !asked && !q.loading) {
    setAsked(true);
    s.open({ id: link });
  }
  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    p.delete("ei");
    setParams(p, { replace: true });
  };
  const list = q.list.filter((t) => t.kind !== "free" && (who === "team" || t.mine));
  const free = q.list.filter((t) => t.kind === "free" && (who === "team" || t.mine || t.plans));
  const axis = useMemo(() => programmeAxis(q.list, today), [q.list, today]);
  const groups = useMemo(() => {
    const m = new Map<string, Target[]>();
    for (const t of list) {
      const k = by === "project" ? t.project?.name ?? "Other" : t.late ? "Late" : t.due ? t.due.slice(0, 7) : "No date";
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    const out = [...m];
    return by === "project" ? out.sort((a, b) => a[0].localeCompare(b[0])) : out;
  }, [list, by]);
  const late = list.filter((t) => t.late).length;
  const behind = list.filter((t) => t.told && (t.pace.state === "behind" || t.pace.state === "quiet")).length;
  const back = () => (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? go(-1) : go("/work"));
  return (
    <Page plain title="Programme" sub="Every EI with its date" back={back}>
      <div className="nx-bar2">
        {has && <Seg<Who> label="Whose targets" value={who} options={[{ value: "mine", label: "Mine" }, { value: "team", label: "Team" }]} onChange={(v) => set("who", v === "team" ? v : null)} />}
        <Seg<By> label="Sorted by" value={by} options={[{ value: "project", label: "Project" }, { value: "date", label: "Date" }]} onChange={(v) => set("by", v === "date" ? v : null)} />
      </div>
      {q.loading ? (
        <Card><Waiting rows={4} /></Card>
      ) : q.error ? (
        <Card><p className="nx-err" role="alert">{errorMessage(q.error)}</p></Card>
      ) : (
        <>
          <p className="nx-say1">
            {list.length ? count(list.length, "EI") : "Nothing planned"}
            {late ? `, ${late} late` : list.length ? ", nothing late" : ""}
            {behind ? `, ${behind} behind or without progress` : ""}
          </p>
          <div className="nx-cols two">
            {groups.map(([k, ts]) => <Group key={k} name={k} by={by} list={ts} axis={axis} today={today} onOpen={s.open} />)}
            {free.length > 0 && (
              <Card>
                <div className="nx-hd"><h2>Without a date</h2><Status>{free.length}</Status></div>
                <div className="nx-list">
                  {free.map((t) => (
                    <button key={t.id} type="button" className="nx-row nx-prog" onClick={() => s.open(t)}>
                      <span className="nx-hd"><b>{t.ref} {t.subject}</b></span>
                      <small>{t.project?.name}, {t.plans ? "tap to set its date and people" : "no date yet"}</small>
                    </button>
                  ))}
                </div>
              </Card>
            )}
            {list.some((t) => t.kind === "work") && (
              <Card label="What the lines mean">
                <ul className="nx-legend">
                  <li><i className="nx-lg-done" /> Done</li>
                  <li><i className="nx-lg-left" /> Still to do</li>
                  <li><i className="nx-lg-send" /> Day to submit</li>
                  <li><i className="nx-lg-now" /> Today</li>
                </ul>
                <p>Each team's EIs follow one another, so a bar starts when the one before it is due.</p>
              </Card>
            )}
          </div>
        </>
      )}
      {s.sheet()}
    </Page>
  );
}

function Group({ name, by, list, axis, today, onOpen }: { name: string; by: By; list: Target[]; axis: Axis; today: string; onOpen: (t: Target) => void }) {
  const people = usePeople();
  const teams = useProjectTeams();
  const project = by === "project" ? list[0].project : undefined;
  const leader = people.get(teams.leader(project?.id))?.short_name;
  const title = by === "project" || !/^\d/.test(name) ? name : `${MONTHS[+name.slice(5, 7) - 1]} ${name.slice(0, 4)}`;
  const next = list.find((t) => !t.late && t.due);
  return (
    <Card label={title}>
      <div className="nx-r">
        {project && <Mark name={project.name} colour={project.color} />}
        <div className="nx-g">
          <h2>{title}</h2>
          <p>{count(list.length, "EI")}{leader ? `, led by ${leader}` : ""}{by === "project" && next?.due ? `. Next ${shortDay(next.due)}` : ""}</p>
        </div>
      </div>
      <div>
        <Scale axis={axis} today={today} />
        <div className="nx-list">
          {list.map((t, i) => (
            <button key={t.id} type="button" className="nx-row nx-prog" onClick={() => onOpen(t)} aria-label={`${t.ref} ${t.subject}, ${byWords(t)}${t.kind === "work" ? `, ${t.progress}%` : ""}`}>
              <span className="nx-hd">
                <b>{t.ref} <span>{t.subject}</span></b>
                {t.kind === "work" && <b className="nx-n">{t.progress}%</b>}
              </span>
              <Lane t={t} axis={axis} today={today} i={i} />
              <span className="nx-foot">
                <small className={t.late ? "nx-bad" : undefined}>{by === "date" && t.project ? `${t.project.name}, ` : ""}{byWords(t)}</small>
                <PaceChip t={t} />
              </span>
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}
