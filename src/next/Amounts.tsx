// Amounts: what every EI and VO is worth, package by package, with what was submitted and what is
// still an estimate kept apart. The same lines and totals as the team's status summary in Excel.
// An item in the VO log follows the log; the others can be changed here by managers and seniors.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInvalidate } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage, supabase } from "@/lib/supabase";
import { fmtDate } from "@/lib/time";
import type { VoAmount } from "@/lib/voAmounts";
import { useVoAmounts, type AmountGroup, type AmountRow, type AmountState } from "@/lib/voAmounts";
import { amountText, readAmount, shortAmount } from "./figures";
import { Tile } from "./icons";
import { Btn, Card, List, Page, Row, Seg, Sheet, Status, Waiting, say, useDoing } from "./ui";
import { count } from "./words";

type Side = "all" | "submitted" | "estimated";
const STATE: Record<AmountState, { label: string; kind: "good" | "wait" | "plain" }> = {
  submitted: { label: "Submitted", kind: "good" },
  completed: { label: "Ready to submit", kind: "plain" },
  in_progress: { label: "In progress", kind: "wait" },
};
const COLOUR = { submitted: "var(--nx-good)", estimated: "var(--nx-wait)" };

/** Submitted against estimated, as one bar. Omissions make a side smaller, never less than nothing. */
export function MoneySplit({ submitted, estimated }: { submitted: number; estimated: number }) {
  if (submitted <= 0 && estimated <= 0) return null;
  // As shares, not riyals: a small package's bar is as long as a big one's.
  const all = Math.max(submitted, 0) + Math.max(estimated, 0);
  const share = (n: number) => Math.max((n / all) * 100, 1);
  return (
    <div className="nx-split" aria-hidden>
      {submitted > 0 && <i style={{ ["--n" as string]: share(submitted), ["--c" as string]: COLOUR.submitted }} />}
      {estimated > 0 && <i style={{ ["--n" as string]: share(estimated), ["--c" as string]: COLOUR.estimated }} />}
    </div>
  );
}

