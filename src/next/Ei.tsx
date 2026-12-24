// An EI's own page: how far it is, its date, amount and people, its folders and links, its group chat and
// everything that has happened to it. Opened by tapping the EI anywhere.
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useInvalidate, usePeople } from "@/lib/api";
import { useAuth, useMe } from "@/lib/auth";
import { useChats } from "@/lib/chats";
import { addDriveLinks, checkDriveLink, looksLikeDriveLink, useDriveLinks, type DriveLink, type LinkInfo } from "@/lib/drivelinks";
import { checkOtherLink, linkMeta, normalizeUrl } from "@/lib/links";
import { useProjectTeams } from "@/lib/projectTeam";
import { errorMessage, supabase } from "@/lib/supabase";
import { dateOf, fmtDate, todayISO } from "@/lib/time";
import { lastSent, voBucket, voStatusText } from "@/lib/volog";
import { PLACE, sentGroups, type Place } from "./ei";
import { EiFolder, SendSheet } from "./EiFiles";
import { amountText } from "./figures";
import { Icon, Mark, Tile } from "./icons";
import { dayWords } from "./target";
import { PaceChip, byWords, colourOf } from "./targets";
import { Bar, Btn, Card, Face, Head, List, Page, Row, Sheet, Status, Waiting, say, useDoing } from "./ui";
import { eiPath, useDriveFolders, useEi, useEiChat, useEiHistory, type Ei } from "./useEi";
import type { Target } from "./useTargets";
import { STAGE } from "./Vos";
import { count, dueWords, sinceWords } from "./words";

export default function EiPage() {
  const { id = "", place } = useParams();
  return <Inside key={id} id={id} place={place} />;
}

function Inside({ id, place }: { id: string; place?: string }) {
  const go = useNavigate();
  const ei = useEi(id);
  useDriveFolders(id);
  const back = () => (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? go(-1) : go(place ? eiPath(id) : "/vo-log"));
  if (!ei.vo) {
    return (
      <Page plain title={ei.loading ? "" : "EI"} back={back}>
        <Card>{ei.loading ? <Waiting rows={4} /> : <p className={ei.error ? "nx-err" : undefined}>{ei.error ? errorMessage(ei.error) : "This EI is no longer in the log."}</p>}</Card>
      </Page>
    );
  }
  if (place && !(place in PLACE)) return <Navigate to={eiPath(id)} replace />;
  if (place) return <EiFolder ei={ei} place={place as Place} back={back} />;
  return (
    <Page plain title={ei.ref} sub={ei.project?.name} back={back}>
      <div className="nx-cols two">
        <Standing ei={ei} />
        <Files ei={ei} />
        <Chat ei={ei} />
        <History ei={ei} />
      </div>
    </Page>
  );
}

/* ---------------------------------------------------------------- where it stands */

