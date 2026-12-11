// The call screen: shown over everything while a call rings, connects or runs, and for a moment
// after it ends. One person: their photo and the timer. A group or a video call: a tile for each
// person. It can be tucked away into a small bar so the app can be used during the call.
// Also starts the listener for incoming calls (CallHost, in the app shell).
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { Bluetooth, Check, ChevronDown, Mic, MicOff, MonitorUp, NotebookPen, Phone, PhoneOff, SwitchCamera, UserPlus, Video, VideoOff, Volume2, X } from "lucide-react";
import { usePeople } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { nameList } from "@/lib/people";
import { errorMessage, supabase } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { useMedia } from "@/lib/useMedia";
import { isNativeApp } from "@/native/platform";
import { Avatar, Switch, useToast } from "@/components/ui";
import { calls, VIDEO_MAX, type CallState, type Peer } from "./engine";
import "@/styles/calls.css";

export function useCall(): CallState {
  return useSyncExternalStore(calls.subscribe, calls.get, calls.get);
}

/** Starts a call with one person or several, with a message if it can't. */
export function useStartCall() {
  const toast = useToast();
  return async (to: string | string[], opts?: { video?: boolean; conversationId?: string | null }) => {
    try {
      await calls.call(to, opts);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
}

export function clock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function CallHost() {
  const me = useMe();
  useEffect(() => {
    calls.start(me.id);
    return () => calls.stop();
  }, [me.id]);
  return <CallScreen />;
}

/** Someone's sound. Kept on the page for the whole call, whatever the screen is showing. */
function Sound({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline />;
}

function Picture({ stream, mirror, whole }: { stream: MediaStream | null; mirror?: boolean; whole?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} className={clsx("call-video", mirror && "mirror", whole && "whole")} autoPlay playsInline muted />;
}

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps keyboard focus inside `ref` while `active`: moves it in on open, wraps Tab at either end,
 * and hands it back to whatever had it before on close. Stands aside while a panel inside
 * (matching `inner`) is open, which keeps focus itself.
 */
function useFocusTrap(ref: React.RefObject<HTMLElement | null>, active: boolean, inner?: string) {
  useEffect(() => {
    if (!active) return;
    const root = ref.current;
    if (!root) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || (inner && root.querySelector(inner))) return;
      const list = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const at = document.activeElement;
      if (!at || !root.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (at === first || at === root)) {
        e.preventDefault();
        last.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      // Give focus back, unless the person has already put it somewhere else on purpose.
      const now = document.activeElement;
      if (before?.isConnected && (!now || now === document.body || !now.isConnected || root.contains(now))) before.focus({ preventScroll: true });
    };
  }, [active, ref, inner]);
}

function tileNote(p: Peer, onCall: boolean) {
  if (p.state === "ringing") return "Ringing…";
  // Before I've answered, the others are simply on the call.
  if (!onCall) return null;
  if (p.link === "reconnecting") return "Reconnecting…";
  if (p.link !== "connected") return "Connecting…";
  return null;
}

function Tile({ peer, person, size, onCall }: { peer: Peer; person: Profile | undefined; size: number; onCall: boolean }) {
  const picture = peer.video && peer.link === "connected" && !!peer.stream?.getVideoTracks().length;
  const note = tileNote(peer, onCall);
  return (
    <div className={clsx("call-tile", peer.speaking && "speaking", note && "waiting")}>
      {picture ? (
        <Picture stream={peer.stream} whole={peer.screen} />
      ) : (
        <div className="call-tile-face">
          <Avatar person={person} size={size} />
        </div>
      )}
      <div className="call-tile-name">
        {!peer.audio && <MicOff size={13} aria-label="Microphone off" />}
        <span className="ellipsis">{person?.short_name ?? "Team member"}</span>
        {note && <span className="call-tile-note">{note}</span>}
      </div>
    </div>
  );
}

function CallScreen() {
  const s = useCall();
  const me = useMe();
  const people = usePeople();
  const toast = useToast();
  const phone = useMedia("(pointer: coarse)");
  const [now, setNow] = useState(Date.now());
  const [panel, setPanel] = useState<null | "people" | "notes">(null);
  const live = s.phase === "outgoing" || s.phase === "connecting" || s.phase === "active";
  const screenRef = useRef<HTMLDivElement>(null);
  // While the full screen is up, keyboard focus stays on the call (it's a modal dialog).
  useFocusTrap(screenRef, s.phase !== "idle" && !(s.minimized && live), ".call-panel");

  useEffect(() => {
    if (s.phase !== "active") return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [s.phase]);

  useEffect(() => {
    if (!live) setPanel(null);
  }, [live]);

  if (s.phase === "idle") return null;

  const run = (fn: () => Promise<unknown> | void) => async () => {
    try {
      await fn();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const peer = people.get(s.peerId);
  const others = s.people.filter((p) => p.user_id !== me.id);
  const names = s.group ? nameList(s.peers.map((p) => people.get(p.id)?.short_name ?? "Team member")) : (peer?.short_name ?? "Team member");
  const caller = people.get(s.call?.caller_id)?.short_name ?? "Someone";
  const timer = clock(now - (s.connectedAt ?? now));
  const kind = s.video ? "video call" : "voice call";
  const status =
    s.phase === "incoming"
      ? s.group
        ? `Group ${kind} from ${caller}`
        : `Northcroft ${kind}`
      : s.phase === "outgoing"
        ? "Calling…"
        : s.phase === "connecting"
          ? "Connecting…"
          : s.phase === "active"
            ? timer
            : (s.note ?? "Call ended");
  // What a screen reader says as the call moves on: once per change, never the ticking timer.
  const spoken =
    s.phase === "incoming"
      ? `${status}${s.group ? "" : ` from ${names}`}`
      : s.phase === "outgoing"
        ? `Calling ${names}`
        : s.phase === "connecting"
          ? "Connecting"
          : s.phase === "active"
            ? "Connected"
            : status;
  const noteTaker = s.notesBy ? (s.notesBy === me.id ? "you" : (people.get(s.notesBy)?.short_name ?? "someone")) : null;
  const sounds = s.peers.map((p) => <Sound key={p.id} stream={p.stream} />);

  /* ---- tucked away: a small bar at the top, the rest of the app usable */
  if (s.minimized && live) {
    return (
      <>
        {sounds}
        <div className="call-mini" role="region" aria-label="Call in progress">
          <button type="button" className="call-mini-main" onClick={() => calls.minimize(false)} aria-label="Back to the call">
            <Avatar person={peer} size={30} />
            <span className="grow ellipsis">
              <b>{s.group ? `Group call (${others.length + 1})` : names}</b>
              <span className="num">{s.phase === "active" ? timer : status}</span>
            </span>
            {noteTaker && <span className="call-rec-dot" aria-label="Notes are on" />}
          </button>
          <button type="button" className={clsx("call-mini-btn", s.muted && "on")} onClick={() => calls.toggleMute()} aria-pressed={s.muted} aria-label={s.muted ? "Unmute" : "Mute"}>
            {s.muted ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <button type="button" className="call-mini-btn end" onClick={run(() => calls.hangUp())} aria-label="End call">
            <PhoneOff size={18} />
          </button>
        </div>
      </>
    );
  }

  const anyPicture = s.camera || s.sharing || s.peers.some((p) => p.video);
  const plain = !s.group && !anyPicture;
  const canVideo = calls.videoAllowed() || s.camera;
  const canShare = !phone && s.phase === "active" && typeof navigator.mediaDevices?.getDisplayMedia === "function" && (calls.videoAllowed() || s.sharing);
  const tileSize = s.peers.length <= 1 ? 112 : s.peers.length <= 4 ? 84 : 60;

  return (
    <div
      className={clsx("call-screen", `call-${s.phase}`, !plain && "call-many")}
      role="dialog"
      aria-modal="true"
      aria-label={s.group ? "Group call" : `Call with ${names}`}
      ref={screenRef}
      tabIndex={-1}
      // The screen itself never scrolls (a focused field or a keyboard can nudge it on older phones).
      onScroll={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.scrollTo(0, 0);
      }}
    >
      {sounds}
      <div className="call-glow" aria-hidden="true" />
      <div className="call-sr" role="status">
        {spoken}
      </div>

      {live && (
        <button type="button" className="call-tuck" onClick={() => calls.minimize(true)} aria-label="Use the app during the call" title="Use the app during the call">
          <ChevronDown />
        </button>
      )}
      {noteTaker && live && (
        <div className="call-rec" role="status">
          <span className="call-rec-dot" aria-hidden="true" /> {noteTaker === "you" ? "You are taking notes" : `${noteTaker} is taking notes`}
        </div>
      )}

      {plain ? (
        <div className="call-top">
          <div className={clsx("call-avatar", (s.phase === "incoming" || s.phase === "outgoing") && "ringing", s.peers[0]?.speaking && "speaking")}>
            <Avatar person={peer} size={112} />
          </div>
          <div className="call-name">{names}</div>
          {peer?.title && s.phase !== "ended" && <div className="call-title">{peer.title}</div>}
          <div className="call-status num">{status}</div>
          {s.phase === "active" && s.peers[0] && !s.peers[0].audio && (
            <div className="call-route">
              <MicOff size={14} /> {peer?.short_name ?? "They"} muted
            </div>
          )}
          {s.phase === "active" && s.peers[0]?.link === "reconnecting" && <div className="call-route">Reconnecting…</div>}
          {s.phase === "active" && s.route === "bluetooth" && (
            <div className="call-route">
              <Bluetooth size={14} /> Bluetooth
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="call-head">
            <div className="call-head-name ellipsis">{s.group ? names : (peer?.short_name ?? "Team member")}</div>
            <div className="call-status num">{status}</div>
          </div>
          <div className="call-grid" data-count={Math.min(s.peers.length, 9)}>
            {s.peers.map((p) => (
              <Tile key={p.id} peer={p} person={people.get(p.id)} size={tileSize} onCall={s.phase === "connecting" || s.phase === "active"} />
            ))}
            {s.local && s.phase !== "ended" && (
              <div className={clsx("call-self", s.speaking && "speaking")}>
                <Picture stream={s.local} mirror={!s.sharing && s.facing === "user"} whole={s.sharing} />
              </div>
            )}
          </div>
        </>
      )}

      {s.note && live && (
        <div className="call-notice" role="status">
          {s.note}
        </div>
      )}

      {s.phase === "incoming" ? (
        <div className={clsx("call-actions", s.video && calls.videoAllowed() ? "three" : "two")}>
          <button type="button" className="call-btn end" onClick={run(() => calls.decline())} aria-label="Decline">
            <PhoneOff />
            <span>Decline</span>
          </button>
          {s.video && calls.videoAllowed() && (
            <button type="button" className="call-btn answer" onClick={run(() => calls.answer({ video: true }))} aria-label="Answer with video">
              <Video />
              <span>Video</span>
            </button>
          )}
          <button type="button" className="call-btn answer" onClick={run(() => calls.answer())} aria-label={s.video ? "Answer with voice only" : "Answer"}>
            <Phone />
            <span>{s.video ? "Voice" : "Answer"}</span>
          </button>
        </div>
      ) : s.phase === "ended" ? (
        <div className="call-actions one">
          {s.hadNotes && <p className="call-after">The notes are being written up. You'll find them on this call in Calls.</p>}
          <button type="button" className="call-btn plain" onClick={() => calls.dismiss()}>
            <span>Close</span>
          </button>
        </div>
      ) : (
        <div className="call-controls">
          <button type="button" className={clsx("call-btn", s.muted && "on")} onClick={() => calls.toggleMute()} aria-pressed={s.muted} aria-label={s.muted ? "Unmute" : "Mute"}>
            {s.muted ? <MicOff /> : <Mic />}
            <span>{s.muted ? "Unmute" : "Mute"}</span>
          </button>
          {canVideo && (
            <button type="button" className={clsx("call-btn", s.camera && "on")} onClick={run(() => calls.toggleCamera())} aria-pressed={s.camera} aria-label={s.camera ? "Turn camera off" : "Turn camera on"}>
              {s.camera ? <Video /> : <VideoOff />}
              <span>Camera</span>
            </button>
          )}
          {s.camera && phone && (
            <button type="button" className="call-btn" onClick={run(() => calls.flipCamera())} aria-label="Switch between front and back camera">
              <SwitchCamera />
              <span>Flip</span>
            </button>
          )}
          {isNativeApp() && (
            <button type="button" className={clsx("call-btn", s.speaker && "on")} onClick={run(() => calls.toggleSpeaker())} aria-pressed={s.speaker} aria-label="Speaker">
              <Volume2 />
              <span>Speaker</span>
            </button>
          )}
          {canShare && (
            <button type="button" className={clsx("call-btn", s.sharing && "on")} onClick={run(() => calls.toggleShare())} aria-pressed={s.sharing} aria-label={s.sharing ? "Stop sharing your screen" : "Share your screen"}>
              <MonitorUp />
              <span>{s.sharing ? "Stop" : "Share"}</span>
            </button>
          )}
          <button type="button" className="call-btn" onClick={() => setPanel("people")} aria-label="Add people to the call" aria-haspopup="dialog" aria-expanded={panel === "people"}>
            <UserPlus />
            <span>Add</span>
          </button>
          <button type="button" className={clsx("call-btn", !!s.notesBy && "on")} onClick={() => setPanel("notes")} aria-label="Call notes" aria-haspopup="dialog" aria-expanded={panel === "notes"}>
            <NotebookPen />
            <span>Notes</span>
          </button>
          <button type="button" className="call-btn end" onClick={run(() => calls.hangUp())} aria-label={s.group ? "Leave the call" : "End call"}>
            <PhoneOff />
            <span>{s.group ? "Leave" : "End"}</span>
          </button>
        </div>
      )}

      {panel === "people" && live && <AddPeople state={s} onClose={() => setPanel(null)} />}
      {panel === "notes" && live && s.call && <NotesPanel state={s} callId={s.call.id} onClose={() => setPanel(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ panels inside the call screen */
function Panel({ title, onClose, children, footer }: { title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useFocusTrap(ref, true);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="call-panel-wrap" onClick={onClose}>
      <div className="call-panel" role="dialog" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <header>
          <b>{title}</b>
          <button type="button" className="call-panel-x" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="call-panel-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

/** Tick the people to call or add. */
export function PeoplePicker({ options, picked, onToggle }: { options: Profile[]; picked: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="call-pick" role="group" aria-label="People">
      {options.map((p) => {
        const on = picked.includes(p.id);
        return (
          <button key={p.id} type="button" className={clsx("call-pick-row", on && "on")} onClick={() => onToggle(p.id)} aria-pressed={on}>
            <Avatar person={p} size={34} />
            <span className="grow ellipsis">
              <b>{p.short_name}</b>
              {p.title && <span>{p.title}</span>}
            </span>
            <span className="call-pick-tick" aria-hidden="true">
              {on && <Check size={15} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function AddPeople({ state, onClose }: { state: CallState; onClose: () => void }) {
  const me = useMe();
  const people = usePeople();
  const toast = useToast();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const here = new Set(state.people.filter((p) => p.state === "joined" || p.state === "ringing").map((p) => p.user_id));
  const options = people.active.filter((p) => p.id !== me.id && !here.has(p.id));
  const after = here.size + picked.length;

  async function ring() {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      await calls.invite(picked);
      onClose();
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Add people"
      onClose={onClose}
      footer={
        <button type="button" className="call-panel-go" disabled={!picked.length || busy} onClick={() => void ring()}>
          {picked.length > 1 ? `Ring ${picked.length} people` : "Ring"}
        </button>
      }
    >
      {options.length ? <PeoplePicker options={options} picked={picked} onToggle={(id) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]))} /> : <p className="call-panel-hint">Everyone is already on this call.</p>}
      {after > VIDEO_MAX && (state.camera || state.peers.some((p) => p.video)) && <p className="call-panel-hint">Cameras work with up to {VIDEO_MAX} people. With more, the call carries on as voice.</p>}
    </Panel>
  );
}

function NotesPanel({ state, callId, onClose }: { state: CallState; callId: string; onClose: () => void }) {
  const me = useMe();
  const people = usePeople();
  const toast = useToast();
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState<"" | "saving" | "saved">("");
  const [busy, setBusy] = useState(false);
  const latest = useRef("");
  const taker = state.notesBy ? (state.notesBy === me.id ? "You are" : `${people.get(state.notesBy)?.short_name ?? "Someone"} is`) : null;

  // What I've typed so far in this call (the pad can be closed and opened again).
  useEffect(() => {
    let off = false;
    void supabase
      .from("call_participants")
      .select("notes")
      .eq("call_id", callId)
      .eq("user_id", me.id)
      .maybeSingle<{ notes: string | null }>()
      .then(({ data }) => {
        if (!off) setText((t) => t ?? data?.notes ?? "");
      });
    return () => {
      off = true;
    };
  }, [callId, me.id]);

  // Save a moment after typing stops, and when the pad closes.
  useEffect(() => {
    if (text === null || text === latest.current) return;
    setSaved("saving");
    const t = window.setTimeout(() => {
      latest.current = text;
      calls.saveNote(callId, text).then(
        () => setSaved("saved"),
        () => setSaved(""),
      );
    }, 700);
    return () => window.clearTimeout(t);
  }, [text, callId]);
  const typed = useRef<string | null>(null);
  typed.current = text;
  useEffect(
    () => () => {
      if (typed.current !== null && typed.current !== latest.current) void calls.saveNote(callId, typed.current).catch(() => undefined);
    },
    [callId],
  );

  async function toggle(on: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await calls.setNotes(on);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Call notes" onClose={onClose}>
      <div className="call-notes-auto">
        <div className="grow">
          <b>Write up this call</b>
          <p>
            {taker
              ? `${taker} taking notes. The call is being recorded for the write-up, and everyone on it can see that.`
              : "Records the call and writes a summary, decisions and action points. Everyone on the call sees and hears that notes are on. The recording is deleted once it is written up."}
          </p>
        </div>
        <Switch checked={!!state.notesBy} onChange={(v) => void toggle(v)} disabled={busy || (state.phase !== "active" && !state.notesBy)} label="Write up this call" />
      </div>
      {state.phase !== "active" && !state.notesBy && <p className="call-panel-hint">You can turn this on once the call has connected.</p>}
      <label className="call-notes-pad">
        <span>
          Your own notes
          <em aria-live="polite">{saved === "saving" ? "Saving…" : saved === "saved" ? "Saved" : ""}</em>
        </span>
        <textarea value={text ?? ""} onChange={(e) => setText(e.target.value.slice(0, 8000))} placeholder="Type as you talk. Saved with this call, for everyone who was on it." rows={7} disabled={text === null} />
      </label>
    </Panel>
  );
}

/** Used by the Calls screen: the same people list in a normal dialog. */
export function useCallOptions() {
  const me = useMe();
  const people = usePeople();
  return useMemo(() => people.active.filter((p) => p.id !== me.id), [people, me.id]);
}
