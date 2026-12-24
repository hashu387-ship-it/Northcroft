// The files of an EI: one folder at a time, what can be done with a file, and the step that puts the
// chosen files in Submitted.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { DropZone } from "@/components/DropZone";
import { AskPreviewWhenSeen, usePreviewUpdates } from "@/components/FilePreview";
import { useOpenFile } from "@/components/useOpenFile";
import { useInvalidate, usePeople } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { driveCall } from "@/lib/drive";
import { deleteAttachment, fileKind, isImage, isOnDrive } from "@/lib/files";
import { fileSize } from "@/lib/format";
import { isVideo, needsPreview } from "@/lib/previews";
import { setSubmissionStatus } from "@/lib/submissions";
import { errorMessage, supabase } from "@/lib/supabase";
import type { Attachment } from "@/lib/types";
import { PLACE, isKept, sentGroups, type Place } from "./ei";
import { Icon, Tile } from "./icons";
import { dayWords } from "./target";
import { Btn, Card, List, Page, Sheet, Waiting, say, useDoing } from "./ui";
import { eiPath, keepSubmitted, useEiUpload, type Ei } from "./useEi";
import { count, sinceWords } from "./words";

const nameOf = (a: Attachment) => a.name.split("/").filter(Boolean).pop() || a.name;

function Sign({ a, url }: { a: Attachment; url?: string }) {
  if (url) return <img className="nx-shot" src={url} alt="" loading="lazy" decoding="async" />;
  const k = fileKind(a);
  if (k === "sheet") return <Tile n="xl" tone="excel" />;
  if (k === "drawing") return <Tile n="draw" tone="teal" />;
  if (isImage(a)) return <Tile n="photo" tone="cyan" />;
  if (isVideo(a)) return <Tile n="film" tone="slate" />;
  return <Tile n="paper" tone={k === "pdf" ? "bronze" : "slate"} />;
}

/** A file: tap it to open it, the dots for everything else. */
function FileRow({ a, ei, photos, onMore, from }: { a: Attachment; ei: Ei; photos: Attachment[]; onMore?: (a: Attachment) => void; from?: string }) {
  const people = usePeople();
  const open = useOpenFile();
  const who = people.get(a.uploaded_by)?.short_name;
  const bits = [from, a.version > 1 && `version ${a.version}`, who && `${who}, ${sinceWords(a.created_at)}`, a.size != null && fileSize(a.size)].filter(Boolean).join(", ");
  return (
    <div className="nx-frow">
      <button type="button" className="nx-row line" onClick={() => void open(a, isImage(a) ? photos : undefined)}>
        <Sign a={a} url={ei.urls[a.path]} />
        <span className="nx-g">
          <b>{nameOf(a)}</b>
          <small>{bits.replace(/^./, (c) => c.toUpperCase())}</small>
        </span>
      </button>
      {onMore && (
        <button type="button" className="nx-more" aria-label={`Move or delete ${nameOf(a)}`} onClick={() => onMore(a)}>
          <Icon n="more" />
        </button>
      )}
      {needsPreview(a) && <AskPreviewWhenSeen a={a} />}
    </div>
  );
}

/* ---------------------------------------------------------------- one folder */