function Standing({ ei }: { ei: Ei }) {
  const { canAssign } = useAuth();
  const [sending, setSending] = useState(false);
  const go = useNavigate();
  const { t, vo } = ei;
  const work = t?.kind === "work" ? t : null;
  const canMove = !!work && (work.mine || work.plans) && !work.task?.tracked && (work.task?.status === "todo" || work.task?.status === "in_progress") && work.task?.hold !== "on";
  const sent = lastSent(vo!);
  const toSend = !ei.submitted && ei.sub?.status === "open";
  // The log's own words, when they say more than the stage does.
  const log = voStatusText(vo!);
  const more = log === STAGE[ei.stage!].label || /^(under preparation with nc team|ready for submission|submitted)$/i.test(log) ? "" : log;
  return (
    <Card label="Where it stands">
      <div className="nx-r">
        {ei.project && <Mark name={ei.project.name} colour={ei.project.color} />}
        <h2 className="nx-g nx-h2">{ei.subject}</h2>
      </div>
      {work && !ei.submitted && (canMove ? <Mover t={work} /> : <Still t={work} />)}
      {work && ei.submitted && <PaceChip t={work} />}
      <dl className="nx-facts">
        <div><dt>Stage</dt><dd><i style={{ ["--c" as string]: STAGE[ei.stage!].colour }} />{STAGE[ei.stage!].label}{more && <small>{more}</small>}</dd></div>
        {ei.submitted ? <div><dt>Sent</dt><dd>{sent ? fmtDate(sent, { day: "numeric", month: "short", year: "numeric" }) : "No date in the log"}</dd></div>
          : <div><dt>{t?.kind === "send" ? "Submit by" : "Due"}</dt><dd className={t?.late ? "nx-bad" : undefined}>{t?.due ? dayWords(t.due) : "No date yet"}{t?.late && <small>{dueWords(t.due, todayISO())}</small>}</dd></div>}
        <div><dt>{ei.amount == null || !ei.estimated ? "Amount" : "Estimate"}</dt><dd className="nx-n">{ei.amount == null ? "Not yet" : <>SAR {amountText(ei.amount)}</>}</dd></div>
      </dl>
      {ei.people.length > 0 && (
        <div className="nx-r" style={{ flexWrap: "wrap", gap: "8px 14px" }}>
          {ei.people.map((p) => (
            <span key={p.id} className="nx-r" style={{ gap: 7 }}>
              <Face person={p} size={30} /> <b style={{ fontWeight: 500 }}>{p.short_name}</b>
            </span>
          ))}
        </div>
      )}
      {toSend && ei.edits && <Btn wide icon="check" onClick={() => setSending(true)}>It was submitted today</Btn>}
      {t?.kind === "free" && !ei.plans && <p>{ei.leader} sets its date.</p>}
      {t && ei.plans && <Plan t={t} next={ei.next} />}
      <List>
        {ei.task && <Row title="Its task" sub={ei.task.status === "done" ? "Finished" : "Steps, notes and handing it in"} to={`/tasks/${ei.task.id}`} />}
        {ei.sub && (ei.edits || canAssign) && <Row title="Its submission" sub={ei.sub.status === "sent" ? "Sent. Open it again there if it didn't go in" : "Files and notes"} to={`/submissions?id=${ei.sub.id}`} />}
        <Row title="Entry in the VO log" sub="Dates, amounts and ECJV's replies" to={`/vo-log/full?vo=${ei.id}&from=ei`} />
      </List>
      <SendSheet open={sending} onClose={() => setSending(false)} ei={ei} onDone={() => setSending(false)} onWorking={() => go(eiPath(ei.id, "work"))} />
    </Card>
  );
}

/** Where it stands, for someone who can't move it. */
function Still({ t }: { t: Target }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="nx-hd">
        <div className="nx-big">{t.progress}%</div>
        <PaceChip t={t} />
      </div>
      <Bar label={t.ref} value={t.progress} colour={colourOf(t)} />
      <p>{t.due ? `Due ${dayWords(t.due)}` : "No date yet"}</p>
    </div>
  );
}

const HAND_IN = "To hand it in, open the task or send your update when you check out.";
function Mover({ t }: { t: Target }) {
  const invalidate = useInvalidate();
  const today = todayISO();
  const [at, setAt] = useState(t.progress);
  const { busy, error, run } = useDoing();
  useEffect(() => setAt(t.progress), [t.progress]);
  const move = async (to: number) => {
    const { error: e } = await supabase.rpc("move_target", { p_task: t.task!.id, p_progress: to });
    if (e) throw e;
    await invalidate("tasks", "activity");
  };
  const save = () =>
    run("move", async () => {
      const was = t.progress;
      await move(at);
      say(`${t.ref} is at ${at}%`, { undo: () => void move(was).catch((e) => say(errorMessage(e), { bad: true })) });
    }, errorMessage);
  const mark = t.pace.week > 0 && t.pace.state !== "late";
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="nx-hd">
        <div className="nx-big" aria-live="polite">{at}%</div>
        <PaceChip t={t} />
      </div>
      <span className="nx-goal thumb">
        <input className="nx-range" type="range" min={0} max={95} step={5} value={at} aria-label={`How far is ${t.ref}`} aria-valuetext={`${at} percent`} style={{ ["--p" as string]: `${(at / 95) * 100}%` }} onChange={(e) => setAt(Number(e.target.value))} />
        {mark && <u style={{ left: `calc(21px + (100% - 42px) * ${Math.min(95, t.pace.week) / 95})` }} />}
      </span>
      <p>
        {t.due ? `${dueWords(t.due, today).replace(/^d/, "D")}` : "No date yet"}.{mark ? ` The mark is where it should be by the end of this week, near ${t.pace.week}%.` : ""}{at >= 95 ? ` ${HAND_IN}` : ""}
      </p>
      {error && <p className="nx-err" role="alert">{error}</p>}
      {at !== t.progress && <Btn wide busy={!!busy} icon="check" onClick={() => void save()}>Save {at}%</Btn>}
    </div>
  );
}

