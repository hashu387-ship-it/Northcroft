import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChartNoAxesColumn, CircleCheck, CircleDashed, Clock3, ExternalLink, FileSpreadsheet, RefreshCw } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useInvalidate, useProjectMap, useSettings } from "@/lib/api";
import { errorMessage } from "@/lib/supabase";
import { fmtDate, fmtDateTime, timeAgo } from "@/lib/time";
import { FLOOR_COLOURS, floorColour, nameColour, pctText, stage, trackerCall, usePersonFor, useTrackerHistory, useTrackers, type Tracker, type TrackerData, type TrackerPerson } from "@/lib/trackers";
import { Avatar, Empty, useToast } from "@/components/ui";
import "@/styles/tracker.css";

/** "just now", "5m ago", "3h ago", "yesterday", "on Mon", "on 12 Oct". */
function whenText(ts: string) {
  const t = timeAgo(ts);
  if (t === "now") return "just now";
  if (/^\d+[mh]$/.test(t)) return `${t} ago`;
  if (t === "Yesterday") return "yesterday";
  return `on ${t}`;
}

const STAGE = {
  done: { label: "Done", tone: "done", Icon: CircleCheck },
  going: { label: "Under way", tone: "going", Icon: Clock3 },
  todo: { label: "Not started", tone: "todo", Icon: CircleDashed },
  na: { label: "N/A", tone: "na", Icon: CircleDashed },
} as const;

function StageTag({ pct, na, compact }: { pct: number | null; na?: boolean; compact?: boolean }) {
  const s = STAGE[stage(pct, na)];
  return (
    <span className={`xlt-stage ${s.tone}`}>
      <s.Icon aria-hidden />
      {!compact && s.label}
    </span>
  );
}

/** The big overall figure: a ring that fills to the sheet's own overall percentage. */
function Ring({ value, size = 132 }: { value: number | null; size?: number }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="xlt-ring" style={{ width: size, height: size }} role="img" aria-label={`Overall progress ${pctText(value)}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} className="track" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="fill"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${(v / 100) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="xlt-ring-text">
        <b>{pctText(value)}</b>
        <span>Overall</span>
      </div>
    </div>
  );
}

function Bar({ value, label, colour }: { value: number | null; label: string; colour?: string }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className="xlt-bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${v}%`, background: colour }} />
    </div>
  );
}

/** Packages done, under way and not started, as one bar split in three (counts, not progress). */
function StageBar({ done, going, todo }: { done: number; going: number; todo: number }) {
  const parts = [
    { k: "done", n: done, label: "done" },
    { k: "going", n: going, label: "under way" },
    { k: "todo", n: todo, label: "not started" },
  ].filter((p) => p.n > 0);
  if (!parts.length) return null;
  return (
    <div className="xlt-stagebar" role="img" aria-label={`Packages: ${parts.map((p) => `${p.n} ${p.label}`).join(", ")}`}>
      {parts.map((p) => (
        <i key={p.k} className={p.k} style={{ flexGrow: p.n }} title={`${p.n} ${p.n === 1 ? "package" : "packages"} ${p.label}`} />
      ))}
    </div>
  );
}

/** One person: their photo if the name matches someone in the team exactly, or their initials. */
function Who({ name, size = 28 }: { name: string; size?: number }) {
  const personFor = usePersonFor();
  const p = personFor(name);
  const fallback = useMemo(() => ({ full_name: name, short_name: name.split(" ")[0] ?? name, color: nameColour(name) }), [name]);
  return <Avatar person={p ?? fallback} size={size} title={name} />;
}

