// Northcroft calls: voice and video, one to one or as a group.
//
// How a call goes:
//   1. The caller picks one or more people. The database function call_start makes the call and a
//      row for each person ("ringing"), and notifies them: their phone rings in the app if it's
//      open, and a "Hassan is calling" notification reaches it otherwise.
//   2. Someone answers (call_answer). Everyone on the call meets on a Realtime channel named after
//      the call and swaps connection details (WebRTC offers, answers and ICE candidates). From then
//      on the phones talk to each other directly, each to each: no sound or picture goes through
//      the server. That suits the whole team on voice and up to four people on video.
//   3. People leave with call_leave; the call ends when nobody is left to talk to. Declined,
//      cancelled, missed and busy are kept too, for the Calls list and the "Missed call" notice.
// The connection helpers (STUN, and the Cloudflare TURN relay when it's set up) come from the
// call-ice Edge Function. Each step is noted in call_log so a call that fails can be explained.
//
// Signals on the channel (event "signal"):
//   ready   "I've joined: send me an offer"        offer / answer / ice   the WebRTC handshake
//   state   my microphone, camera, screen share    notes                  automatic notes on or off
//   bye     "I've left"
// An older copy of the app (voice, two people) speaks the same ready/offer/answer/ice/bye.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { isNativeApp } from "@/native/platform";
import { NorthcroftNative } from "@/native/plugin";
import { NotesRecorder } from "./recorder";

export type CallStatus = "ringing" | "answered" | "declined" | "missed" | "ended" | "cancelled" | "busy";
export type PersonState = "ringing" | "joined" | "declined" | "missed" | "busy" | "left";

export interface CallRow {
  id: string;
  caller_id: string;
  callee_id: string | null;
  status: CallStatus;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  v?: number;
  video?: boolean;
  conversation_id?: string | null;
  notes_by?: string | null;
  notes_started_at?: string | null;
}

export interface CallPerson {
  user_id: string;
  state: PersonState;
  invited_by: string | null;
  invited_at: string;
  joined_at: string | null;
  left_at: string | null;
}

export interface CallSnapshot {
  call: CallRow;
  people: CallPerson[];
}

export type Phase = "idle" | "outgoing" | "incoming" | "connecting" | "active" | "ended";
export type LinkState = "waiting" | "connecting" | "connected" | "reconnecting";

/** Someone else on the call, as the screen shows them. */
export interface Peer {
  id: string;
  state: PersonState;
  link: LinkState;
  stream: MediaStream | null;
  audio: boolean;
  video: boolean;
  screen: boolean;
  speaking: boolean;
}

export interface CallState {
  phase: Phase;
  call: CallRow | null;
  people: CallPerson[];
  peers: Peer[];
  /** The other person in a two-person call (the first other person in a group). */
  peerId: string | null;
  direction: "out" | "in" | null;
  /** More than two people. */
  group: boolean;
  /** Started as a video call. */
  video: boolean;
  muted: boolean;
  camera: boolean;
  facing: "user" | "environment";
  sharing: boolean;
  speaker: boolean;
  /** My own picture, when the camera or screen share is on. */
  local: MediaStream | null;
  speaking: boolean;
  /** When the first connection was made, for the timer. */
  connectedAt: number | null;
  /** Why it ended, shown for a moment: "Call ended", "Declined", "No answer", "Busy". */
  note: string | null;
  route: string | null;
  minimized: boolean;
  /** Automatic notes: who is taking them (null: off) and whether that's this phone. */
  notesBy: string | null;
  notesMine: boolean;
  /** Notes were taken at some point in this call. */
  hadNotes: boolean;
}

const IDLE: CallState = {
  phase: "idle",
  call: null,
  people: [],
  peers: [],
  peerId: null,
  direction: null,
  group: false,
  video: false,
  muted: false,
  camera: false,
  facing: "user",
  sharing: false,
  speaker: false,
  local: null,
  speaking: false,
  connectedAt: null,
  note: null,
  route: null,
  minimized: false,
  notesBy: null,
  notesMine: false,
  hadNotes: false,
};

/** How long a call rings before it counts as missed. */
export const RING_MS = 45_000;
/** Cameras work with up to this many people on the call. */
export const VIDEO_MAX = 4;
const BEAT_MS = 20_000;
/** How loud counts as speaking (0 to 1). Quiet speech through a phone's noise filter is about 0.02 to 0.2. */
const SPEAKING = 0.02;
const CONNECT_MS = 30_000;
const FALLBACK_ICE: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const ACTIVE = (s: CallStatus | undefined) => s === "ringing" || s === "answered";

type Signal =
  | { type: "ready"; from: string; sid?: string; to?: string }
  | { type: "offer" | "answer"; from: string; to?: string; sid?: string; sdp: string }
  | { type: "ice"; from: string; to?: string; candidate: RTCIceCandidateInit }
  | { type: "state"; from: string; to?: string; audio: boolean; video: boolean; screen: boolean }
  | { type: "notes"; from: string; on: boolean }
  | { type: "bye"; from: string };

interface Link {
  id: string;
  sid: string | undefined;
  pc: RTCPeerConnection;
  /** Of the two of us, the one who gives way when both make an offer at once. */
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
  audioTx: RTCRtpTransceiver | null;
  videoTx: RTCRtpTransceiver | null;
  tracks: MediaStreamTrack[];
  stream: MediaStream | null;
  state: LinkState;
  everConnected: boolean;
  restartedAt: number;
  dropTimer?: number;
  /** One thing at a time on this connection. */
  chain: Promise<unknown>;
  meter?: { source: MediaStreamAudioSourceNode; analyser: AnalyserNode };
  flags: { audio: boolean; video: boolean; screen: boolean };
  speaking: boolean;
}

export function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

class CallEngine {
  private state: CallState = IDLE;
  private listeners = new Set<() => void>();
  private me: string | null = null;
  private watch: RealtimeChannel | null = null;
  private channel: RealtimeChannel | null = null;
  private sid = "";
  private links = new Map<string, Link>();
  private mic: MediaStreamTrack | null = null;
  private cam: MediaStreamTrack | null = null;
  private screen: MediaStreamTrack | null = null;
  private out = typeof MediaStream !== "undefined" ? new MediaStream() : (null as unknown as MediaStream);
  private actx: AudioContext | null = null;
  private myMeter: { source: MediaStreamAudioSourceNode; analyser: AnalyserNode } | null = null;
  private recorder: NotesRecorder | null = null;
  private ice: { servers: RTCIceServer[]; relay: boolean; at: number } | null = null;
  private ringTimer: number | undefined;
  private beatTimer: number | undefined;
  private connectTimer: number | undefined;
  private clearTimer: number | undefined;
  private meterTimer: number | undefined;
  private pollTimer: number | undefined;
  private nudgeTimer: number | undefined;
  private wake: { release: () => Promise<void> } | null = null;
  private checking = false;