/** For whoever plans the project: the date and the people. Closed until asked for. */
function Plan({ t, next }: { t: Target; next: Target | null }) {
  const invalidate = useInvalidate();
  const people = usePeople();
  const teams = useProjectTeams();
  const { canAssign } = useAuth();
  const today = todayISO();
  const free = t.kind === "free";
  const send = t.kind === "send" || (free && voBucket(t.vo) === "completed");
  const team = teams.team(t.vo.project_id);
  const start = t.people.length ? t.people : team;
  const [open, setOpen] = useState(free);
  const [due, setDue] = useState(t.due ?? "");
  const [who, setWho] = useState(start);
  const { busy, error, setError, run } = useDoing();
  // Someone else's change, or this one once saved.
  useEffect(() => (setDue(t.due ?? ""), setWho(start)), [t.due, start.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = people.active.filter((p) => team.includes(p.id) || start.includes(p.id) || (canAssign && p.assignable !== false && !p.attendance_exempt));
  const changed = due !== (t.due ?? "") || [...who].sort().join() !== [...t.people].sort().join();
  const weekend = due && [5, 6].includes(new Date(`${due}T12:00:00Z`).getUTCDay());
  const save = () =>
    run("plan", async () => {
      const { error: e } = await supabase.rpc("plan_vo", { p_variation: t.id, p_due: due || null, p_people: who, p_title: t.subject });
      if (e) throw e;
      await invalidate("tasks", "submissions", "variations", "activity");
      setOpen(false);
      say(`${t.ref} is ${send ? "to be submitted" : "due"} by ${dayWords(due)}. ${who.length === 1 ? "They have" : "The team has"} been told`);
    }, errorMessage);
  if (!open) return <Btn quiet wide icon="cal" onClick={() => setOpen(true)}>Change the date or people</Btn>;
  return (
    <div className="nx-well" style={{ display: "grid", gap: 12, padding: 16 }}>
      <label style={{ display: "grid", gap: 7 }}>
        <b>{send ? "Submit by" : "Due on"}</b>
        <input type="date" value={due} min={t.due && t.due < today ? undefined : today} onChange={(e) => (setError(null), setDue(e.target.value))} />
        {due && (weekend ? <small className="nx-wait-t">{fmtDate(due, { weekday: "long", day: "numeric", month: "long" })}, a weekend</small> : <small>{fmtDate(due, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</small>)}
        {next && <small>The same people's next one is {next.ref}, {byWords(next)}.</small>}
      </label>
      <div role="group" aria-label="Who is on it" style={{ display: "grid", gap: 7 }}>
        <b>Who is on it</b>
        <div className="nx-picks">
          {from.map((p) => {
            const on = who.includes(p.id);
            return (
              <button key={p.id} type="button" aria-pressed={on} onClick={() => (setError(null), setWho(on ? who.filter((x) => x !== p.id) : [...who, p.id]))}>
                <Face person={p} size={28} />
                {p.short_name}
                {on && <Icon n="check" />}
              </button>
            );
          })}
        </div>
      </div>
      {error && <p className="nx-err" role="alert">{error}</p>}
      <div className="nx-btns">
        {!free && <Btn quiet grow onClick={() => (setOpen(false), setDue(t.due ?? ""), setWho(start))}>Cancel</Btn>}
        <Btn grow busy={!!busy} disabled={!due || !who.length || !changed} onClick={() => void save()}>Save the plan</Btn>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- folders and links */

const LOOK = { docs: ["paper", "ei"], work: ["folder", "task"], sent: ["sub", "good"] } as const;
function Files({ ei }: { ei: Ei }) {
  const f = ei.folders;
  const latest = sentGroups(ei.vo?.submissions, f.sent)[0];
  const words = (p: Place) => {
    const n = p === "work" ? f.work.length + f.other.length : p === "docs" ? f.docs.length : f.sent.length;
    if (p === "sent" && !n) return ei.submitted ? "Nobody has chosen what was sent yet" : "Filled when it's submitted";
    if (!n) return PLACE[p].about;
    const last = p === "docs" ? f.docs[0] : p === "work" ? [...f.work, ...f.other].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] : null;
    return `${count(n, "file")}${last ? `, last one ${sinceWords(last.created_at)}` : latest?.sent ? `, sent ${dayWords(latest.sent)}` : ""}`;
  };
  return (
    <Card>
      <Head title="Files" />
      <List>
        {(Object.keys(PLACE) as Place[]).map((p) => (
          <Row key={p} lead={<Tile n={LOOK[p][0]} tone={LOOK[p][1]} />} title={PLACE[p].name} sub={ei.filesLoading ? "Looking" : words(p)} to={eiPath(ei.id, p)} />
        ))}
      </List>
      <Links ei={ei} />
    </Card>
  );
}

function Links({ ei }: { ei: Ei }) {
  const me = useMe();
  const people = usePeople();
  const invalidate = useInvalidate();
  const [adding, setAdding] = useState(false);
  const [off, setOff] = useState<DriveLink | null>(null);
  const { busy, error, run } = useDoing();
  const list = useDriveLinks({ variationId: ei.id }).data ?? [];
  const put = async (l: DriveLink, on: boolean) => {
    const { error: e } = await supabase.from("drive_links").update({ removed_at: on ? null : new Date().toISOString() }).eq("id", l.id);
    if (e) throw e;
    await invalidate("drive_links");
  };
  return (
    <>
      {list.length > 0 && (
        <div>
          <h3 className="nx-part">Links</h3>
          <div className="nx-list">
            {list.map((l) => (
              <div key={l.id} className="nx-frow">
                <a className="nx-row line" href={l.url} target="_blank" rel="noopener noreferrer">
                  <Tile n="link" tone="cyan" />
                  <span className="nx-g">
                    <b>{l.title}</b>
                    <small>{l.provider === "google" || !l.provider ? "Google Drive" : linkMeta(l)}, {people.get(l.added_by)?.short_name ?? "someone"}, {sinceWords(l.created_at)}</small>
                  </span>
                </a>
                {(l.added_by === me.id || ei.plans) && <button type="button" className="nx-more" aria-label={`Take off ${l.title}`} onClick={() => setOff(l)}><Icon n="more" /></button>}
              </div>
            ))}
          </div>
        </div>
      )}
      {ei.edits && <Btn quiet wide icon="link" onClick={() => setAdding(true)}>Add a OneDrive link</Btn>}
      <AddLink open={adding} onClose={() => setAdding(false)} ei={ei} />
      <Sheet open={!!off} onClose={() => setOff(null)} title={off?.title ?? ""}>
        <p>This takes the link off the EI. What it opens isn't touched.</p>
        {error && <p className="nx-err" role="alert">{error}</p>}
        <Btn quiet wide icon="bin" busy={!!busy} onClick={() => void run("off", async () => {
          const l = off!;
          await put(l, false);
          setOff(null);
          say("Link taken off", { undo: () => void put(l, true).catch((e) => say(errorMessage(e), { bad: true })) });
        }, errorMessage)}>Take the link off</Btn>
      </Sheet>
    </>
  );
}

/** Paste a link, give it a name. OneDrive first; Google Drive, SharePoint and others work too. */
function AddLink({ open, onClose, ei }: { open: boolean; onClose: () => void; ei: Ei }) {
  const invalidate = useInvalidate();
  const [url, setUrl] = useState("");
  const [found, setFound] = useState<LinkInfo | null>(null);
  const [name, setName] = useState("");
  const { busy, error, setError, run } = useDoing();
  useEffect(() => {
    if (open) (setUrl(""), setFound(null), setName(""), setError(null));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const check = (text: string) =>
    run("check", async () => {
      const link = normalizeUrl(text);
      if (!link) throw new Error("That isn't a whole link. Copy it again: it starts with https://");
      const info = looksLikeDriveLink(link) ? await checkDriveLink(link) : await checkOtherLink(link);
      setUrl(link);
      setFound(info);
      setName(info.title);
    }, errorMessage);
  const add = () =>
    run("add", async () => {
      await addDriveLinks([{ ...found!, title: name.trim().slice(0, 200) || found!.title, url }], { variationId: ei.id, projectId: ei.vo!.project_id });
      await invalidate("drive_links");
      onClose();
      say("Link added");
    }, errorMessage);
  return (
    <Sheet open={open} onClose={onClose} title="Add a link">
      <label style={{ display: "grid", gap: 7 }}>
        <b>Link</b>
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Paste the OneDrive link"
          value={url}
          onChange={(e) => (setUrl(e.target.value), setFound(null), setError(null))}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (text) window.setTimeout(() => void check(text), 0);
          }}
          onKeyDown={(e) => e.key === "Enter" && void check(url)}
        />
        <small>In OneDrive: Share, then Copy link. The team opens it with their own access.</small>
      </label>
      {found && (
        <label style={{ display: "grid", gap: 7 }}>
          <b>Name</b>
          <input type="text" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      {error && <p className="nx-err" role="alert">{error}</p>}
      {found ? <Btn wide icon="link" busy={!!busy} onClick={() => void add()}>Add the link</Btn> : <Btn wide busy={!!busy} disabled={!url.trim()} onClick={() => void check(url)}>Check the link</Btn>}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- the group chat */

function Chat({ ei }: { ei: Ei }) {
  const me = useMe();
  const people = usePeople();
  const go = useNavigate();
  const { busy, error, run } = useDoing();
  const inIt = ei.chatWith.includes(me.id);
  const chat = useEiChat(ei.id).data ?? null;
  const item = useChats(me.id, people).items.find((c) => !!chat && c.conversation_id === chat.id);
  const who = ei.chatWith.filter((x) => x !== me.id).map((x) => people.get(x)).filter((p) => !!p);
  const names = who.map((p) => p.short_name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "";
  const open = () =>
    run("chat", async () => {
      const { data, error: e } = await supabase.rpc("ei_chat", { p_variation: ei.id });
      if (e) throw e;
      go(`/chats/${data as string}`);
    }, errorMessage);
  return (
    <Card>
      <div className="nx-hd">
        <h2>Group chat</h2>
        {!!item?.unread && <Status kind="wait" icon="chat">{item.unread} new</Status>}
      </div>
      <p>{inIt ? `You, ${list}. When the people on the EI change, so does the chat.` : `For the people on the EI: ${list}.`}</p>
      {error && <p className="nx-err" role="alert">{error}</p>}
      {inIt && <Btn quiet={!item?.unread} wide icon="chat" busy={!!busy} onClick={() => void open()}>{item ? "Open the chat" : "Start the chat"}</Btn>}
    </Card>
  );
}

/* ---------------------------------------------------------------- history */

function History({ ei }: { ei: Ei }) {
  const people = usePeople();
  const h = useEiHistory(ei);
  const [all, setAll] = useState(false);
  const shown = all ? h.list : h.list.slice(0, 6);
  const when = (ts: string) => (Date.now() - Date.parse(ts) < 86_400_000 && !/T09:00:00Z$/.test(ts) ? sinceWords(ts) : dayWords(dateOf(ts)));
  return (
    <Card>
      <Head title="History" />
      {h.loading ? <Waiting rows={3} /> : !shown.length ? <p>Nothing yet.</p> : (
        <ol className="nx-hist">
          {shown.map((x) => {
            const p = people.get(x.who);
            return (
              <li key={x.id}>
                {p ? <Face person={p} size={30} /> : <span className="nx-hist-i"><Icon n="sub" /></span>}
                <span className="nx-g">{x.who ? <><b>{p?.short_name ?? "Someone"}</b> {x.text}</> : x.text}<small>{when(x.at)}</small></span>
              </li>
            );
          })}
        </ol>
      )}
      {h.list.length > shown.length && <Btn quiet wide onClick={() => setAll(true)}>Show all {h.list.length}</Btn>}
    </Card>
  );
}