export default function Amounts() {
  const { canAssign } = useAuth();
  const go = useNavigate();
  const q = useVoAmounts();
  const [side, setSide] = useState<Side>("all");
  const [open, setOpen] = useState<{ row: AmountRow; group: AmountGroup } | null>(null);
  const rows = q.groups.flatMap((g) => g.rows);
  const none = rows.filter((r) => r.submitted == null && r.estimated == null).length;
  const back = () => (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? go(-1) : go("/work"));
  return (
    <Page plain title="Amounts" sub="EIs and VOs, in Saudi riyals" back={back}>
      {q.loading ? (
        <Card><Waiting rows={3} /></Card>
      ) : q.error ? (
        <Card><p className="nx-err" role="alert">{errorMessage(q.error)}</p></Card>
      ) : !rows.length ? (
        <Card><p>No amounts yet. They come from the VO log and the status summary.</p></Card>
      ) : (
        <div className="nx-cols">
          <Card label="All packages">
            <div>
              <div className="nx-big" aria-hidden>{shortAmount(q.all.total)}</div>
              <p className="nx-n">{amountText(q.all.total)} in all</p>
            </div>
            <MoneySplit {...q.all} />
            <dl className="nx-key">
              <div>
                <i style={{ ["--c" as string]: COLOUR.submitted }} />
                <dt>Submitted</dt>
                <dd>{amountText(q.all.submitted)}</dd>
              </div>
              <div>
                <i style={{ ["--c" as string]: COLOUR.estimated }} />
                <dt>In progress, estimated</dt>
                <dd>{amountText(q.all.estimated)}</dd>
              </div>
            </dl>
            <Seg<Side> label="Which amounts" value={side} onChange={setSide} options={[{ value: "all", label: "All" }, { value: "submitted", label: "Submitted" }, { value: "estimated", label: "Estimated" }]} />
            <p>
              {count(rows.length, "item")}
              {none ? `, ${none} without an amount yet` : ""}
              {q.changed && `. Last changed ${fmtDate(q.changed.slice(0, 10), { day: "numeric", month: "long" })}.`}
            </p>
          </Card>
          {q.groups.map((g) => (
            <Package key={g.project.id} g={g} side={side} pick={canAssign ? (row) => setOpen({ row, group: g }) : undefined} />
          ))}
        </div>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.row.ref === "VO" ? "Variation" : open?.row.ref ?? ""}>
        {open && <Edit key={open.row.key} {...open} done={() => setOpen(null)} />}
      </Sheet>
    </Page>
  );
}

function Package({ g, side, pick }: { g: AmountGroup; side: Side; pick?: (r: AmountRow) => void }) {
  const shown = g.rows.filter((r) => side === "all" || r[side] != null);
  if (!shown.length) return null;
  const total = side === "all" ? g.sum.total : g.sum[side];
  return (
    <Card label={g.project.name}>
      <div className="nx-r">
        <Tile n="folder" colour={g.project.color} />
        <span className="nx-g">
          <h2>{g.project.name}</h2>
          <small>{count(shown.length, "item")}</small>
        </span>
        <b className="nx-n nx-sum">{amountText(total)}</b>
      </div>
      {side === "all" && <MoneySplit {...g.sum} />}
      {(["vo", "ei"] as const).map((part) => {
        const list = shown.filter((r) => r.part === part);
        if (!list.length) return null;
        return (
          <div key={part}>
            <h3 className="nx-part">{part === "vo" ? "Variations" : "Engineering instructions"}</h3>
            <List>
              {list.map((r) => (
                <Line key={r.key} r={r} pick={pick} />
              ))}
            </List>
          </div>
        );
      })}
    </Card>
  );
}

function Line({ r, pick }: { r: AmountRow; pick?: (r: AmountRow) => void }) {
  const n = r.submitted ?? r.estimated;
  const s = STATE[r.state];
  return (
    <Row
      title={r.ref === "VO" ? r.subject : r.ref}
      sub={r.ref === "VO" ? undefined : r.subject}
      under={
        <span className="nx-money">
          <Status kind={s.kind}>{s.label}</Status>
          {n == null ? <small>No amount yet</small> : <b className="nx-n">{amountText(n)}</b>}
        </span>
      }
      onClick={pick ? () => pick(r) : undefined}
      to={!pick && r.vo ? `/ei/${r.vo.id}` : undefined}
    />
  );
}

/** Change a line. What the log says is changed in the log, so there's one place for each figure. */
function Edit({ row, group, done }: { row: AmountRow; group: AmountGroup; done: () => void }) {
  const go = useNavigate();
  const invalidate = useInvalidate();
  const { busy, error, setError, run } = useDoing();
  const { line, vo } = row;
  const fromLog = !!vo && (vo.submitted_value != null || row.state === "submitted");
  const now = row.submitted ?? row.estimated;
  const [text, setText] = useState(now == null ? "" : String(Math.round(now * 100) / 100));
  const [state, setState] = useState<AmountState>(row.state);

  async function save() {
    const typed = readAmount(text);
    if (typed === undefined) return setError("Type the amount as a number, with a minus for an omission.");
    // Untouched: keep the file's own decimals.
    const amount = typed != null && now != null && Math.abs(typed - now) < 0.005 ? now : typed;
    const figure = state === "submitted" ? { submitted: amount, estimated: null } : { submitted: null, estimated: amount };
    await run("save", async () => {
      const { data, error: e } = line
        ? await supabase.from("vo_amounts").update({ ...figure, status: state }).eq("id", line.id).select("id")
        : await supabase.from("vo_amounts").insert({ ...figure, status: state, project_id: group.project.id, part: row.part, ref: row.ref, title: row.title, variation_id: vo!.id }).select("id");
      if (e) throw e;
      if (!data?.length) throw new Error("That didn't save. Close this and try again.");
      await invalidate("vo_amounts");
      say("Saved");
      done();
    }, errorMessage);
  }
  async function takeOff(l: VoAmount) {
    await run("off", async () => {
      const { error: e } = await supabase.from("vo_amounts").delete().eq("id", l.id);
      if (e) throw e;
      await invalidate("vo_amounts");
      done();
      say("Taken off the list", {
        undo: () => {
          const { updated_at: _, ...rest } = l;
          void supabase.from("vo_amounts").insert(rest).then(({ error: x }) => (x ? say(errorMessage(x), { bad: true }) : void invalidate("vo_amounts")));
        },
      });
    }, errorMessage);
  }

  return (
    <>
      <p>{row.title}</p>
      {vo ? (
        <div className="nx-hd">
          <Status kind={STATE[row.state].kind}>{STATE[row.state].label}</Status>
          <span className="side">From the VO log</span>
        </div>
      ) : (
        <Seg<AmountState> label="Status" value={state} onChange={setState} options={[{ value: "in_progress", label: "In progress" }, { value: "completed", label: "Ready" }, { value: "submitted", label: "Submitted" }]} />
      )}
      {fromLog ? (
        <div>
          <div className="nx-big m">{now == null ? "No amount yet" : amountText(now)}</div>
          <p>{now == null ? "Add what was submitted in the VO log." : "This figure is kept in the VO log. Change it there."}</p>
        </div>
      ) : (
        <label style={{ display: "grid", gap: 7 }}>
          <small>{state === "submitted" ? "Submitted amount" : "Estimated amount"}, in riyals. Use a minus for an omission.</small>
          <input type="text" inputMode="text" autoComplete="off" value={text} placeholder="0.00" onChange={(e) => (setError(null), setText(e.target.value))} onKeyDown={(e) => e.key === "Enter" && void save()} />
        </label>
      )}
      {error && <p className="nx-err" role="alert">{error}</p>}
      {!fromLog && <Btn wide busy={busy === "save"} onClick={() => void save()}>Save</Btn>}
      {vo && <Btn quiet={!fromLog} wide disabled={!!busy} onClick={() => go(`/vo-log/full?vo=${vo.id}&from=ei`)}>Open in the VO log</Btn>}
      {!vo && line && <Btn quiet wide busy={busy === "off"} onClick={() => void takeOff(line)}>Take off the list</Btn>}
    </>
  );
}
