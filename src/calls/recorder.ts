// Automatic call notes: records the call on the phone of whoever turned notes on.
//
// Everyone's sound (this phone's microphone and each other person as heard here) is mixed into one
// recording, cut into pieces of a few minutes. Each piece is uploaded to the private files bucket
// under calls/<call id>/ (only people on the call can reach it) together with a note of who was
// speaking when. The call-notes function writes each piece out, deletes the audio, and at the end
// puts the summary, decisions, actions and transcript on the call.
import { supabase } from "@/lib/supabase";

/** A new piece every four minutes: small uploads, and little is lost if the phone drops out. */
const PIECE_MS = 4 * 60_000;

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const options = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus"];
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
}
const extFor = (mime: string) => (mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm");

type Spoke = [from: number, to: number, who: string];

export class NotesRecorder {
  static supported() {
    return !!pickMime();
  }

  private dest: MediaStreamAudioDestinationNode;
  /** Everyone's sound goes through here: evens out loud and quiet voices and stops the mix clipping. */
  private mix: AudioNode;
  private sources = new Set<AudioNode>();
  private rec: MediaRecorder | null = null;
  private timer: number | undefined;
  private pieceStart = 0;
  private spoke: Spoke[] = [];
  private open = new Map<string, number>();
  private uploads: Promise<unknown>[] = [];
  private stopping = false;
  private whenStopped: (() => void) | null = null;
  private mime = pickMime();

  constructor(
    ctx: AudioContext,
    private callId: string,
    private me: string,
    /** When the call connected: pieces are placed on the call's own clock. */
    private callStart: number,
  ) {
    this.dest = ctx.createMediaStreamDestination();
    // One channel is plenty for speech and halves the upload.
    try {
      this.dest.channelCount = 1;
      this.dest.channelCountMode = "explicit";
    } catch {
      /* the browser keeps its own layout */
    }
    let mix: AudioNode = this.dest;
    try {
      const squash = ctx.createDynamicsCompressor();
      squash.connect(this.dest);
      mix = squash;
    } catch {
      /* straight into the recording */
    }
    this.mix = mix;
  }

  /** Add someone's sound to the recording. */
  add(node: AudioNode) {
    if (this.sources.has(node)) return;
    try {
      node.connect(this.mix);
      this.sources.add(node);
    } catch {
      /* that person just won't be in the recording */
    }
  }

  start() {
    this.begin();
  }

  private begin() {
    const rec = new MediaRecorder(this.dest.stream, { mimeType: this.mime, audioBitsPerSecond: 24_000 });
    const chunks: Blob[] = [];
    const started = Date.now();
    this.rec = rec;
    this.pieceStart = started;
    this.spoke = [];
    this.open.clear();
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onstop = () => {
      window.clearTimeout(this.timer);
      const seconds = (Date.now() - started) / 1000;
      this.tick([]);
      const spoke = this.spoke;
      const last = this.stopping;
      this.uploads.push(this.upload(new Blob(chunks, { type: this.mime.split(";")[0] }), started, seconds, spoke, last).catch(() => undefined));
      if (last) this.whenStopped?.();
      else this.begin();
    };
    rec.start(1000);
    this.timer = window.setTimeout(() => {
      if (rec.state === "recording") rec.stop();
    }, PIECE_MS);
  }

  /** Called a few times a second with whoever is speaking right now. */
  tick(talking: string[]) {
    if (!this.pieceStart) return;
    const t = Math.round(((Date.now() - this.pieceStart) / 1000) * 10) / 10;
    for (const id of talking) if (!this.open.has(id)) this.open.set(id, t);
    for (const [id, from] of [...this.open]) {
      if (talking.includes(id)) continue;
      this.open.delete(id);
      if (t - from < 0.3) continue;
      // A short pause in the same person's speech is still the same turn.
      const prev = [...this.spoke].reverse().find((s) => s[2] === id);
      if (prev && from - prev[1] < 0.8) prev[1] = t;
      else this.spoke.push([from, t, id]);
    }
  }

  /** Stop recording, upload what's left, and (when `finish`) ask for the write-up. */
  async stop(finish: boolean) {
    if (this.stopping) return;
    this.stopping = true;
    window.clearTimeout(this.timer);
    const rec = this.rec;
    await new Promise<void>((resolve) => {
      if (rec && rec.state !== "inactive") {
        this.whenStopped = resolve;
        // If the recorder never reports back (the audio was torn down first), don't wait forever.
        window.setTimeout(resolve, 3000);
        rec.stop();
      } else resolve();
    });
    await Promise.allSettled(this.uploads);
    for (const s of this.sources) {
      try {
        s.disconnect(this.mix);
      } catch {
        /* already gone */
      }
    }
    this.sources.clear();
    if (finish) await supabase.functions.invoke("call-notes", { body: { action: "finish", call_id: this.callId } }).catch(() => undefined);
  }

  private async upload(blob: Blob, started: number, seconds: number, spoke: Spoke[], last: boolean) {
    if (blob.size < 600 || seconds < 1) return;
    const seq = Math.max(0, Math.round((started - this.callStart) / 1000));
    const path = `calls/${this.callId}/${this.me}/${seq}.${extFor(this.mime)}`;
    const up = await supabase.storage.from("files").upload(path, blob, { contentType: this.mime.split(";")[0], upsert: false });
    if (up.error) throw up.error;
    const { error } = await supabase.rpc("call_recording_add", { p_id: this.callId, p_seq: seq, p_path: path, p_offset: seq, p_seconds: Math.round(seconds * 10) / 10, p_speakers: spoke });
    if (error) throw error;
    // Write this piece out now; the last one is covered by the write-up itself.
    if (!last) void supabase.functions.invoke("call-notes", { body: { action: "segment", call_id: this.callId, seq } }).catch(() => undefined);
  }
}
