// Calls: recent voice and video calls, one to one and group, with Call back, New call, Join (a
// group call still going on) and the notes of each call. /call/:id (from a "Saheeb is calling"
// notification) opens the ringing call, then shows this list.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Copy, ListChecks, NotebookPen, PhoneCall, PhoneIncoming, PhoneMissed, PhoneOutgoing, Plus, Video } from "lucide-react";
import { usePeople } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { nameList } from "@/lib/people";
import { errorMessage, supabase } from "@/lib/supabase";
import { fmtDate, fmtTime12, todayISO, dateOf } from "@/lib/time";
import { useOpenFromLink } from "@/lib/useOpenFromLink";
import { PageHead } from "@/components/PageHead";
import { Sheet } from "@/components/Sheet";
import { TaskForm, type TaskDefaults } from "@/components/TaskForm";
import { Avatar, AvatarStack, Empty, Loading, Spinner, useToast } from "@/components/ui";
import { calls, VIDEO_MAX, type CallSnapshot } from "@/calls/engine";
import { clock, PeoplePicker, useCall, useCallOptions, useStartCall } from "@/calls/CallScreen";
import "@/styles/calls.css";

type NotesStatus = "recording" | "processing" | "ready" | "failed";
interface RecentCall extends CallSnapshot {
  notes: NotesStatus | null;
  typed: boolean;
}
interface CallNotesRow {
  call_id: string;
  status: NotesStatus;
  seconds: number | null;
  language: string | null;
  summary: string | null;
  decisions: string[];
  actions: { text: string; owner?: string | null; owner_id?: string | null }[];
  transcript: { t: number; who: string | null; text: string }[];
  error: string | null;
}