/** The width an element is drawn at, so the chart's text and dots stay their real size on a phone. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Progress day by day: the overall figure as the bold line, each floor as a thin line in its colour. */
function History({ trackerId, zones }: { trackerId: string; zones: string[] }) {
  const { data = [] } = useTrackerHistory(trackerId);
  const [ref, W] = useWidth<HTMLDivElement>();
  const pts = data.filter((d) => d.overall != null);
  if (pts.length < 2) {
    return (
      <div ref={ref} className="xlt-hist">
        <p className="muted small" style={{ margin: 0 }}>The lines fill in day by day as the sheet changes. Each day keeps its last figure.</p>
      </div>
    );
  }
  const first = pts[0], last = pts[pts.length - 1];
  const H = 190, P = { l: 38, r: 14, t: 14, b: 26 };
  const iw = Math.max(10, W - P.l - P.r), ih = H - P.t - P.b;
  const x = (i: number) => P.l + (i / (pts.length - 1)) * iw;
  const y = (v: number) => P.t + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const path = (vals: (number | null)[]) => {
    let d = "", pen = false;
    vals.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  // Floor lines only when the days carry floor figures and there are few enough floors to colour.
  const floorLines = zones.length > 0 && zones.length <= FLOOR_COLOURS && pts.some((d) => d.zones?.length)
    ? zones.map((z, zi) => ({ z, colour: floorColour(zi, zones.length), d: path(pts.map((d) => d.zones?.find((x) => x.name === z)?.pct ?? null)) }))
    : [];
  const slot = iw / (pts.length - 1);
  return (
    <div ref={ref} className="xlt-hist">
      {floorLines.length > 0 && (
        <div className="xlt-legend small" aria-hidden>
          <span><i className="overall" />Overall</span>
          {floorLines.map((f) => (
            <span key={f.z}><i style={{ background: f.colour }} />{f.z}</span>
          ))}
        </div>
      )}
      {W > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall progress went from ${pctText(first.overall)} on ${fmtDate(first.day)} to ${pctText(last.overall)} on ${fmtDate(last.day)}`}>
          {[0, 50, 100].map((g) => (
            <g key={g}>
              <line x1={P.l} x2={W - P.r} y1={y(g)} y2={y(g)} className="grid" />
              <text x={P.l - 8} y={y(g) + 4} className="axis" textAnchor="end">
                {g}%
              </text>
            </g>
          ))}
          {floorLines.map((f) => (
            <path key={f.z} d={f.d} className="fline" fill="none" style={{ stroke: f.colour }} />
          ))}
          <path d={path(pts.map((d) => d.overall))} className="line" fill="none" />
          {pts.map((d, i) => (
            <g key={d.day} className="pt">
              <circle cx={x(i)} cy={y(d.overall!)} r={i === pts.length - 1 ? 4.5 : 3} className="dot" />
              {/* A wide invisible target, so each day is easy to point at or tap. */}
              <rect x={x(i) - slot / 2} y={P.t} width={Math.max(14, slot)} height={ih} className="hit">
                <title>
                  {[`${fmtDate(d.day, { weekday: "short", day: "numeric", month: "short" })}: overall ${pctText(d.overall)}`]
                    .concat(floorLines.length ? (d.zones ?? []).map((z) => `${z.name} ${pctText(z.pct)}`) : [])
                    .join("\n")}
                </title>
              </rect>
            </g>
          ))}
          <text x={P.l} y={H - 6} className="axis">
            {fmtDate(first.day)}
          </text>
          <text x={W - P.r} y={H - 6} className="axis" textAnchor="end">
            {fmtDate(last.day)}
          </text>
          <text x={x(pts.length - 1)} y={y(last.overall!) - 10} className="val" textAnchor="end">
            {pctText(last.overall)}
          </text>
        </svg>
      )}
    </div>
  );
}

function PersonRow({ person, zones }: { person: TrackerPerson; zones: string[] }) {
  // Their work, package by package, with each floor's figure.
  const byPkg = useMemo(() => {
    const m = new Map<string, TrackerPerson["items"]>();
    for (const it of person.items) {
      if (!m.has(it.pkg)) m.set(it.pkg, []);
      m.get(it.pkg)!.push(it);
    }
    return [...m.entries()];
  }, [person.items]);
  const [open, setOpen] = useState(false);
  return (
    <div className={`xlt-person${open ? " open" : ""}`}>
      <button type="button" className="xlt-person-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Who name={person.name} size={34} />
        <span className="grow" style={{ minWidth: 0 }}>
          <b className="xlt-person-name">{person.name}</b>
          <span className="muted small">
            {byPkg.length} {byPkg.length === 1 ? "package" : "packages"}
          </span>
        </span>
        <span className="xlt-counts" aria-label={`${person.done} done, ${person.going} under way, ${person.todo} not started`}>
          {person.done > 0 && <span className="xlt-stage done"><CircleCheck aria-hidden />{person.done}</span>}
          {person.going > 0 && <span className="xlt-stage going"><Clock3 aria-hidden />{person.going}</span>}
          {person.todo > 0 && <span className="xlt-stage todo"><CircleDashed aria-hidden />{person.todo}</span>}
        </span>
      </button>
      {open && (
        <ul className="xlt-person-list">
          {byPkg.map(([pkg, items]) => (
            <li key={pkg}>
              <span className="small bold">{pkg}</span>
              <span className="xlt-chips">
                {items.map((it, i) => (
                  <span
                    key={i}
                    className={`xlt-chip ${stage(it.pct, it.na)}`}
                    title={`${it.zone ?? pkg}: ${pctText(it.pct, it.na)}`}
                    style={it.zone && zones.includes(it.zone) ? { ["--fc" as string]: floorColour(zones.indexOf(it.zone), zones.length) } : undefined}
                  >
                    {it.zone ? <em>{shortZone(it.zone, zones)}</em> : null}
                    {pctText(it.pct, it.na)}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Ground Floor" to "GF", "1st Floor" to "1F", for the small chips. Long names keep a short form. */
function shortZone(z: string, all: string[]) {
  const m = /^(\d+)(st|nd|rd|th)\s+floor$/i.exec(z);
  if (m) return `${m[1]}F`;
  if (/^ground\s+floor$/i.test(z)) return "GF";
  if (/^basement/i.test(z)) return "B" + (z.match(/\d+/)?.[0] ?? "");
  if (/^roof/i.test(z)) return "Roof";
  const short = z.length > 9 ? z.slice(0, 8) + "." : z;
  return all.filter((a) => a.slice(0, 8) === z.slice(0, 8)).length > 1 ? z : short;
}

function Packages({ data }: { data: TrackerData }) {
  const cols = data.zones.length;
  return (
    <div className="xlt-grid" style={{ ["--zones" as string]: cols }} role="table" aria-label="Packages by floor">
      <div className="xlt-row head" role="row">
        <span role="columnheader">Package</span>
        {data.zones.map((z, zi) => (
          <span key={z} role="columnheader" className="zone" title={z} style={{ ["--fc" as string]: floorColour(zi, cols) }}>
            <i aria-hidden />
            {shortZone(z, data.zones)}
          </span>
        ))}
        <span role="columnheader" className="ovr">Overall</span>
      </div>
      {data.packages.map((p, i) => (
        <div className="xlt-row" role="row" key={`${p.no ?? ""}-${p.name}-${i}`}>
          <span className="pkg" role="cell">
            <span className="pkg-name">
              {p.no && <em>{p.no}</em>}
              {p.name}
            </span>
            {p.remarks && <span className="faint tiny ellipsis">{p.remarks}</span>}
          </span>
          {data.zones.map((z, zi) => {
            const c = p.cells[zi];
            const st = c ? stage(c.pct, c.na) : "empty";
            const label = c ? `${z}: ${pctText(c.pct, c.na)}${c.who ? `, ${c.who}` : ""}` : `${z}: nothing`;
            return (
              <span
                key={z}
                role="cell"
                className={`cell ${st}`}
                style={{ ["--fc" as string]: floorColour(zi, cols), ...(c?.pct != null ? { ["--p" as string]: Math.max(0, Math.min(100, c.pct)) } : {}) }}
                title={label}
                aria-label={label}
                data-zone={shortZone(z, data.zones)}
              >
                {c ? pctText(c.pct, c.na) : ""}
              </span>
            );
          })}
          <span className="ovr" role="cell">
            <b>{pctText(p.overall, p.overall_na)}</b>
            <StageTag pct={p.overall} na={p.overall_na} compact />
          </span>
        </div>
      ))}
    </div>
  );
}

export function TrackerView({ tracker, showProject }: { tracker: Tracker; showProject?: { id: string; name: string } | null }) {
  const { isManager } = useAuth();
  const toast = useToast();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState(false);
  const settings = useSettings().data;
  const d = tracker.data;
  // Only "live" while the every-minute check actually runs: Microsoft connected and the tracker shown.
  const paused = settings ? !settings.ms_connected_at : false;
  const liveState = tracker.status === "error" ? "error" : paused || !tracker.active ? "paused" : tracker.status;

  async function checkNow() {
    setBusy(true);
    try {
      const out = await trackerCall<{ changed: number; error: string | null }>("sync", { tracker_id: tracker.id, force: isManager });
      await invalidate("trackers", "tracker_history");
      if (out.error) toast(out.error, "error");
      else toast(out.changed ? "Read the latest figures from Excel" : "Already up to date", "info");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="xlt stack">
      <section className="glass card xlt-head">
        <div className="row xlt-head-row" style={{ gap: 12, alignItems: "flex-start" }}>
          <span className="xlt-icon" aria-hidden>
            <FileSpreadsheet />
          </span>
          <div className="grow" style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0 }}>{tracker.title}</h2>
            {d?.heading && d.heading !== tracker.title && <div className="muted small">{d.heading}</div>}
            <div className="xlt-live small">
              <span className={`xlt-dot ${liveState}`} aria-hidden />
              {liveState === "error" ? (
                <span>Not updating right now</span>
              ) : liveState === "paused" ? (
                <span>{paused ? "Paused: Microsoft isn't connected" : "Hidden, so not being checked"}</span>
              ) : (
                <span>Live from Excel, checked every minute</span>
              )}
              {tracker.file_changed_at && (
                <span className="muted" title={fmtDateTime(tracker.file_changed_at)}>
                  · Last change {whenText(tracker.file_changed_at)}
                  {tracker.file_changed_by ? ` by ${tracker.file_changed_by}` : ""}
                </span>
              )}
            </div>
            {showProject && (
              <Link className="small" to={`/projects/${showProject.id}/tracker`}>
                {showProject.name}
              </Link>
            )}
          </div>
          <div className="row wrap xlt-actions" style={{ gap: 6 }}>
            {tracker.web_url && (
              <a className="btn small" href={tracker.web_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Open in Excel
              </a>
            )}
            <button className="btn small ghost" type="button" onClick={checkNow} disabled={busy} aria-label="Check the Excel file now">
              <RefreshCw className={busy ? "spin" : undefined} /> {busy ? "Checking..." : "Check now"}
            </button>
          </div>
        </div>
        {tracker.status === "error" && tracker.error && (
          <div className="xlt-alert small" role="status">
            <AlertTriangle aria-hidden /> <span>{tracker.error}</span>
          </div>
        )}
      </section>

      {!d ? (
        <div className="glass card">
          <Empty icon={<FileSpreadsheet />} title={tracker.status === "error" ? "Couldn't read the sheet yet" : "Reading the Excel file"}>
            {tracker.status === "error" ? "The figures show here as soon as the file can be read." : "The figures appear here in a moment."}
          </Empty>
        </div>
      ) : (
        <>
          <div className="xlt-top">
            <section className="glass card xlt-overall">
              <Ring value={d.overall} />
              <div className="xlt-tally">
                <div><b>{d.counts.done}</b><span className="xlt-stage done"><CircleCheck aria-hidden />Done</span></div>
                <div><b>{d.counts.going}</b><span className="xlt-stage going"><Clock3 aria-hidden />Under way</span></div>
                <div><b>{d.counts.todo}</b><span className="xlt-stage todo"><CircleDashed aria-hidden />Not started</span></div>
                <StageBar done={d.counts.done} going={d.counts.going} todo={d.counts.todo} />
                <p className="faint tiny" style={{ margin: 0 }}>
                  {d.counts.packages} packages{d.counts.na ? `, ${d.counts.na} not applicable` : ""}. Figures are Excel's own.
                </p>
              </div>
            </section>
            {d.zones.length > 0 && (
              <section className="glass card xlt-zones">
                <h3>By floor</h3>
                <div className="stack" style={{ gap: 10 }}>
                  {d.zones.map((z, i) => (
                    <div key={z} className="xlt-zone" title={`${z}: ${pctText(d.zone_totals[i])}`}>
                      <span className="name">{z}</span>
                      <Bar value={d.zone_totals[i]} label={`${z} ${pctText(d.zone_totals[i])}`} colour={floorColour(i, d.zones.length)} />
                      <b>{pctText(d.zone_totals[i])}</b>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <section className="glass card">
            <div className="card-head">
              <h3>Packages</h3>
              <span className="xlt-key small" aria-hidden>
                <span className="xlt-stage done"><CircleCheck />Done</span>
                <span className="xlt-stage going"><Clock3 />Under way</span>
                <span className="xlt-stage todo"><CircleDashed />Not started</span>
              </span>
            </div>
            <Packages data={d} />
          </section>

          {d.people.length > 0 && (
            <section className="glass card">
              <div className="card-head">
                <h3>Who's on what</h3>
                <span className="muted small">Tap a name for their floors</span>
              </div>
              <div className="xlt-people">
                {d.people.map((p) => (
                  <PersonRow key={p.name} person={p} zones={d.zones} />
                ))}
              </div>
            </section>
          )}

          <section className="glass card">
            <div className="card-head">
              <h3>Progress over time</h3>
            </div>
            <History trackerId={tracker.id} zones={d.zones} />
          </section>
        </>
      )}
    </div>
  );
}

/** A small card for Home: the overall figure and each floor as a thin bar. */
export function TrackerMini({ tracker, to }: { tracker: Tracker; to: string }) {
  const d = tracker.data;
  return (
    <Link to={to} className="xlt-mini">
      <div className="row" style={{ gap: 10 }}>
        <span className="grow" style={{ minWidth: 0 }}>
          <b className="ellipsis" style={{ display: "block" }}>{tracker.title}</b>
          <span className="muted tiny">
            {tracker.status === "error"
              ? "Not updating right now"
              : tracker.file_changed_at
                ? `Changed ${whenText(tracker.file_changed_at)}${tracker.file_changed_by ? ` by ${tracker.file_changed_by.split(" ")[0]}` : ""}`
                : "Reading the Excel file"}
          </span>
        </span>
        <span className="xlt-mini-pct">{pctText(d?.overall ?? tracker.overall)}</span>
      </div>
      <Bar value={d?.overall ?? tracker.overall} label={`${tracker.title} overall ${pctText(d?.overall ?? tracker.overall)}`} />
      {d && d.zones.length > 0 && (
        <div className="xlt-mini-zones">
          {d.zones.map((z, i) => (
            <span key={z} title={`${z}: ${pctText(d.zone_totals[i])}`}>
              <i style={{ height: `${Math.max(4, Math.min(100, d.zone_totals[i] ?? 0))}%`, background: floorColour(i, d.zones.length) }} />
              <em>{shortZone(z, d.zones)}</em>
            </span>
          ))}
        </div>
      )}
    </Link>
  );
}

/** Home: every live tracker's overall figure and floors, each opening its full view. Hidden when there are none. */
export function TrackersHomeCard() {
  const { data = [] } = useTrackers();
  const projects = useProjectMap();
  const live = data.filter((t) => t.active);
  if (!live.length) return null;
  return (
    <div className="glass card">
      <div className="card-head">
        <h2 className="tone-blue">
          <ChartNoAxesColumn /> Progress trackers
        </h2>
        <span className="muted tiny">Live from Excel</span>
      </div>
      {live.map((t) => (
        <TrackerMini key={t.id} tracker={t} to={t.project_id && projects.get(t.project_id) ? `/projects/${t.project_id}/tracker` : `/trackers/${t.id}`} />
      ))}
    </div>
  );
}