export function EiFolder({ ei, place, back }: { ei: Ei; place: Place; back: () => void }) {
  const go = useNavigate();
  const { docs, work, other, sent } = ei.folders;
  const [more, setMore] = useState<Attachment | null>(null);
  const [choose, setChoose] = useState(false);
  usePreviewUpdates();
  const me = useMe();
  const canTouch = (a: Attachment) => a.variation_id === ei.id && (isKept(a) ? ei.plans : ei.edits || a.uploaded_by === me.id);
  const rows = (list: Attachment[], from?: (a: Attachment) => string) => {
    const photos = list.filter(isImage);
    return <List>{list.map((a) => <FileRow key={a.id} a={a} ei={ei} photos={photos} from={from?.(a)} onMore={canTouch(a) ? setMore : undefined} />)}</List>;
  };
  const groups = sentGroups(ei.vo?.submissions, sent);
  const own = place === "docs" ? docs : work;
  return (
    <Page plain title={PLACE[place].name} sub={`${ei.ref} ${ei.project?.name ?? ""}`} back={back}>
      <div className="nx-narrow">
        {ei.filesLoading ? (
          <Card><Waiting rows={4} /></Card>
        ) : place === "sent" ? (
          <>
            {!groups.length && <Card><p>{ei.submitted ? "No files have been put here yet." : `Nothing has gone in yet. When it's marked as submitted, the files that went in are kept here.`}</p>{ei.submitted && ei.edits && <Btn wide icon="plus" onClick={() => setChoose(true)}>Choose what was sent</Btn>}</Card>}
            {groups.map((g, i) => (
              <Card key={g.key} label={g.rev ?? "Submitted"}>
                <div className="nx-r">
                  <Tile n="sub" tone="good" />
                  <div className="nx-g">
                    <h2 className="nx-h2">{g.sent ? `Sent ${dayWords(g.sent)}` : g.key === "lost" ? "From an earlier submission" : "Submitted"}</h2>
                    <p>{[g.rev, g.files.length ? count(g.files.length, "file") : "no files kept yet"].filter(Boolean).join(", ")}</p>
                  </div>
                </div>
                {g.files.length > 0 && rows(g.files)}
                {g.replies.length > 0 && <div><h3 className="nx-part">ECJV's reply</h3>{rows(g.replies)}</div>}
                {i === 0 && g.key !== "lost" && ei.submitted && ei.edits && <Btn quiet={!!g.files.length} wide icon="plus" onClick={() => setChoose(true)}>{g.files.length ? "Add another file that was sent" : "Choose what was sent"}</Btn>}
              </Card>
            ))}
            {groups.length > 0 && !ei.plans && <p className="nx-say1"><Icon n="lock" /> What was submitted stays. {ei.leader} can take a file off.</p>}
          </>
        ) : (
          <AddHere ei={ei} place={place}>
            {own.length ? rows(own) : <p>{place === "docs" ? "Nothing here yet. Put the EI, its drawings and its letters here." : "Nothing here yet. BOQs, take-offs and drafts go here."}</p>}
            {place === "work" && other.length > 0 && <div><h3 className="nx-part">On its task</h3>{rows(other, (a) => (a.submission_id ? "on the submission" : "on the task"))}</div>}
          </AddHere>
        )}
      </div>
      <FileSheet a={more} ei={ei} onClose={() => setMore(null)} />
      <SendSheet open={choose} onClose={() => setChoose(false)} ei={ei} onDone={() => setChoose(false)} onWorking={() => go(eiPath(ei.id, "work"))} />
    </Page>
  );
}

/** A folder that takes files: the button, dropping them on it, and how far they are. */
function AddHere({ ei, place, children }: { ei: Ei; place: "docs" | "work"; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const up = useEiUpload(ei, place);
  return (
    <DropZone onFiles={(f) => void up.add(f)} disabled={!ei.edits || !!up.now} label={`Drop to add to ${PLACE[place].name}`}>
      <Card label={PLACE[place].name}>
        <p>{PLACE[place].about}</p>
        {children}
        {up.now && <p role="status" className="nx-r" style={{ gap: 9 }}><Icon n="up" /> <span className="nx-g">{up.now}</span></p>}
        {up.errors.map((e) => <p key={e} className="nx-err" role="alert">{e}</p>)}
        {ei.edits ? (
          <>
            <input ref={input} type="file" multiple hidden onChange={(e) => (void up.add(e.target.files ? Array.from(e.target.files) : null), (e.target.value = ""))} />
            <Btn wide icon="up" busy={!!up.now} onClick={() => input.current?.click()}>Add files</Btn>
          </>
        ) : (
          <p>The people on this EI and {ei.leader} add files here.</p>
        )}
      </Card>
    </DropZone>
  );
}

/** Move a file to the other folder, or delete it. */
function FileSheet({ a, ei, onClose }: { a: Attachment | null; ei: Ei; onClose: () => void }) {
  const me = useMe();
  const invalidate = useInvalidate();
  const [last, setLast] = useState<Attachment | null>(null);
  const [sure, setSure] = useState(false);
  const { busy, error, setError, run } = useDoing();
  useEffect(() => {
    if (a) (setLast(a), setSure(false), setError(null));
  }, [a]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = a ?? last;
  const kept = !!f && isKept(f);
  const to = f?.ei_folder === "work" ? "docs" : "work";
  const move = async (file: Attachment, where: "docs" | "work") => {
    const { error: e } = await supabase.rpc("move_ei_file", { p_file: file.id, p_folder: where });
    if (e) throw e;
    await invalidate("attachments", "activity");
    // Its place in Google Drive follows; if Google is slow the app is already right.
    if (isOnDrive(file)) void driveCall("ei_place", { attachment_id: file.id }).catch(() => {});
  };
  if (!f) return null;
  const canDelete = kept ? ei.plans : ei.plans || f.uploaded_by === me.id;
  return (
    <Sheet open={!!a} onClose={onClose} title={nameOf(f)}>
      {error && <p className="nx-err" role="alert">{error}</p>}
      {sure ? (
        <>
          <p>{kept ? "It won't show as submitted any more. The one in Working stays." : isOnDrive(f) ? "It goes to the Google Drive bin, where it can be found for 30 days." : "It can't be brought back."}</p>
          <div className="nx-btns">
            <Btn quiet grow onClick={() => setSure(false)}>Keep it</Btn>
            <Btn grow icon="bin" className="danger" busy={!!busy} onClick={() => void run("bin", async () => {
              await deleteAttachment(f);
              // The database leaves a file it won't let go without saying so.
              const { data } = await supabase.from("attachments").select("id").eq("id", f.id);
              if (data?.length) throw new Error(`Only whoever added it or ${ei.leader} can delete it.`);
              await invalidate("attachments", "activity");
              onClose();
              say(kept ? "Taken off Submitted" : "Deleted");
            }, errorMessage)}>{kept ? "Take it off" : "Delete it"}</Btn>
          </div>
        </>
      ) : (
        <>
          {!f.vo_round && ei.edits && (
            <Btn quiet wide icon="folder" busy={busy === "move"} onClick={() => void run("move", async () => {
              const was = f.ei_folder === "work" ? "work" : "docs";
              await move(f, to);
              onClose();
              say(`Moved to ${PLACE[to].name}`, { undo: () => void move(f, was).catch((e) => say(errorMessage(e), { bad: true })) });
            }, errorMessage)}>Move to {PLACE[to].name}</Btn>
          )}
          {canDelete && <Btn quiet wide icon="bin" disabled={!!busy} onClick={() => setSure(true)}>{kept ? "Take it off Submitted" : "Delete"}</Btn>}
          {!canDelete && <p>Only whoever added it or {ei.leader} can delete it.</p>}
        </>
      )}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- what went in */

/** "It was submitted today": which files went in. Also for one that's in already, to add what was sent. */
export function SendSheet({ open, onClose, ei, onDone, onWorking }: { open: boolean; onClose: () => void; ei: Ei; onDone: () => void; onWorking: () => void }) {
  const invalidate = useInvalidate();
  const [picked, setPicked] = useState<string[]>([]);
  const { busy, error, setError, run } = useDoing();
  const sub = ei.sub?.status === "open" ? ei.sub : null;
  const marks = !ei.submitted && !!sub;
  // The ones in the latest submission already are left out.
  const latest = sentGroups(ei.vo?.submissions, ei.folders.sent)[0];
  const there = new Set((marks ? [] : latest?.files ?? []).map((f) => f.copied_from));
  const list = [...ei.folders.work, ...ei.folders.other].filter((f) => !there.has(f.id));
  useEffect(() => {
    if (open) (setPicked([]), setError(null));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => invalidate("submissions", "variations", "attachments", "activity", "tasks");
  const undo = async () => {
    await setSubmissionStatus(sub!.id, "open");
    await refresh();
    void driveCall("ei_tidy").catch(() => {});
  };
  const save = () =>
    run("send", async () => {
      const chosen = list.filter((f) => picked.includes(f.id));
      if (marks) await setSubmissionStatus(sub!.id, "sent");
      let bad = "";
      let kept = 0;
      if (chosen.length) {
        try {
          const r = await keepSubmitted(ei.id, chosen);
          kept = r.kept;
          if (r.failed.length) bad = r.failed.map((f) => f.name).join(", ");
        } catch (e) {
          bad = `${chosen.length === 1 ? chosen[0].name : "The files"} (${errorMessage(e)})`;
        }
      }
      await refresh();
      onDone();
      const done = marks ? `${ei.ref} is marked as submitted today` : kept ? `${count(kept, "file")} put in Submitted` : "";
      if (bad) say(`${done ? `${done}. ` : ""}Not copied to Submitted: ${bad}. Open Submitted and choose again.`, { bad: true, ms: 12_000 });
      else say(marks && kept ? `${done}, with ${count(kept, "file")}` : done, marks ? { undo: () => void undo().catch((e) => say(errorMessage(e), { bad: true })) } : {});
    }, errorMessage);
  return (
    <Sheet open={open} onClose={() => !busy && onClose()} title={marks ? "Which files went in?" : "Choose what was sent"}>
      <p>{list.length ? "A copy of each goes to Submitted with the date, and stays there." : `There are no ${there.size ? "other " : ""}files in Working.${marks ? " You can add what was sent later." : " Add them there first."}`}</p>
      {list.length > 0 && (
        <div className="nx-list nx-choose">
          {list.map((f) => {
            const on = picked.includes(f.id);
            return (
              <button key={f.id} type="button" role="checkbox" aria-checked={on} className="nx-row line nx-step" disabled={!!busy} onClick={() => setPicked(on ? picked.filter((x) => x !== f.id) : [...picked, f.id])}>
                <span className="nx-tick">{on && <Icon n="check" />}</span>
                <span className="nx-g">
                  <b>{nameOf(f)}</b>
                  <small>{[f.version > 1 && `Version ${f.version}`, sinceWords(f.created_at), f.size != null && fileSize(f.size)].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase())}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {error && <p className="nx-err" role="alert">{error}</p>}
      {marks ? (
        <Btn wide busy={!!busy} icon="check" onClick={() => void save()}>{busy ? (picked.length ? "Copying to Submitted" : "Saving") : picked.length ? `Submitted today, with ${count(picked.length, "file")}` : "Submitted today, no files"}</Btn>
      ) : list.length ? (
        <Btn wide busy={!!busy} disabled={!picked.length} icon="check" onClick={() => void save()}>{busy ? "Copying to Submitted" : picked.length ? `Put ${count(picked.length, "file")} in Submitted` : "Tick the files"}</Btn>
      ) : (
        <Btn wide icon="folder" onClick={onWorking}>Open Working</Btn>
      )}
    </Sheet>
  );
}