function length(c: CallSnapshot["call"]) {
  if (!c.answered_at || !c.ended_at) return null;
  const s = Math.max(0, Math.round((Date.parse(c.ended_at) - Date.parse(c.answered_at)) / 1000));
  const m = Math.floor(s / 60);
  return m >= 10 ? `${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}
const live = (c: CallSnapshot["call"]) => c.status === "ringing" || c.status === "answered";
const when = (iso: string) => {
  const day = dateOf(iso);
  return day === todayISO() ? fmtTime12(iso) : `${fmtDate(day)}, ${fmtTime12(iso)}`;
};

export default function Calls() {
  const me = useMe();
  const people = usePeople();
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const startCall = useStartCall();
  const toast = useToast();
  const state = useCall();
  const [picking, setPicking] = useState(false);
  const [notesFor, setNotesFor] = useState<RecentCall | null>(null);
  useOpenFromLink("1", () => setPicking(true));

  // Opened from the notification: show the call if it's still ringing.
  useEffect(() => {
    if (!id) return;
    void calls.openFromLink(id).finally(() => navigate("/calls", { replace: true }));
  }, [id, navigate]);
  // "Missed call" notifications link here with the call's id; nothing more to do with it.
  useEffect(() => {
    if (!params.has("missed")) return;
    const next = new URLSearchParams(params);
    next.delete("missed");
    setParams(next, { replace: true });
  }, [params, setParams]);

  const qc = useQueryClient();
  // A call just started, connected or ended: the list has changed.
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ["calls", me.id] });
  }, [qc, me.id, state.phase, state.call?.id]);

  const list = useQuery({
    queryKey: ["calls", me.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("calls_recent", { p_limit: 60 });
      if (error) throw error;
      return (data ?? []) as RecentCall[];
    },
    // A write-up in progress, or a group call still going: keep the list fresh.
    refetchInterval: (q) => ((q.state.data ?? []).some((c) => c.notes === "processing" || c.notes === "recording" || live(c.call)) ? 5000 : false),
  });

  return (
    <div className="page">
      <PageHead
        title="Calls"
        help="Voice and video calls in Northcroft, with one person or a group. Notes taken during a call are kept with it."
        actions={
          <button type="button" className="btn primary" onClick={() => setPicking(true)}>
            <Plus /> New call
          </button>
        }
      />
      <div className="glass card">
        {list.isLoading ? (
          <Loading />
        ) : list.isError ? (
          <Empty icon={<PhoneCall />} title="Calls aren't switched on yet">
            The calls list appears once the calls update is added to the database.
          </Empty>
        ) : !list.data?.length ? (
          <Empty icon={<PhoneCall />} title="No calls yet">
            Calls you make and receive show up here. Tap New call to start one.
          </Empty>
        ) : (
          <div className="list">
            {list.data.map((c) => {
              const call = c.call;
              const out = call.caller_id === me.id;
              const mine = c.people.find((p) => p.user_id === me.id);
              const others = c.people.filter((p) => p.user_id !== me.id).map((p) => people.get(p.user_id));
              const reachable = others.filter((p) => p?.active).map((p) => p!.id);
              const group = others.length > 1;
              const going = live(call);
              const onIt = going && state.call?.id === call.id && state.phase !== "ended";
              const missed = !going && mine?.state === "missed";
              const Icon = missed ? PhoneMissed : out ? PhoneOutgoing : PhoneIncoming;
              const what = going
                ? onIt
                  ? "You're on this call"
                  : "Going on now"
                : missed
                  ? "Missed"
                  : mine?.state === "declined"
                    ? "You declined"
                    : mine?.state === "busy"
                      ? "You were on another call"
                      : call.answered_at
                        ? (length(call) ?? (out ? "Outgoing" : "Incoming"))
                        : out
                          ? call.status === "declined"
                            ? "Declined"
                            : call.status === "busy"
                              ? "Busy"
                              : "No answer"
                          : "Missed";
              const title = others.length ? nameList(others.map((p) => p?.short_name ?? "Former team member")) : "Former team member";
              return (
                <div key={call.id} className="list-item call-row">
                  <div className="call-who">{group ? <AvatarStack people={others} size={24} max={2} /> : <Avatar person={others[0]} size={40} />}</div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className={clsx("bold ellipsis", missed && "danger-text")}>{title}</div>
                    <div className="small muted">
                      <span className={clsx("call-dir", missed && "missed", going && "call-live")}>
                        {call.video ? <Video size={14} /> : <Icon size={14} />} {group ? "Group · " : ""}
                        {what}
                      </span>
                      {" · "}
                      {when(call.created_at)}
                    </div>
                  </div>
                  <div className="call-acts">
                    {(c.notes || c.typed) && (
                      <button type="button" className="btn small" onClick={() => setNotesFor(c)} aria-label={`Notes of the call with ${title}`}>
                        <NotebookPen /> <span>Notes</span>
                      </button>
                    )}
                    {going && !onIt ? (
                      <button type="button" className="btn small primary" onClick={() => void calls.joinCall(call.id).catch((e) => toast(errorMessage(e), "error"))} aria-label={`Join the call with ${title}`}>
                        <PhoneCall /> <span>Join</span>
                      </button>
                    ) : (
                      !going &&
                      reachable.length > 0 && (
                        <>
                          {reachable.length < VIDEO_MAX && (
                            <button type="button" className="btn small" onClick={() => void startCall(reachable, { video: true, conversationId: call.conversation_id })} aria-label={`Video call ${title}`}>
                              <Video /> <span>Video</span>
                            </button>
                          )}
                          <button type="button" className="btn small" onClick={() => void startCall(reachable, { conversationId: call.conversation_id })} aria-label={`Call ${title}`}>
                            <PhoneCall /> <span>Call</span>
                          </button>
                        </>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <NewCall open={picking} onClose={() => setPicking(false)} />
      {notesFor && <CallNotes call={notesFor} onClose={() => setNotesFor(null)} />}
    </div>
  );
}

/** Pick one person or several, then Voice or Video. */
function NewCall({ open, onClose }: { open: boolean; onClose: () => void }) {
  const options = useCallOptions();
  const startCall = useStartCall();
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    if (open) setPicked([]);
  }, [open]);
  const go = (video: boolean) => {
    onClose();
    void startCall(picked, { video });
  };
  const tooManyForVideo = picked.length >= VIDEO_MAX;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New call"
      footer={
        <div className="call-new-kind">
          <button type="button" className="btn large" disabled={!picked.length || tooManyForVideo} onClick={() => go(true)}>
            <Video /> Video
          </button>
          <button type="button" className="btn primary large" disabled={!picked.length} onClick={() => go(false)}>
            <PhoneCall /> Voice
          </button>
        </div>
      }
    >
      <p className="muted small" style={{ margin: "0 0 8px" }}>
        {picked.length > 1 ? `Group call with ${picked.length} people.` : "Pick one person, or several for a group call."}
        {tooManyForVideo ? ` Video works with up to ${VIDEO_MAX} people on a call, so this one is voice.` : ""}
      </p>
      <PeoplePicker options={options} picked={picked} onToggle={(id) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))} />
    </Sheet>
  );
}

/** The notes of one call: the automatic write-up, and what people typed. */
function CallNotes({ call, onClose }: { call: RecentCall; onClose: () => void }) {
  const me = useMe();
  const people = usePeople();
  const toast = useToast();
  const qc = useQueryClient();
  const id = call.call.id;
  const [task, setTask] = useState<TaskDefaults | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const saved = useRef("");

  const q = useQuery({
    queryKey: ["call-notes", id],
    queryFn: async () => {
      const [n, p] = await Promise.all([
        supabase.from("call_notes").select("*").eq("call_id", id).maybeSingle<CallNotesRow>(),
        supabase.from("call_participants").select("user_id, notes").eq("call_id", id),
      ]);
      if (n.error) throw n.error;
      if (p.error) throw p.error;
      return { notes: n.data, typed: (p.data ?? []) as { user_id: string; notes: string | null }[] };
    },
    refetchInterval: (query) => {
      const st = query.state.data?.notes?.status;
      return st === "processing" || st === "recording" ? 4000 : false;
    },
  });
  const notes = q.data?.notes ?? null;
  const typed = q.data?.typed ?? [];
  const theirs = typed.filter((t) => t.user_id !== me.id && t.notes?.trim());

  useEffect(() => {
    if (mine !== null || !q.data) return;
    const t = typed.find((x) => x.user_id === me.id)?.notes ?? "";
    saved.current = t;
    setMine(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);

  async function saveMine() {
    if (mine === null || mine === saved.current) return;
    try {
      await calls.saveNote(id, mine);
      saved.current = mine;
      void qc.invalidateQueries({ queryKey: ["calls"] });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  }

  async function again() {
    const { error } = await supabase.functions.invoke("call-notes", { body: { action: "finish", call_id: id } });
    if (error) toast("The write-up couldn't be started. Try again in a minute.", "error");
    void q.refetch();
  }

  const names = nameList(call.people.filter((p) => p.user_id !== me.id).map((p) => people.get(p.user_id)?.short_name ?? "Former team member"));
  const heading = `Call with ${names}, ${when(call.call.created_at)}`;
  const text = useMemo(() => {
    const out = [heading];
    if (notes?.summary) out.push("", "Summary", notes.summary);
    if (notes?.decisions?.length) out.push("", "Decisions", ...notes.decisions.map((d) => `- ${d}`));
    if (notes?.actions?.length) out.push("", "Actions", ...notes.actions.map((a) => `- ${a.owner ? `${a.owner}: ` : ""}${a.text}`));
    for (const t of typed) if (t.notes?.trim()) out.push("", `${t.user_id === me.id ? "My" : `${people.get(t.user_id)?.short_name ?? "Someone"}'s`} notes`, t.notes.trim());
    return out.join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, typed, heading]);

  const waiting = notes && (notes.status === "processing" || notes.status === "recording");
  const stillOn = notes?.status === "recording" && (call.call.status === "ringing" || call.call.status === "answered");

  return (
    <>
      <Sheet
        open
        onClose={() => {
          void saveMine();
          onClose();
        }}
        title="Call notes"
        wide
        footer={
          <button
            type="button"
            className="btn"
            onClick={() =>
              void navigator.clipboard.writeText(text).then(
                () => toast("Notes copied"),
                () => toast("Couldn't copy the notes", "error"),
              )
            }
          >
            <Copy /> Copy notes
          </button>
        }
      >
        <p className="muted small" style={{ margin: "0 0 14px" }}>
          {heading}
        </p>
        {q.isLoading ? (
          <Loading rows={2} />
        ) : (
          <>
            {waiting && (
              <div className="cn-block cn-wait" role="status">
                <Spinner size={20} />
                <span>{stillOn ? "Notes are being taken on this call." : "Writing up the call. This usually takes a minute or two."}</span>
              </div>
            )}
            {notes?.status === "failed" && (
              <div className="cn-block">
                <p className="cn-summary">The write-up didn't work{notes.error ? `: ${notes.error}` : "."}</p>
                <button type="button" className="btn small" style={{ marginTop: 8 }} onClick={() => void again()}>
                  Try again
                </button>
              </div>
            )}
            {notes?.status === "ready" && (
              <>
                {notes.summary ? (
                  <section className="cn-block">
                    <h3>Summary</h3>
                    <p className="cn-summary">{notes.summary}</p>
                  </section>
                ) : (
                  !notes.transcript?.length && (
                    <section className="cn-block">
                      <p className="cn-summary muted">Nothing was said clearly enough to write up.</p>
                    </section>
                  )
                )}
                {notes.decisions?.length > 0 && (
                  <section className="cn-block">
                    <h3>Decisions</h3>
                    <ul className="cn-list">
                      {notes.decisions.map((d, i) => (
                        <li key={i}>
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {notes.actions?.length > 0 && (
                  <section className="cn-block">
                    <h3>Actions</h3>
                    <ul className="cn-list">
                      {notes.actions.map((a, i) => (
                        <li key={i}>
                          <span className="grow">
                            {a.text}
                            {a.owner && <span className="cn-owner"> · {a.owner}</span>}
                          </span>
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => setTask({ title: a.text.slice(0, 140), assigneeId: a.owner_id ?? undefined, description: `From the call with ${names} on ${fmtDate(dateOf(call.call.created_at))}.` })}
                            aria-label={`Make a task: ${a.text}`}
                          >
                            <ListChecks /> Task
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {notes.transcript?.length > 0 && (
                  <section className="cn-block">
                    <details className="cn-more">
                      <summary>What was said</summary>
                      <div className="cn-lines">
                        {notes.transcript.map((l, i) => (
                          <div key={i} className="cn-line">
                            <time>{clock(l.t * 1000)}</time>
                            <span>
                              {l.who && <b>{people.get(l.who)?.short_name ?? "Someone"}: </b>}
                              {l.text}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                    <p className="cn-meta">
                      Written by AI from {Math.max(1, Math.round((notes.seconds ?? 0) / 60))} min of the call. Check names and figures before relying on them. The recording has been deleted.
                    </p>
                  </section>
                )}
              </>
            )}
            <section className="cn-block">
              <h3>My notes</h3>
              <textarea className="input" rows={4} value={mine ?? ""} disabled={mine === null} onChange={(e) => setMine(e.target.value.slice(0, 8000))} onBlur={() => void saveMine()} placeholder="Add your own notes to this call." aria-label="My notes" />
            </section>
            {theirs.map((t) => (
              <section key={t.user_id} className="cn-block">
                <h3>{people.get(t.user_id)?.short_name ?? "Someone"}'s notes</h3>
                <p className="cn-typed">{t.notes}</p>
              </section>
            ))}
          </>
        )}
      </Sheet>
      <TaskForm open={!!task} onClose={() => setTask(null)} defaults={task ?? undefined} />
    </>
  );
}