  /* ---------------------------------------------------------------- store */
  get = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  private set(patch: Partial<CallState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }
  private get busy() {
    return this.state.phase !== "idle" && this.state.phase !== "ended";
  }

  /** A line in call_log: what happened on this phone, for working out why a call failed. */
  private log(step: string, detail?: Record<string, unknown>, callId?: string) {
    const call_id = callId ?? this.state.call?.id ?? null;
    void supabase
      .from("call_log")
      .insert({ call_id, step, detail: detail ?? null })
      .then(
        () => undefined,
        () => undefined,
      );
  }

  /* ---------------------------------------------------------------- incoming calls */
  /** Listens for calls to this person (set up once after sign-in). */
  start(meId: string) {
    if (this.me === meId && this.watch) return;
    this.stop();
    this.me = meId;
    this.watch = supabase
      .channel(`calls-${meId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "call_participants", filter: `user_id=eq.${meId}` }, (p) => this.onMine(p.new as { call_id?: string; state?: PersonState }))
      .subscribe((status) => {
        // Joined, or joined again after the connection dropped: catch up on anything missed.
        if (status === "SUBSCRIBED") void this.checkRinging();
      });
    document.addEventListener("visibilitychange", this.onShow);
    window.addEventListener("online", this.onShow);
    window.addEventListener("pagehide", this.onHide);
    navigator.serviceWorker?.addEventListener?.("message", this.onWorker);
    // A safety net for the Realtime line: look for a ringing call now and then while the app is open.
    this.pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") void this.checkRinging();
    }, 20_000);
  }

  stop() {
    if (this.watch) void supabase.removeChannel(this.watch);
    this.watch = null;
    document.removeEventListener("visibilitychange", this.onShow);
    window.removeEventListener("online", this.onShow);
    window.removeEventListener("pagehide", this.onHide);
    navigator.serviceWorker?.removeEventListener?.("message", this.onWorker);
    window.clearInterval(this.pollTimer);
    this.me = null;
    this.cleanup();
    this.state = IDLE;
  }

  private onShow = () => {
    if (document.visibilityState === "visible") void this.checkRinging();
  };
  private onHide = () => {
    // The page is going away mid-call: tell the others straight away.
    if (this.busy && this.state.phase !== "incoming") this.send({ type: "bye", from: this.me ?? "" });
  };
  private onWorker = (e: MessageEvent) => {
    const d = e.data as { type?: string; payload?: { data?: { type?: string } }; call?: string; action?: string } | null;
    if (d?.type === "push" && (d.payload?.data?.type === "call" || d.payload?.data?.type === "missed_call")) void this.checkRinging();
    // Answer or Decline pressed on the notification itself.
    if (d?.type === "call-action" && d.call) void this.fromNotification(d.call, d.action === "decline" ? "decline" : "answer");
  };

  /** Is a call ringing for me right now? (When the app opens, comes back, or reconnects.) */
  async checkRinging() {
    if (!this.me || this.busy || this.checking) return;
    this.checking = true;
    try {
      const list = await rpc<CallSnapshot[]>("call_ringing");
      if (list?.length && !this.busy) this.ringFor(list[0]);
    } catch {
      /* offline, or the calls update isn't in the database yet */
    } finally {
      this.checking = false;
    }
  }

  /** My own row in a call changed: a new call for me, or the one ringing here was settled elsewhere. */
  private onMine(row: { call_id?: string; state?: PersonState } | undefined) {
    if (!row?.call_id || !this.me) return;
    const s = this.state;
    if (s.call?.id === row.call_id) {
      void this.refresh();
      return;
    }
    if (row.state !== "ringing") return;
    void rpc<CallSnapshot | null>("call_get", { p_id: row.call_id })
      .then((snap) => snap && this.ringFor(snap))
      .catch(() => undefined);
  }

  /** Show a ringing call. */
  private ringFor(snap: CallSnapshot) {
    if (!this.me) return;
    const mine = snap.people.find((p) => p.user_id === this.me);
    if (!mine || mine.state !== "ringing" || !ACTIVE(snap.call.status)) return;
    if (this.state.call?.id === snap.call.id) return;
    const age = Date.now() - Date.parse(mine.invited_at);
    if (age > RING_MS) return;
    if (this.busy) {
      // Already on a call: tell the caller.
      void rpc("call_busy", { p_id: snap.call.id }).catch(() => undefined);
      return;
    }
    window.clearTimeout(this.clearTimer);
    this.set({ ...IDLE, phase: "incoming", direction: "in", ...this.view(snap), video: !!snap.call.video });
    ring.start("incoming");
    haptic("warning");
    this.log("ring_shown", { age_ms: age });
    window.clearTimeout(this.ringTimer);
    this.ringTimer = window.setTimeout(
      () => {
        if (this.state.call?.id === snap.call.id && this.state.phase === "incoming") this.finish("Missed call");
      },
      Math.max(1000, RING_MS + 5000 - age),
    );
  }

  /** A call opened from its notification (/call/:id). */
  async openFromLink(id: string) {
    try {
      const snap = await rpc<CallSnapshot | null>("call_get", { p_id: id });
      if (snap) this.ringFor(snap);
      return snap;
    } catch {
      return null;
    }
  }

  private async fromNotification(id: string, action: "answer" | "decline") {
    const snap = await this.openFromLink(id);
    if (!snap || this.state.call?.id !== id || this.state.phase !== "incoming") return;
    if (action === "decline") await this.decline();
    // Answering needs the microphone, which needs a tap inside the app: the call screen is up.
  }

  /* ---------------------------------------------------------------- what the screen shows */
  private view(snap: CallSnapshot): Pick<CallState, "call" | "people" | "peers" | "peerId" | "group" | "notesBy" | "notesMine" | "hadNotes"> {
    const others = snap.people.filter((p) => p.user_id !== this.me);
    const shown = others.filter((p) => p.state === "joined" || p.state === "ringing");
    const list = shown.length ? shown : others.slice(0, 1);
    const peers: Peer[] = list.map((p) => {
      const l = this.links.get(p.user_id);
      return {
        id: p.user_id,
        // Connected to them means they've answered, even if the news from the database is a moment behind.
        state: l && l.everConnected && p.state === "ringing" ? "joined" : p.state,
        link: l ? l.state : "waiting",
        stream: l?.stream ?? null,
        audio: l ? l.flags.audio : true,
        video: l ? l.flags.video || l.flags.screen : false,
        screen: l ? l.flags.screen : false,
        speaking: l ? l.speaking : false,
      };
    });
    const notesBy = snap.call.notes_by ?? null;
    return {
      call: snap.call,
      people: snap.people,
      peers,
      peerId: peers[0]?.id ?? others[0]?.user_id ?? null,
      group: others.length > 1,
      notesBy,
      notesMine: !!notesBy && notesBy === this.me && !!this.recorder,
      hadNotes: this.state.hadNotes || !!notesBy,
    };
  }

  private redraw() {
    const s = this.state;
    if (!s.call) return;
    this.set(this.view({ call: s.call, people: s.people }));
  }

  /* ---------------------------------------------------------------- calling */
  /** Call one person, or several at once. */
  async call(to: string | string[], opts: { video?: boolean; conversationId?: string | null } = {}): Promise<void> {
    if (!this.me) throw new Error("Please sign in again.");
    const people = [...new Set(Array.isArray(to) ? to : [to])].filter((p) => p && p !== this.me);
    if (!people.length) throw new Error("Choose someone to call.");
    if (this.busy) throw new Error("You're already on a call.");
    const video = !!opts.video && people.length < VIDEO_MAX;
    window.clearTimeout(this.clearTimer);
    const id = uuid();
    const now = new Date().toISOString();
    const draft: CallSnapshot = {
      call: { id, caller_id: this.me, callee_id: people.length === 1 ? people[0] : null, status: "ringing", created_at: now, answered_at: null, ended_at: null, v: 2, video },
      people: [
        { user_id: this.me, state: "joined", invited_by: null, invited_at: now, joined_at: now, left_at: null },
        ...people.map((p) => ({ user_id: p, state: "ringing" as const, invited_by: this.me, invited_at: now, joined_at: null, left_at: null })),
      ],
    };
    this.set({ ...IDLE, phase: "outgoing", direction: "out", video, speaker: video, ...this.view(draft) });
    this.log("start", { people: people.length, video, native: isNativeApp(), ua: navigator.userAgent.slice(0, 160) }, id);
    try {
      await this.media(video);
      await this.join(id);
      const snap = await rpc<CallSnapshot>("call_start", { p_id: id, p_people: people, p_video: video, p_conversation: opts.conversationId ?? null });
      if (this.state.call?.id !== id) return; // hung up while it was being set up
      this.set(this.view(snap));
      ring.start("outgoing");
      void audio(true, video).then((route) => this.set({ route }));
      this.beat();
      this.ringTimer = window.setTimeout(() => void this.refresh(true), RING_MS + 1000);
      void this.iceServers();
    } catch (e) {
      this.log("start_failed", { message: (e as Error)?.message ?? String(e), name: (e as Error)?.name }, id);
      this.finish(null);
      throw e;
    }
  }

  /** Answer the ringing call. */
  async answer(opts: { video?: boolean } = {}) {
    const s = this.state;
    if (s.phase !== "incoming" || !s.call) return;
    await this.enter(s.call.id, !!opts.video);
  }

  /** Join a group call that is still going on (from the Calls list). */
  async joinCall(id: string, opts: { video?: boolean } = {}) {
    if (!this.me) throw new Error("Please sign in again.");
    if (this.busy && this.state.call?.id !== id) throw new Error("You're already on a call.");
    const snap = await rpc<CallSnapshot | null>("call_get", { p_id: id });
    if (!snap || !ACTIVE(snap.call.status)) throw new Error("That call has ended.");
    window.clearTimeout(this.clearTimer);
    this.set({ ...IDLE, phase: "incoming", direction: "in", ...this.view(snap), video: !!snap.call.video });
    await this.enter(id, !!opts.video);
  }

  private async enter(id: string, wantVideo: boolean) {
    ring.stop();
    window.clearTimeout(this.ringTimer);
    const video = wantVideo && this.videoAllowed();
    this.set({ phase: "connecting", speaker: video });
    this.log("answer", { video, native: isNativeApp(), ua: navigator.userAgent.slice(0, 160) });
    try {
      await this.media(video);
      const snap = await rpc<CallSnapshot>("call_answer", { p_id: id });
      if (this.state.call?.id !== id) return;
      if (!ACTIVE(snap.call.status)) {
        this.finish("The call has ended");
        return;
      }
      this.set(this.view(snap));
      await this.iceServers();
      await this.join(id);
      void audio(true, video).then((route) => this.set({ route }));
      this.beat();
      this.send({ type: "ready", from: this.me!, sid: this.sid });
      this.armConnect();
    } catch (e) {
      this.log("answer_failed", { message: (e as Error)?.message ?? String(e), name: (e as Error)?.name });
      void rpc("call_leave", { p_id: id }).catch(() => undefined);
      this.finish("Couldn't answer");
      throw e;
    }
  }

  async decline() {
    const s = this.state;
    if (!s.call) return;
    const id = s.call.id;
    this.finish(null);
    await rpc("call_decline", { p_id: id }).catch(() => undefined);
  }

  /** End: hangs up, or cancels a call that's still ringing. */
  async hangUp() {
    const s = this.state;
    if (!s.call) return this.finish(null);
    const id = s.call.id;
    const ringing = s.phase === "outgoing";
    this.send({ type: "bye", from: this.me ?? "" });
    this.log("hang_up", { phase: s.phase });
    this.finish(ringing ? "Call cancelled" : "Call ended");
    await rpc("call_leave", { p_id: id }).catch(() => undefined);
  }

  /** Bring more people into the call. */
  async invite(people: string[]) {
    const s = this.state;
    if (!s.call || !people.length) return;
    const snap = await rpc<CallSnapshot>("call_invite", { p_id: s.call.id, p_people: people });
    this.apply(snap);
    if (this.state.camera && !this.videoAllowed()) await this.cameraOff("Cameras work with up to 4 people, so yours is off.");
  }

  /** Clears the "Call ended" screen. */
  dismiss() {
    if (this.state.phase === "ended") this.set(IDLE);
  }

  minimize(on: boolean) {
    if (this.busy && this.state.phase !== "incoming") this.set({ minimized: on });
  }

  /* ---------------------------------------------------------------- microphone, camera, screen */
  /** How many people are on or being rung, me included. */
  private size() {
    return this.state.people.filter((p) => p.state === "joined" || p.state === "ringing").length;
  }
  videoAllowed() {
    return this.size() <= VIDEO_MAX;
  }

  private async media(video: boolean) {
    this.sid = uuid();
    if (!navigator.mediaDevices?.getUserMedia) {
      this.log("mic", { ok: false, reason: "no mediaDevices" });
      throw new Error("This browser can't make calls. Open Northcroft in Chrome or Safari.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      const name = (e as { name?: string }).name;
      this.log("mic", { ok: false, name, message: (e as Error)?.message });
      if (name === "NotAllowedError" || name === "SecurityError")
        throw new Error(isNativeApp() ? "Northcroft needs the microphone for calls. Turn it on in Settings > Northcroft > Microphone." : "Calls need the microphone. Allow it for Northcroft in your browser (the lock or settings icon beside the address), then try again.");
      if (name === "NotFoundError") throw new Error("No microphone found on this device.");
      if (name === "NotReadableError") throw new Error("Another app is using the microphone. Close it and try again.");
      throw e;
    }
    this.mic = stream.getAudioTracks()[0] ?? null;
    this.log("mic", { ok: true, label: this.mic?.label?.slice(0, 60) });
    if (this.mic) this.out.addTrack(this.mic);
    this.startMeters();
    if (video) await this.cameraOn().catch(() => undefined);
  }

  toggleMute() {
    const muted = !this.state.muted;
    if (this.mic) this.mic.enabled = !muted;
    this.set({ muted });
    this.sendState();
    haptic("light");
  }

  async toggleCamera() {
    if (this.state.camera) return this.cameraOff();
    if (!this.videoAllowed()) throw new Error("Cameras work with up to 4 people on a call.");
    await this.cameraOn();
  }

  private async cameraOn(facing = this.state.facing) {
    let track: MediaStreamTrack | undefined;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 } }, audio: false });
      track = s.getVideoTracks()[0];
    } catch (e) {
      const name = (e as { name?: string }).name;
      this.log("camera", { ok: false, name });
      if (name === "NotAllowedError" || name === "SecurityError")
        throw new Error(isNativeApp() ? "Northcroft needs the camera for video. Turn it on in Settings > Northcroft > Camera." : "Allow the camera for Northcroft in your browser, then try again.");
      throw new Error("The camera couldn't be started.");
    }
    if (!track) throw new Error("No camera found on this device.");
    this.cam?.stop();
    this.cam = track;
    track.onended = () => {
      if (this.cam === track) void this.cameraOff();
    };
    if (!this.screen) await this.sendVideo(track);
    this.set({ camera: true, facing, local: new MediaStream([this.screen ?? track]) });
    this.sendState();
    void this.keepAwake(true);
    this.log("camera", { ok: true });
  }

  private async cameraOff(why?: string) {
    this.cam?.stop();
    this.cam = null;
    if (!this.screen) await this.sendVideo(null);
    this.set({ camera: false, local: this.screen ? this.state.local : null, ...(why ? { note: why } : {}) });
    if (why) window.setTimeout(() => this.state.note === why && this.busy && this.set({ note: null }), 5000);
    this.sendState();
    if (!this.screen) void this.keepAwake(false);
  }

  /** Front or back camera (phones). */
  async flipCamera() {
    if (!this.state.camera) return;
    await this.cameraOn(this.state.facing === "user" ? "environment" : "user");
  }

  /** Show my screen instead of my camera (computers). */
  async toggleShare() {
    if (this.screen) return this.shareOff();
    if (!this.videoAllowed()) throw new Error("Screen sharing works with up to 4 people on a call.");
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error("This device can't share its screen.");
    let track: MediaStreamTrack | undefined;
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 10, max: 15 } }, audio: false });
      track = s.getVideoTracks()[0];
    } catch {
      return; // cancelled in the browser's picker
    }
    if (!track) return;
    this.screen = track;
    track.onended = () => {
      if (this.screen === track) void this.shareOff();
    };
    await this.sendVideo(track);
    this.set({ sharing: true, local: new MediaStream([track]) });
    this.sendState();
  }

  private async shareOff() {
    this.screen?.stop();
    this.screen = null;
    await this.sendVideo(this.cam);
    this.set({ sharing: false, local: this.cam ? new MediaStream([this.cam]) : null });
    this.sendState();
  }

  /** Put this picture (or none) on the line to everyone. */
  private async sendVideo(track: MediaStreamTrack | null) {
    for (const l of this.links.values()) {
      if (!l.videoTx) continue;
      await l.videoTx.sender.replaceTrack(track).catch(() => undefined);
      if (track) this.capBitrate(l);
    }
  }

  private capBitrate(l: Link) {
    const sender = l.videoTx?.sender;
    if (!sender?.track) return;
    try {
      const p = sender.getParameters();
      if (!p.encodings?.length) p.encodings = [{}];
      // Each phone sends its picture to every other phone, so keep it light as the call grows.
      p.encodings[0].maxBitrate = this.screen ? 900_000 : this.links.size > 1 ? 350_000 : 700_000;
      void sender.setParameters(p).catch(() => undefined);
    } catch {
      /* the browser picks its own */
    }
  }

  async toggleSpeaker() {
    const speaker = !this.state.speaker;
    this.set({ speaker });
    haptic("light");
    const route = await audio(true, speaker);
    this.set({ route });
  }

  private async keepAwake(on: boolean) {
    try {
      if (on && !this.wake) {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        this.wake = (await wl?.request("screen")) ?? null;
      } else if (!on && this.wake) {
        await this.wake.release();
        this.wake = null;
      }
    } catch {
      this.wake = null;
    }
  }

  /* ---------------------------------------------------------------- notes */
  /** Turn automatic notes on (this phone records and the call is written up) or off. */
  async setNotes(on: boolean) {
    const s = this.state;
    if (!s.call || !this.me) return;
    const id = s.call.id;
    if (on) {
      if (!NotesRecorder.supported()) throw new Error("This device can't record the call for notes. Someone else on the call can turn notes on.");
      if (s.phase !== "active") throw new Error("Notes can be turned on once the call has connected.");
      const snap = await rpc<CallSnapshot>("call_notes_on", { p_id: id, p_on: true });
      this.startRecorder();
      this.apply(snap);
      this.send({ type: "notes", from: this.me, on: true });
      this.log("notes", { on: true });
    } else {
      const snap = await rpc<CallSnapshot>("call_notes_on", { p_id: id, p_on: false }).catch(() => null);
      this.send({ type: "notes", from: this.me, on: false });
      void this.stopRecorder(true);
      if (snap) this.apply(snap);
      this.log("notes", { on: false });
    }
  }

  private startRecorder() {
    const s = this.state;
    if (this.recorder || !this.actx || !s.call || !this.me) return;
    const rec = new NotesRecorder(this.actx, s.call.id, this.me, s.connectedAt ?? Date.now());
    if (this.myMeter) rec.add(this.myMeter.source);
    for (const l of this.links.values()) if (l.meter) rec.add(l.meter.source);
    rec.start();
    this.recorder = rec;
    this.set({ notesMine: true, hadNotes: true });
  }

  /** Stops recording; the last piece is uploaded and (when `finish`) the write-up is asked for. */
  private async stopRecorder(finish: boolean) {
    const rec = this.recorder;
    if (!rec) return;
    this.recorder = null;
    if (this.state.phase !== "idle") this.set({ notesMine: false });
    await rec.stop(finish).catch(() => undefined);
  }

  /** Save what I typed in the notes pad. */
  async saveNote(callId: string, text: string) {
    await rpc("call_note", { p_id: callId, p_text: text });
  }

  /* ---------------------------------------------------------------- who's speaking */
  private startMeters() {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.actx = new AC();
      void this.actx.resume().catch(() => undefined);
      if (this.mic) this.myMeter = this.meter(new MediaStream([this.mic]));
      const buf = new Uint8Array(512);
      const level = (a: AnalyserNode) => {
        a.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        return Math.sqrt(sum / buf.length);
      };
      this.meterTimer = window.setInterval(() => {
        let changed = false;
        const talking: string[] = [];
        const mine = !!this.myMeter && !this.state.muted && level(this.myMeter.analyser) > SPEAKING;
        if (mine && this.me) talking.push(this.me);
        for (const l of this.links.values()) {
          const now = !!l.meter && level(l.meter.analyser) > SPEAKING;
          if (now) talking.push(l.id);
          if (now !== l.speaking) {
            l.speaking = now;
            changed = true;
          }
        }
        this.recorder?.tick(talking);
        if (changed) this.redraw();
        if (mine !== this.state.speaking) this.set({ speaking: mine });
      }, 250);
    } catch {
      /* no meters on this device: calls still work */
    }
  }

  private meter(stream: MediaStream) {
    const ctx = this.actx!;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    return { source, analyser };
  }

  /* ---------------------------------------------------------------- the channel */
  private async join(id: string) {
    const fail = (why: string) => new Error(why === "timeout" ? "Couldn't reach the call service. Check your connection and try again." : "Couldn't reach the call service. Check your connection.");
    const ch = supabase.channel(`call:${id}`, { config: { broadcast: { self: false } } });
    ch.on("broadcast", { event: "signal" }, ({ payload }) => void this.onSignal(payload as Signal));
    ch.on("postgres_changes", { event: "*", schema: "public", table: "call_participants", filter: `call_id=eq.${id}` }, (p) => this.onPerson(p.new as CallPerson & { call_id: string }));
    ch.on("postgres_changes", { event: "UPDATE", schema: "public", table: "calls", filter: `id=eq.${id}` }, (p) => this.onCallRow(p.new as CallRow));
    this.channel = ch;
    let first = true;
    await new Promise<void>((resolve, reject) => {
      const t = window.setTimeout(() => {
        this.log("channel", { ok: false, reason: "timeout" }, id);
        reject(fail("timeout"));
      }, 12_000);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          window.clearTimeout(t);
          if (first) {
            first = false;
            this.log("channel", { ok: true }, id);
            resolve();
          } else if (this.channel === ch && (this.state.phase === "connecting" || this.state.phase === "active")) {
            // Back on the channel after a drop: ask everyone to check their connection to me.
            this.send({ type: "ready", from: this.me!, sid: this.sid });
            void this.refresh();
          }
        } else if (first && (status === "CHANNEL_ERROR" || status === "TIMED_OUT")) {
          window.clearTimeout(t);
          this.log("channel", { ok: false, reason: status }, id);
          reject(fail(status));
        }
      });
    });
  }

  private send(signal: Signal) {
    void this.channel?.send({ type: "broadcast", event: "signal", payload: signal });
  }

  private sendState(to?: string) {
    if (!this.me || !this.channel) return;
    this.send({ type: "state", from: this.me, ...(to ? { to } : {}), audio: !this.state.muted, video: !!this.cam, screen: !!this.screen });
  }

  /* ---------------------------------------------------------------- keeping in step with the database */
  private beat() {
    window.clearInterval(this.beatTimer);
    this.beatTimer = window.setInterval(() => void this.refresh(true), BEAT_MS);
  }

  /** Reads the call as the database has it (and says "still here"). */
  private async refresh(beat = false) {
    const id = this.state.call?.id;
    if (!id) return;
    try {
      const snap = await rpc<CallSnapshot | null>(beat && this.state.phase !== "incoming" ? "call_beat" : "call_get", { p_id: id });
      if (snap && this.state.call?.id === id) this.apply(snap);
    } catch {
      /* a blip: the next beat tries again */
    }
  }

  private onPerson(row: (CallPerson & { call_id: string }) | undefined) {
    const s = this.state;
    if (!row?.user_id || !s.call || row.call_id !== s.call.id) return;
    const people = s.people.some((p) => p.user_id === row.user_id) ? s.people.map((p) => (p.user_id === row.user_id ? { ...p, ...row } : p)) : [...s.people, row];
    this.apply({ call: s.call, people });
  }

  private onCallRow(row: CallRow | undefined) {
    const s = this.state;
    if (!row?.id || !s.call || row.id !== s.call.id) return;
    this.apply({ call: { ...s.call, ...row }, people: s.people });
  }

  /** The call as it now stands: update the screen, and act on what changed. */
  private apply(snap: CallSnapshot) {
    const s = this.state;
    if (!s.call || snap.call.id !== s.call.id || s.phase === "idle" || s.phase === "ended") return;
    const mine = snap.people.find((p) => p.user_id === this.me);
    const status = snap.call.status;

    if (s.phase === "incoming") {
      if (mine?.state === "joined") return this.finish("Answered on another device");
      if (mine && mine.state !== "ringing") return this.finish(mine.state === "missed" ? "Missed call" : null);
      if (!ACTIVE(status)) return this.finish("Missed call");
      this.set(this.view(snap));
      return;
    }

    if (!ACTIVE(status)) {
      const note =
        status === "declined" ? "Declined" : status === "busy" ? "Busy on another call" : status === "missed" ? (s.direction === "out" ? "No answer" : "Missed call") : status === "cancelled" ? "Call cancelled" : "Call ended";
      this.set(this.view(snap));
      return this.finish(note);
    }
    // Dropped from the call by the tidy-up while still here (a long pause on a bad line): go back in.
    if (mine && mine.state !== "joined" && (s.phase === "connecting" || s.phase === "active")) {
      void rpc<CallSnapshot>("call_answer", { p_id: snap.call.id }).then((again) => this.apply(again)).catch(() => undefined);
    }

    const wasNotes = s.notesBy;
    const others = snap.people.filter((p) => p.user_id !== this.me);
    // Connections to people who are no longer on the call.
    for (const [id, l] of this.links) {
      const p = others.find((o) => o.user_id === id);
      if (!p || (p.state !== "joined" && p.state !== "ringing")) this.closeLink(l);
    }
    this.set(this.view(snap));

    if (s.phase === "outgoing" && others.some((p) => p.state === "joined")) {
      ring.stop();
      window.clearTimeout(this.ringTimer);
      this.set({ phase: "connecting" });
      this.armConnect();
    }
    // Someone shows as joined but hasn't said hello on the channel: nudge them.
    if (others.some((p) => p.state === "joined" && !this.links.has(p.user_id)) && (this.state.phase === "connecting" || this.state.phase === "active")) {
      window.clearTimeout(this.nudgeTimer);
      this.nudgeTimer = window.setTimeout(() => {
        const missing = this.state.people.some((p) => p.user_id !== this.me && p.state === "joined" && !this.links.has(p.user_id));
        if (missing && this.channel) this.send({ type: "ready", from: this.me!, sid: this.sid });
      }, 6000);
    }
    // Notes turned on or off by someone else.
    const notesBy = snap.call.notes_by ?? null;
    if (notesBy !== wasNotes) {
      // Everyone hears two short notes when notes start or stop.
      tone(!!notesBy);
      if (!notesBy && this.recorder) void this.stopRecorder(true);
    }
    if (this.state.camera && !this.videoAllowed()) void this.cameraOff("Cameras work with up to 4 people, so yours is off.");
  }

  /* ---------------------------------------------------------------- the connections */
  private async iceServers(): Promise<RTCIceServer[]> {
    if (this.ice && Date.now() - this.ice.at < 60 * 60_000) return this.ice.servers;
    try {
      const { data, error } = await supabase.functions.invoke("call-ice", { body: {} });
      if (error) throw error;
      const d = data as { iceServers?: RTCIceServer[]; relay?: boolean };
      if (Array.isArray(d?.iceServers)) {
        this.ice = { servers: d.iceServers.length ? d.iceServers : FALLBACK_ICE, relay: !!d.relay, at: Date.now() };
        this.log("ice", { relay: !!d.relay });
        return this.ice.servers;
      }
    } catch (e) {
      this.log("ice", { relay: false, error: (e as Error)?.message ?? String(e) });
    }
    return FALLBACK_ICE;
  }

  private armConnect() {
    window.clearTimeout(this.connectTimer);
    this.connectTimer = window.setTimeout(() => {
      if (this.state.phase === "connecting") void this.lost();
    }, CONNECT_MS);
  }

  private makeLink(id: string, sid: string | undefined, offerer: boolean): Link {
    const pc = new RTCPeerConnection({ iceServers: this.ice?.servers ?? FALLBACK_ICE, bundlePolicy: "max-bundle" });
    const l: Link = {
      id,
      sid,
      pc,
      polite: (this.me ?? "") > id,
      makingOffer: false,
      ignoreOffer: false,
      pendingIce: [],
      audioTx: null,
      videoTx: null,
      tracks: [],
      stream: null,
      state: "connecting",
      everConnected: false,
      restartedAt: 0,
      chain: Promise.resolve(),
      flags: { audio: true, video: false, screen: false },
      speaking: false,
    };
    this.links.set(id, l);
    if (offerer) {
      // One line for sound and one for picture, always: turning a camera on later needs no new handshake.
      // (Both lines carry the same stream name: an older app keeps whichever stream arrived last,
      // and it must be the one with the sound in it.)
      l.audioTx = this.mic ? pc.addTransceiver(this.mic, { direction: "sendrecv", streams: [this.out] }) : pc.addTransceiver("audio", { direction: "sendrecv", streams: [this.out] });
      l.videoTx = pc.addTransceiver("video", { direction: "sendrecv", streams: [this.out] });
      const picture = this.screen ?? this.cam;
      if (picture) void l.videoTx.sender.replaceTrack(picture).then(() => this.capBitrate(l));
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) this.send({ type: "ice", from: this.me!, to: id, candidate: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      if (!l.tracks.includes(e.track)) l.tracks.push(e.track);
      // A new stream each time, so the screen's <audio> and <video> pick the new track up.
      l.stream = new MediaStream(l.tracks);
      if (e.track.kind === "audio" && this.actx && !l.meter) {
        try {
          l.meter = this.meter(new MediaStream([e.track]));
          this.recorder?.add(l.meter.source);
        } catch {
          /* no meter for this person */
        }
      }
      this.redraw();
    };
    pc.onconnectionstatechange = () => this.onLinkState(l);
    this.redraw();
    return l;
  }

  private onLinkState(l: Link) {
    const st = l.pc.connectionState;
    if (this.links.get(l.id) !== l) return;
    if (st === "connected") {
      window.clearTimeout(l.dropTimer);
      l.state = "connected";
      if (!l.everConnected) {
        l.everConnected = true;
        void this.route(l);
      }
      ring.stop();
      window.clearTimeout(this.connectTimer);
      if (this.state.phase !== "active") {
        this.set({ phase: "active", connectedAt: this.state.connectedAt ?? Date.now() });
        haptic("success");
        void audio(true, this.state.speaker).then((route) => this.set({ route }));
      }
      this.sendState(l.id);
      this.redraw();
    } else if (st === "disconnected" || st === "failed") {
      l.state = "reconnecting";
      this.redraw();
      // Often comes back by itself (a tunnel, switching to Wi-Fi). Otherwise ask for a fresh route, then give up.
      if (!l.polite && Date.now() - l.restartedAt > 8000) {
        l.restartedAt = Date.now();
        window.setTimeout(() => {
          if (this.links.get(l.id) === l && l.pc.connectionState !== "connected") void this.negotiate(l, true);
        }, st === "failed" ? 0 : 3000);
      }
      window.clearTimeout(l.dropTimer);
      l.dropTimer = window.setTimeout(() => {
        if (this.links.get(l.id) !== l || l.pc.connectionState === "connected") return;
        this.log("link_lost", { peer: l.id, ever: l.everConnected, state: l.pc.connectionState, ice: l.pc.iceConnectionState });
        this.closeLink(l);
        this.redraw();
        if (!this.links.size && !this.state.people.some((p) => p.user_id !== this.me && p.state === "ringing")) void this.lost();
      }, 15_000);
    }
  }

  /** Which kind of route the connection found (direct or through the relay), for the log. */
  private async route(l: Link) {
    try {
      const stats = await l.pc.getStats();
      let pair: { localCandidateId?: string; remoteCandidateId?: string } | undefined;
      stats.forEach((r) => {
        if (r.type === "candidate-pair" && (r.selected || (r.nominated && r.state === "succeeded"))) pair = r;
      });
      const kind = (cid?: string) => (cid ? ((stats.get(cid) as { candidateType?: string } | undefined)?.candidateType ?? null) : null);
      this.log("connected", { peer: l.id, local: kind(pair?.localCandidateId), remote: kind(pair?.remoteCandidateId), relay: this.ice?.relay ?? false });
    } catch {
      this.log("connected", { peer: l.id });
    }
  }

  private closeLink(l: Link) {
    window.clearTimeout(l.dropTimer);
    try {
      l.meter?.source.disconnect();
      l.pc.onicecandidate = null;
      l.pc.ontrack = null;
      l.pc.onconnectionstatechange = null;
      l.pc.close();
    } catch {
      /* already closed */
    }
    if (this.links.get(l.id) === l) this.links.delete(l.id);
  }

  private async lost() {
    const s = this.state;
    const id = s.call?.id;
    const was = s.phase;
    this.log("lost", { phase: was, relay: this.ice?.relay ?? false });
    this.send({ type: "bye", from: this.me ?? "" });
    this.finish(was === "active" ? "Call dropped" : this.ice?.relay ? "Couldn't connect. Check your connection and try again." : "Couldn't connect. One of you is on a network that blocks direct calls.");
    if (id) await rpc("call_leave", { p_id: id }).catch(() => undefined);
  }

  /** Make an offer on this connection (the first one, or a fresh route after a drop). */
  private negotiate(l: Link, iceRestart = false) {
    l.chain = l.chain.then(async () => {
      const pc = l.pc;
      if (pc.signalingState === "closed" || this.links.get(l.id) !== l) return;
      try {
        l.makingOffer = true;
        const offer = await pc.createOffer({ iceRestart });
        if (pc.signalingState !== "stable") return; // their offer got in first
        await pc.setLocalDescription(offer);
        this.send({ type: "offer", from: this.me!, to: l.id, sid: this.sid, sdp: offer.sdp ?? "" });
      } catch (e) {
        this.log("offer_failed", { peer: l.id, message: (e as Error)?.message });
      } finally {
        l.makingOffer = false;
      }
    });
    return l.chain;
  }

  private describe(l: Link, type: "offer" | "answer", sdp: string) {
    l.chain = l.chain.then(async () => {
      const pc = l.pc;
      if (pc.signalingState === "closed" || this.links.get(l.id) !== l) return;
      try {
        if (type === "offer") {
          const collision = l.makingOffer || pc.signalingState !== "stable";
          l.ignoreOffer = !l.polite && collision;
          if (l.ignoreOffer) return;
          if (collision) await pc.setLocalDescription({ type: "rollback" });
          await pc.setRemoteDescription({ type, sdp });
          // Put my microphone and picture on the lines they opened.
          for (const t of pc.getTransceivers()) {
            const kind = t.receiver.track?.kind;
            if (kind === "audio" && (!l.audioTx || l.audioTx === t)) {
              l.audioTx = t;
              t.direction = "sendrecv";
              if (t.sender.track !== this.mic) await t.sender.replaceTrack(this.mic);
            } else if (kind === "video" && (!l.videoTx || l.videoTx === t)) {
              l.videoTx = t;
              t.direction = "sendrecv";
              const picture = this.screen ?? this.cam;
              if (t.sender.track !== picture) await t.sender.replaceTrack(picture);
            }
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.send({ type: "answer", from: this.me!, to: l.id, sid: this.sid, sdp: answer.sdp ?? "" });
          this.capBitrate(l);
        } else {
          if (pc.signalingState !== "have-local-offer") return;
          await pc.setRemoteDescription({ type, sdp });
        }
        const waiting = l.pendingIce;
        l.pendingIce = [];
        for (const c of waiting) await pc.addIceCandidate(c).catch(() => undefined);
      } catch (e) {
        this.log("handshake_failed", { peer: l.id, type, message: (e as Error)?.message });
      }
    });
    return l.chain;
  }

  private async onSignal(sig: Signal) {
    if (!sig || !this.me || sig.from === this.me) return;
    if ("to" in sig && sig.to && sig.to !== this.me) return;
    const s = this.state;
    if (!s.call || (s.phase !== "outgoing" && s.phase !== "connecting" && s.phase !== "active")) return;
    const from = sig.from;
    try {
      if (sig.type === "ready") {
        // They joined (or came back): offer them a connection.
        const old = this.links.get(from);
        if (old && old.sid === sig.sid && sig.sid && old.pc.connectionState === "connected") return this.sendState(from);
        if (old) this.closeLink(old);
        if (s.phase === "outgoing") {
          ring.stop();
          window.clearTimeout(this.ringTimer);
          this.set({ phase: "connecting" });
          this.armConnect();
        }
        if (!this.ice) await this.iceServers();
        if (this.state.people.find((p) => p.user_id === from)?.state !== "joined") void this.refresh();
        const l = this.makeLink(from, sig.sid, true);
        await this.negotiate(l);
        this.sendState(from);
      } else if (sig.type === "offer") {
        let l = this.links.get(from);
        if (l && sig.sid && l.sid && l.sid !== sig.sid) {
          this.closeLink(l);
          l = undefined;
        }
        if (!l) {
          if (!this.ice) await this.iceServers();
          if (this.state.people.find((p) => p.user_id === from)?.state !== "joined") void this.refresh();
          l = this.makeLink(from, sig.sid, false);
        }
        await this.describe(l, "offer", sig.sdp);
      } else if (sig.type === "answer") {
        const l = this.links.get(from);
        if (l) await this.describe(l, "answer", sig.sdp);
      } else if (sig.type === "ice") {
        const l = this.links.get(from);
        if (!l) return;
        if (l.pc.remoteDescription) await l.pc.addIceCandidate(sig.candidate).catch(() => undefined);
        else l.pendingIce.push(sig.candidate);
      } else if (sig.type === "state") {
        const l = this.links.get(from);
        if (!l) return;
        l.flags = { audio: sig.audio, video: sig.video, screen: sig.screen };
        this.redraw();
      } else if (sig.type === "notes") {
        // The database says who is taking notes; this just brings the news sooner.
        void this.refresh();
      } else if (sig.type === "bye") {
        const l = this.links.get(from);
        if (l) this.closeLink(l);
        const others = s.people.filter((p) => p.user_id !== this.me && p.user_id !== from && (p.state === "joined" || p.state === "ringing"));
        if (!others.length) {
          // Nobody else: the call is over. (Tidy the database too, in case their app couldn't.)
          const id = s.call.id;
          this.finish("Call ended");
          void rpc("call_leave", { p_id: id }).catch(() => undefined);
        } else {
          this.set({ people: s.people.map((p) => (p.user_id === from ? { ...p, state: "left" as const } : p)) });
          this.redraw();
          void this.refresh();
        }
      }
    } catch (e) {
      console.warn("Call signal", e);
    }
  }

  /* ---------------------------------------------------------------- the end */
  private finish(note: string | null) {
    const hadNotes = this.state.hadNotes;
    const callId = this.state.call?.id;
    if (callId && note) this.log("end", { note });
    this.cleanup();
    if (!note) {
      this.state = IDLE;
      this.listeners.forEach((fn) => fn());
      return;
    }
    this.set({ phase: "ended", note, peers: this.state.peers.map((p) => ({ ...p, stream: null })), local: null, minimized: false, camera: false, sharing: false, notesMine: false, hadNotes });
    haptic("light");
    window.clearTimeout(this.clearTimer);
    this.clearTimer = window.setTimeout(() => this.dismiss(), hadNotes ? 4500 : 2500);
  }

  private cleanup() {
    ring.stop();
    window.clearTimeout(this.ringTimer);
    window.clearTimeout(this.connectTimer);
    window.clearTimeout(this.nudgeTimer);
    window.clearInterval(this.beatTimer);
    window.clearInterval(this.meterTimer);
    this.beatTimer = undefined;
    this.meterTimer = undefined;
    for (const l of [...this.links.values()]) this.closeLink(l);
    this.links.clear();
    // The recorder finishes by itself: the last piece is uploaded and the write-up asked for.
    const rec = this.recorder;
    this.recorder = null;
    const ctx = this.actx;
    this.actx = null;
    this.myMeter = null;
    const closeAudio = () => void ctx?.close().catch(() => undefined);
    if (rec) void rec.stop(true).catch(() => undefined).finally(closeAudio);
    else closeAudio();
    for (const t of [this.mic, this.cam, this.screen]) t?.stop();
    if (this.mic) this.out.removeTrack(this.mic);
    this.mic = null;
    this.cam = null;
    this.screen = null;
    if (this.channel) void supabase.removeChannel(this.channel);
    this.channel = null;
    void this.keepAwake(false);
    void audio(false, false);
  }
}

/* -------------------------------------------------------------- helpers */
async function audio(active: boolean, speaker: boolean): Promise<string | null> {
  if (!isNativeApp()) return null;
  try {
    const r = await NorthcroftNative.callAudio({ active, speaker });
    return r.route;
  } catch {
    return null;
  }
}

function haptic(style: "light" | "success" | "warning") {
  if (isNativeApp()) void NorthcroftNative.haptic({ style }).catch(() => undefined);
  else if (style === "warning") navigator.vibrate?.([300, 200, 300]);
}

const AC = () => window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

/** Two short notes when automatic notes start (rising) or stop (falling), so everyone hears it. */
function tone(on: boolean) {
  try {
    const Ctx = AC();
    if (!Ctx) return;
    const ctx = new Ctx();
    const gain = ctx.createGain();
    gain.gain.value = 0.06;
    gain.connect(ctx.destination);
    void ctx.resume().catch(() => undefined);
    const t = ctx.currentTime;
    (on ? [660, 990] : [990, 660]).forEach((f, i) => {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 0.16);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), 900);
  } catch {
    /* no sound: the screen still shows it */
  }
}

/** The ringing sound: a phone ring for an incoming call, a ringback tone while calling. */
const ring = (() => {
  let ctx: AudioContext | null = null;
  let timer: number | undefined;
  let gain: GainNode | null = null;
  const beep = (kind: "incoming" | "outgoing") => {
    if (!ctx || !gain) return;
    const t = ctx.currentTime;
    const tones = kind === "incoming" ? [880, 660] : [440, 480];
    for (const f of tones) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain);
      o.start(t);
      o.stop(t + (kind === "incoming" ? 0.9 : 1.6));
    }
  };
  return {
    start(kind: "incoming" | "outgoing") {
      this.stop();
      try {
        const Ctx = AC();
        if (!Ctx) return;
        ctx = new Ctx();
        gain = ctx.createGain();
        gain.gain.value = kind === "incoming" ? 0.1 : 0.04;
        gain.connect(ctx.destination);
        void ctx.resume().catch(() => undefined);
        beep(kind);
        timer = window.setInterval(() => {
          beep(kind);
          if (kind === "incoming") haptic("warning");
        }, kind === "incoming" ? 2000 : 4000);
      } catch {
        /* no sound: the screen still shows the call */
      }
    },
    stop() {
      window.clearInterval(timer);
      timer = undefined;
      void ctx?.close().catch(() => undefined);
      ctx = null;
      gain = null;
    },
  };
})();

export const calls = new CallEngine();

// For the end-to-end call tests (development builds only).
if (import.meta.env.DEV) (window as unknown as { __calls?: CallEngine }).__calls = calls;
