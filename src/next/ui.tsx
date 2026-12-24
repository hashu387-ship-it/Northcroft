// The parts the new screens are made of. All of them are styled in next.css under nx- names.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Sheet as BaseSheet } from "@/components/Sheet";
import { Avatar } from "@/components/ui";
import { useUnreadCount } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { moves } from "./flag";
import { Icon, type IconName } from "./icons";

/* ---------------------------------------------------------------- page and cards */

/** A page's title, with the bell and the account picture. */
export function Page({ title, sub, plain, back, children }: { title: string; sub?: ReactNode; /** No bell or picture (a page opened on top). */ plain?: boolean; back?: () => void; children: ReactNode }) {
  const me = useMe();
  const unread = useUnreadCount(me.id).data ?? 0;
  return (
    <div className="page nx nx-page">
      <header className="nx-top">
        {back && (
          <button type="button" className="nx-round" onClick={back} aria-label="Back">
            <Icon n="back" />
          </button>
        )}
        <div className="nx-top-t">
          {sub && <p>{sub}</p>}
          <h1>{title}</h1>
        </div>
        {!plain && (
          <div className="nx-top-side">
            <Link to="/inbox" className="nx-round" aria-label={unread ? `Inbox, ${unread} unread` : "Inbox"}>
              <Icon n="bell" />
              {!!unread && <span className="nx-badge" aria-hidden>{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <Link to="/more" className="nx-round face" aria-label="Your account and everything else">
              <Avatar person={{ ...me, id: undefined }} size={44} />
            </Link>
          </div>
        )}
      </header>
      {children}
    </div>
  );
}

/** A piece of glass on the page. */
export function Card({ children, className, wide, label }: { children: ReactNode; className?: string; wide?: boolean; label?: string }) {
  return (
    <section className={clsx("nx-card", wide && "wide", className)} data-nx-glass aria-label={label}>
      {children}
    </section>
  );
}

/** A card's title, with a word on the right: plain, or a link when `to` is given. */
export function Head({ title, side, to }: { title: string; side?: ReactNode; to?: string }) {
  return (
    <div className="nx-hd">
      <h2>{title}</h2>
      {side != null && (to ? <Link className="side" to={to}>{side}</Link> : <span className="side">{side}</span>)}
    </div>
  );
}

/** One line of a list: a link, a button or plain words. */
export function Row({ lead, title, sub, side, to, onClick, under }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; side?: ReactNode; to?: string; onClick?: () => void; under?: ReactNode }) {
  const inner = (
    <>
      {lead}
      <span className="nx-g">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
        {under}
      </span>
      {side != null && <span className="side">{side}</span>}
      {(to || onClick) && (
        <span className="nx-chev">
          <Icon n="next" />
        </span>
      )}
    </>
  );
  if (to) return <Link className="nx-row line" to={to}>{inner}</Link>;
  if (onClick) return <button type="button" className="nx-row line" onClick={onClick}>{inner}</button>;
  return <div className="nx-row line">{inner}</div>;
}

export const List = ({ children }: { children: ReactNode }) => <div className="nx-list">{children}</div>;

/** A card still waiting for its data. */
export function Waiting({ rows = 2 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" style={{ display: "grid", gap: 14 }}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="nx-wait" style={{ width: `${88 - i * 22}%` }} />
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- controls */

export const Spinner = () => (
  <svg className="nx-spin" viewBox="0 0 24 24" aria-hidden>
    {Array.from({ length: 8 }, (_, i) => (
      <rect key={i} x="11" y="2.5" width="2" height="5.5" rx="1" opacity={0.25 + (i * 0.75) / 7} transform={`rotate(${i * 45} 12 12)`} />
    ))}
  </svg>
);

type BtnProps = { quiet?: boolean; busy?: boolean; wide?: boolean; grow?: boolean; icon?: IconName } & ButtonHTMLAttributes<HTMLButtonElement>;
export function Btn({ quiet, busy, wide, grow, icon, children, className, ...rest }: BtnProps) {
  return (
    <button type="button" {...rest} aria-busy={busy || undefined} className={clsx("nx-btn", quiet && "quiet", wide && "wide", grow && "grow", className)}>
      {busy ? <Spinner /> : icon ? <Icon n={icon} /> : null}
      {children}
    </button>
  );
}

/** Two or three choices side by side, with a pane of glass that slides to the one picked. */
export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="nx-seg" role="group" aria-label={label} style={{ ["--n" as string]: options.length, ["--at" as string]: at }}>
      <i aria-hidden />
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const STATUS_ICON = { good: "ok", bad: "alert", wait: "timer", plain: "clock" } as const;
/** A state in words with its sign: never colour alone. */
export function Status({ kind = "plain", icon, children }: { kind?: keyof typeof STATUS_ICON; icon?: IconName; children: ReactNode }) {
  return (
    <span className={clsx("nx-status", kind)}>
      <Icon n={icon ?? STATUS_ICON[kind]} />
      {children}
    </span>
  );
}

/** How far something is, 0 to 100. */
export function Bar({ value, colour, label }: { value: number; colour?: string; label: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return <span className="nx-bar" role="progressbar" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} style={{ ["--v" as string]: `${v}%`, ...(colour ? { ["--c" as string]: colour } : {}) }} />;
}

/** Someone's picture, with a dot for today: green in, grey left, teal on leave, a ring when not in. */
export function Face({ person, size = 44, state }: { person?: Profile | null; size?: number; state?: "in" | "out" | "leave" | "none" }) {
  return (
    <span className="nx-face" style={{ width: size }}>
      <Avatar person={person ? { ...person, id: undefined } : null} size={size} />
      {state && <i className={state} />}
    </span>
  );
}

/** Work per day as bars: solid for what's done, outlined for what's still to come. */
export function Days({ days, label }: { days: { name: string; count: number; due?: boolean; today?: boolean }[]; label: string }) {
  const most = Math.max(1, ...days.map((d) => d.count));
  return (
    <div className="nx-days" role="img" aria-label={`${label}: ${days.map((d) => `${d.name} ${d.count}`).join(", ")}`} style={{ ["--n" as string]: days.length }}>
      {days.map((d) => (
        <div key={d.name} className={clsx(d.due && "due", d.today && "on")}>
          <div className="t">
            <span>{d.count}</span>
            <i style={{ ["--h" as string]: d.count / most }} />
          </div>
          <span>{d.name}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- sheet and message */

/** The app's own sheet (drag down to close, Escape, calls ring over it) in the new glass. */
export function Sheet(p: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  // An earlier message would sit on top of its buttons.
  useEffect(() => {
    if (p.open) hush();
  }, [p.open]);
  return <BaseSheet {...p} className="nx nx-sheet" />;
}

interface Said {
  id: number;
  text: string;
  bad?: boolean;
  undo?: () => void;
}
let said: Said | null = null;
let timer = 0;
let count = 0;
const heard = new Set<() => void>();
const set = (s: Said | null) => {
  said = s;
  heard.forEach((fn) => fn());
};
/** A short message above the bar. `undo` adds a button and keeps it up longer. */
export function say(text: string, opts: { bad?: boolean; undo?: () => void; ms?: number } = {}) {
  window.clearTimeout(timer);
  set({ id: ++count, text, bad: opts.bad, undo: opts.undo });
  timer = window.setTimeout(() => set(null), opts.ms ?? (opts.undo ? 10_000 : opts.bad ? 7000 : 4500));
}
/** Takes the message away: what it said is no longer the latest thing that happened. */
export const hush = () => set(null);
export function SayHost() {
  const s = useSyncExternalStore((fn) => (heard.add(fn), () => void heard.delete(fn)), () => said);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!s || !ref.current || !moves()) return;
    ref.current.animate([{ opacity: 0, transform: "translateY(26px) scale(.86)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.3,1.25,.4,1)" });
  }, [s]);
  useEffect(() => () => window.clearTimeout(timer), []);
  return createPortal(
    <div role="status" aria-live="polite" className="nx">
      {s && (
        <div ref={ref} key={s.id} className={clsx("nx-say", s.bad && "bad")}>
          <span className="m">
            <Icon n={s.bad ? "alert" : "check"} />
          </span>
          <span>{s.text}</span>
          {s.undo && (
            <button type="button" onClick={() => (s.undo?.(), set(null))}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Runs one thing at a time and says what went wrong, in words, where it happened. */
export function useDoing() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  async function run(name: string, fn: () => Promise<void>, words: (e: unknown) => string) {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (live.current) setError(words(e));
      else say(words(e), { bad: true });
    } finally {
      if (live.current) setBusy(null);
    }
  }
  return { busy, error, setError, run };
}
