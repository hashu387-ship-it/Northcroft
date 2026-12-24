// The bar at the bottom of every screen: Today, Work, VOs, Times, Team, Chat, and a search that opens out of it.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { openPersonCard } from "@/components/People";
import { useMe } from "@/lib/auth";
import { openSearch, rememberSearch, useDebounced, useSearch, type SearchHit, type SearchKind } from "@/lib/search";
import { Icon, Tile, type IconName, type Tone } from "./icons";
import { bend } from "./lens";

const TABS: { to: string; label: string; says?: string; icon: IconName; at: RegExp }[] = [
  { to: "/", label: "Today", icon: "today", at: /^\/(practice|calendar|updates)?(\/|$)/ },
  { to: "/work", label: "Work", icon: "work", at: /^\/(work|targets|my-tasks|tasks|projects|submissions|trackers|time|week|workload|files|share)(\/|$)/ },
  { to: "/vo-log", label: "VOs", icon: "vo", at: /^\/(vo-log|vo-amounts|ei)(\/|$)/ },
  // "Attendance" doesn't fit six across on a phone; the page keeps its full name.
  { to: "/attendance", label: "Times", says: "Times, attendance", icon: "times", at: /^\/attendance(\/|$)/ },
  { to: "/team", label: "Team", icon: "team", at: /^\/(team|people|announcements)(\/|$)/ },
  { to: "/chats", label: "Chat", icon: "chat", at: /^\/(chats?|calls?)(\/|$)/ },
];
/** Which tab a screen belongs to. Inbox, Settings and Account belong to none. */
export const tabOf = (path: string) => TABS.findIndex((t) => t.at.test(path));

const LOOK: Record<SearchKind, [IconName, Tone]> = {
  person: ["people", "cyan"],
  task: ["check", "task"],
  project: ["folder", "slate"],
  vo: ["vo", "vo"],
  boq: ["table", "bronze"],
  file: ["note", "slate"],
  announcement: ["megaphone", "rose"],
  message: ["chat", "good"],
  event: ["cal", "cyan"],
};

export function Dock({ path, chats }: { path: string; chats: number }) {
  const me = useMe();
  const navigate = useNavigate();
  const [finding, setFinding] = useState(false);
  const [moving, setMoving] = useState(false);
  const [q, setQ] = useState("");
  const dock = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const at = tabOf(path);
  const words = useDebounced(q.trim());
  const search = useSearch(finding ? words : "", null);
  const hits = words.length >= 2 ? (search.data ?? []).slice(0, 7) : [];

  function find(on: boolean) {
    if (on === finding) return;
    setQ("");
    setFinding(on);
    setMoving(true);
    if (!on) dock.current?.style.removeProperty("--kb");
  }
  const was = useRef(false);
  useLayoutEffect(() => {
    if (finding) input.current?.focus();
    else if (was.current) button.current?.focus({ preventScroll: true });
    was.current = finding;
  }, [finding]);
  // The bend for the glass is made for a size, so it waits until the bar has finished changing shape.
  useEffect(() => {
    const shape = () => dock.current?.querySelectorAll<HTMLElement>(".nx-glass:not(.panel)").forEach((e) => bend(e, 99));
    const t = window.setTimeout(() => {
      setMoving(false);
      shape();
    }, moving ? 640 : 0);
    window.addEventListener("resize", shape);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("resize", shape);
    };
  }, [moving, finding]);
  // It rides on top of the keyboard, and closes on Escape, a tap elsewhere or a new page.
  useEffect(() => {
    if (!finding) return;
    const vv = window.visualViewport;
    const lift = () => vv && vv.scale === 1 && dock.current?.style.setProperty("--kb", `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    const key = (e: KeyboardEvent) => e.key === "Escape" && find(false);
    const press = (e: PointerEvent) => e.target instanceof Node && !dock.current?.contains(e.target) && find(false);
    vv?.addEventListener("resize", lift);
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => {
      vv?.removeEventListener("resize", lift);
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
    };
  });
  useEffect(() => find(false), [path]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(h: SearchHit) {
    rememberSearch(me.id, q);
    find(false);
    if (h.kind === "person") openPersonCard(h.id);
    else if (h.link) navigate(h.link);
  }

  return (
    <div ref={dock} className={clsx("nx nx-dock", finding && "finding", moving && "moving")}>
      <nav className={clsx("nx-glass nx-tabs", at < 0 && "none")} aria-label="Main" style={{ ["--n" as string]: TABS.length, ["--at" as string]: Math.max(0, at) }}>
        <i className="nx-pill" aria-hidden />
        {TABS.map((t, i) => {
          const on = i === at;
          return (
            <Link
              key={t.to}
              to={t.to}
              className={clsx(on && "on", (on || (at < 0 && i === 0)) && "keep")}
              aria-current={on ? "page" : undefined}
              aria-label={t.label === "Chat" && chats ? `Chat, ${chats} unread` : (t.says ?? t.label)}
              onClick={(e) => {
                // While searching, the bar's one button closes the search.
                if (finding) (e.preventDefault(), find(false));
              }}
            >
              <Icon n={t.icon} />
              <span>{t.label}</span>
              {t.label === "Chat" && !!chats && <b className="nx-badge" aria-hidden>{chats > 99 ? "99+" : chats}</b>}
            </Link>
          );
        })}
      </nav>
      <div className="nx-glass nx-find" role="search">
        <button ref={button} type="button" aria-label={finding ? "Close search" : "Search"} aria-expanded={finding} onClick={() => find(!finding)}>
          <Icon n={finding ? "close" : "search"} />
        </button>
        {finding && (
          <input
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Tasks, VOs, people, files"
            aria-label="Search everything"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits[0] && words === q.trim()) go(hits[0]);
            }}
          />
        )}
      </div>
      {finding && q.trim().length > 0 && (
        <div className="nx-glass panel nx-hits">
          {hits.map((h) => (
            <button key={`${h.kind}-${h.id}`} type="button" className="nx-row line" onClick={() => go(h)}>
              <Tile n={LOOK[h.kind][0]} tone={LOOK[h.kind][1]} small />
              <span className="nx-g">
                <b>{h.title}</b>
                {(h.project_name || h.snippet) && <small>{h.project_name || h.snippet}</small>}
              </span>
            </button>
          ))}
          {!hits.length && <p role="status">{words.length < 2 || search.isFetching || words !== q.trim() ? "Looking" : "Nothing matches. Try fewer letters or another word."}</p>}
          <button type="button" className="nx-row line" onClick={() => (find(false), openSearch())}>
            <Tile n="search" small />
            <span className="nx-g">
              <b>Full search</b>
              <small>By kind, with recent searches and shortcuts</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
