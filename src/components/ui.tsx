import { GlassDropdown, GlassSegmented, GlassSwitch } from "@/glass/controls";
import { GlassFab } from "@/glass/buttons";
import { glassToast, GlassToasts, useGlassConfirm } from "@/glass/popups";
import { glassOn, useGlassOn } from "@/glass/useGlass";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { Sheet } from "./Sheet";
import clsx from "clsx";
import { Check, ChevronDown, ChevronsUp, ChevronUp, CircleAlert, CircleCheck, CircleX, Clock, Info, Minus, Search as SearchIcon, Sparkles, X } from "lucide-react";
import { daysText, earlyDays } from "@/lib/celebrate";
import { initials } from "@/lib/format";
import { inkOn } from "@/lib/color";
import { dueState, fmtDue } from "@/lib/time";
import { useIsOnline } from "@/lib/online";
import { PRIORITY, PRIORITY_ORDER, TASK_STATUS } from "@/lib/constants";
import type { Priority, Profile, Project, Task, TaskStatus } from "@/lib/types";
import { artForIcon, Illustration, type ArtName } from "./Illustrations";

/* ---------------------------------------------------------------- avatar */
/** A person's photo (or initials), with a green dot while they have the app open. */
export function Avatar({
  person,
  size = 32,
  title,
}: {
  person?: (Pick<Profile, "short_name" | "full_name" | "color"> & { avatar_url?: string | null; id?: string }) | null;
  size?: number;
  title?: string;
}) {
  const online = useIsOnline(person?.id);
  const pic = <AvatarPicture person={person} size={size} title={title} />;
  if (!online) return pic;
  return (
    <span className="avatar-on" style={{ ["--size" as string]: `${size}px` }}>
      {pic}
      <i className="online-dot" role="img" aria-label="Online" title="Online" />
    </span>
  );
}

function AvatarPicture({
  person,
  size,
  title,
}: {
  person?: (Pick<Profile, "short_name" | "full_name" | "color"> & { avatar_url?: string | null }) | null;
  size: number;
  title?: string;
}) {
  const [broken, setBroken] = useState(false);
  const photo = person?.avatar_url && !broken ? person.avatar_url : null;
  if (photo) {
    return (
      <img
        className="avatar photo"
        src={photo}
        alt={person!.full_name}
        title={title ?? person!.full_name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setBroken(true)}
        style={{ ["--size" as string]: `${size}px` }}
      />
    );
  }
  if (!person) {
    return (
      <span className="avatar" style={{ ["--size" as string]: `${size}px`, background: "var(--fill-2)", color: "var(--text-2)" }} title={title ?? "Unassigned"}>
        ?
      </span>
    );
  }
  return (
    <span
      className="avatar"
      style={{
        ["--size" as string]: `${size}px`,
        background: inkOn(person.color) === "#fff" ? `linear-gradient(145deg, ${person.color}, color-mix(in srgb, ${person.color} 70%, #000))` : person.color,
        color: inkOn(person.color),
      }}
      title={title ?? person.full_name}
      aria-label={person.full_name}
    >
      {initials(person.full_name === person.short_name ? person.short_name : person.full_name)}
    </span>
  );
}

export function AvatarStack({ people, size = 26, max = 5 }: { people: (Profile | undefined)[]; size?: number; max?: number }) {
  const list = people.filter(Boolean) as Profile[];
  const shown = list.slice(0, max);
  return (
    <span className="avatar-stack">
      {shown.map((p) => (
        <Avatar key={p.id} person={p} size={size} />
      ))}
      {list.length > max && (
        <span className="avatar" style={{ ["--size" as string]: `${size}px`, background: "var(--fill-2)", color: "var(--text)" }}>
          +{list.length - max}
        </span>
      )}
    </span>
  );
}

export function PersonChip({ person, size = 22 }: { person?: Profile | null; size?: number }) {
  return (
    <span className="row" style={{ gap: 6, minWidth: 0 }}>
      <Avatar person={person} size={size} />
      <span className="ellipsis">{person?.short_name ?? "Unassigned"}</span>
    </span>
  );
}

type PersonLike = Pick<Profile, "short_name" | "full_name" | "color"> & { avatar_url?: string | null; id?: string };

/** A small photo and the short name together: for a line of text, a chip or a table cell. */
export function PersonName({ person, size = 18, fallback = "Someone", name }: { person?: PersonLike | null; size?: number; fallback?: ReactNode; name?: string }) {
  if (!person) return <>{fallback}</>;
  return (
    <span className="pname">
      <AvatarPicture person={person} size={size} />
      <span className="pname-text">{name ?? person.short_name}</span>
    </span>
  );
}

/** Several people in a line, each with their photo. */
export function PersonNames({ people, size = 18, empty = null }: { people: (PersonLike | null | undefined)[]; size?: number; empty?: ReactNode }) {
  const list = people.filter(Boolean) as PersonLike[];
  if (!list.length) return <>{empty}</>;
  return (
    <span className="pnames">
      {list.map((p, i) => (
        <PersonName key={p.id ?? i} person={p} size={size} />
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- pills */
export function Pill({ tone = "gray", children, className, lg }: { tone?: string; children: ReactNode; className?: string; lg?: boolean }) {
  return <span className={clsx("pill", tone, lg && "lg", className)}>{children}</span>;
}

export function StatusPill({ status }: { status: TaskStatus }) {
  const s = TASK_STATUS[status];
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

export function StatusRing({ status }: { status: TaskStatus }) {
  // Play a short tick animation only when a task changes to done while you're looking at it.
  const prev = useRef(status);
  const [justDone, setJustDone] = useState(false);
  useEffect(() => {
    if (status === "done" && prev.current !== "done") {
      setJustDone(true);
      const t = window.setTimeout(() => setJustDone(false), 900);
      prev.current = status;
      return () => window.clearTimeout(t);
    }
    prev.current = status;
  }, [status]);
  return (
    <span className={clsx("status-ring", status, justDone && "just-done")} aria-label={TASK_STATUS[status].label}>
      {status === "done" && <Check strokeWidth={3} />}
      {status === "in_review" && <Clock strokeWidth={2.6} />}
    </span>
  );
}

/** A number that counts up from zero when it first appears (or jumps straight there with reduced motion). */
export function CountUp({ value, duration = 650 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || value === from.current) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <span className="count-up">{shown}</span>;
}

const PRIORITY_ICON: Record<Priority, typeof ChevronUp> = { urgent: ChevronsUp, high: ChevronUp, normal: Minus, low: ChevronDown };

/** Priority badge: Urgent deep red, High red, Normal yellow, Low green. In lists pass `quiet`, which
 *  leaves Normal out so that only the items that differ carry a badge. */
export function PriorityFlag({ priority, size, quiet }: { priority: Priority; size?: "small"; quiet?: boolean }) {
  if (quiet && priority === "normal") return null;
  const Icon = PRIORITY_ICON[priority] ?? Minus;
  const label = PRIORITY[priority]?.label ?? "Normal";
  return (
    <span className={clsx("prio", priority, size)} title={`${label} priority`}>
      <Icon strokeWidth={3} aria-hidden />
      {label}
    </span>
  );
}

/** Gold-on-navy "Finished early" badge for work handed in before its due date. */
export function EarlyBadge({ task, size }: { task: Pick<Task, "status" | "submitted_at" | "due_date">; size?: "small" }) {
  const n = earlyDays(task);
  if (!n || (task.status !== "in_review" && task.status !== "done")) return null;
  return (
    <span className={clsx("early-badge", size)} title={`Handed in ${daysText(n)} before the due date`}>
      <Sparkles aria-hidden />
      Finished early
    </span>
  );
}

/** Four glossy buttons to pick a priority, used in the task, VO and BOQ package forms. */
export function PriorityPicker({ value, onChange, disabled }: { value: Priority; onChange: (p: Priority) => void; disabled?: boolean }) {
  return (
    <div className="prio-picker" role="radiogroup" aria-label="Priority">
      {PRIORITY_ORDER.map((p) => {
        const Icon = PRIORITY_ICON[p];
        const on = value === p;
        return (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={on}
            className={clsx("prio", p, !on && "off")}
            onClick={() => onChange(p)}
            disabled={disabled}
          >
            <Icon strokeWidth={3} aria-hidden />
            {PRIORITY[p].label}
          </button>
        );
      })}
    </div>
  );
}

export function DueLabel({ date, done }: { date: string | null; done?: boolean }) {
  if (!date) return null;
  const state = dueState(date, done);
  return (
    <span className={clsx("due", state === "overdue" && "overdue", state === "today" && "today")}>
      <Clock />
      {fmtDue(date)}
    </span>
  );
}

export function ProjectTag({ project }: { project?: Project | null }) {
  if (!project) return <span className="faint ptag">General</span>;
  return (
    <span className="row ptag" style={{ gap: 6, minWidth: 0 }}>
      <i className="dot-swatch" style={{ background: project.color }} />
      <span className="ellipsis">{project.name}</span>
    </span>
  );
}

/* ---------------------------------------------------------------- misc */
export function Spinner({ size = 22 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} role="status" aria-label="Loading" />;
}

/** Shimmering placeholder rows while something loads. */
export function Loading({ label = "Loading", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="skeleton-list" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="sk-row" key={i}>
          <span className="skeleton sk-dot" />
          <span className="sk-lines">
            <span className="skeleton" style={{ width: `${78 - i * 14}%` }} />
            <span className="skeleton" style={{ width: `${48 - i * 9}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Empty screens show a small navy and red drawing picked from the icon (or `art`). */
export function Empty({
  icon,
  art,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  art?: ArtName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const picture = art ?? artForIcon(icon);
  return (
    <div className="empty">
      {picture ? <Illustration name={picture} /> : icon}
      <b>{title}</b>
      {children && <div className="small">{children}</div>}
      {action}
    </div>
  );
}

export function Progress({ value, color }: { value: number; color?: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  // Liquid Glass: the knob swells into clear glass as it crosses (the app's own switch with Reduce transparency on).
  const glass = useGlassOn();
  if (glass) return <GlassSwitch checked={checked} onChange={onChange} disabled={disabled} label={label} />;
  return (
    <label className="switch" aria-label={label}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="track" />
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; count?: number }[];
}) {
  // Liquid Glass: the selection travels as a lens (the app's own control with Reduce transparency on).
  const glass = useGlassOn();
  if (glass) return <GlassSegmented value={value} onChange={onChange} options={options} />;
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={clsx(o.value === value && "active")} onClick={() => onChange(o.value)} type="button">
          {o.label}
          {o.count !== undefined && <span className="n">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * A labelled form field. Use `group` when it holds several buttons (people chips, the priority picker):
 * a plain label would pass a tap on its text to the first button inside it.
 */
export function Field({ label, children, className, hint, group }: { label: string; children: ReactNode; className?: string; hint?: ReactNode; group?: boolean }) {
  const id = useId();
  if (group) {
    return (
      <div className={clsx("field", className)} role="group" aria-labelledby={id}>
        <span id={id}>{label}</span>
        {children}
        {hint && <small className="muted tiny">{hint}</small>}
      </div>
    );
  }
  return (
    <label className={clsx("field", className)}>
      <span>{label}</span>
      {children}
      {hint && <small className="muted tiny">{hint}</small>}
    </label>
  );
}

export function PersonSelect({
  value,
  onChange,
  people,
  placeholder = "Unassigned",
  allowEmpty = true,
  ...rest
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  people: Profile[];
  placeholder?: string;
  allowEmpty?: boolean;
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">) {
  // Liquid Glass: the list swells out of the field as one body of glass.
  const glass = useGlassOn();
  if (glass)
    return (
      <GlassDropdown
        label={rest["aria-label"] ?? "Person"}
        value={value ?? ""}
        onChange={(v) => onChange(v || null)}
        disabled={rest.disabled}
        placeholder={allowEmpty ? placeholder : undefined}
        options={people.map((p) => ({ value: p.id, label: `${p.short_name}${p.title ? ` · ${p.title}` : ""}` }))}
      />
    );
  return (
    <select className="select" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} {...rest}>
      {allowEmpty && <option value="">{placeholder}</option>}
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.short_name}
          {p.title ? ` · ${p.title}` : ""}
        </option>
      ))}
    </select>
  );
}

/**
 * Pick one or more people: the chosen ones show as chips (tap the cross to take someone off),
 * and a list underneath adds more.
 */
export function PeopleSelect({
  value,
  onChange,
  people,
  empty = "Nobody yet",
  disabled,
  label = "Add a person",
  first,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  people: Profile[];
  empty?: string;
  disabled?: boolean;
  label?: string;
  /** People to list first under their own heading (a project's team), then everyone else. */
  first?: { label: string; ids: string[] };
}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const rest = people.filter((p) => !value.includes(p.id));
  const top = first ? first.ids.map((id) => rest.find((p) => p.id === id)).filter((p): p is Profile => !!p) : [];
  const others = top.length ? rest.filter((p) => !top.includes(p)) : rest;
  const option = (p: Profile) => (
    <option key={p.id} value={p.id}>
      {p.short_name}
      {p.title ? ` · ${p.title}` : ""}
    </option>
  );
  return (
    <div className="people-select">
      <div className="people-chips">
        {value.length === 0 && <span className="faint small">{empty}</span>}
        {value.map((id) => {
          const p = byId.get(id);
          return (
            <span className="person-chip" key={id}>
              <Avatar person={p} size={22} />
              <span className="ellipsis">{p?.short_name ?? "Former team member"}</span>
              {!disabled && (
                <button type="button" onClick={() => onChange(value.filter((x) => x !== id))} aria-label={`Take ${p?.short_name ?? "them"} off`}>
                  <X size={13} />
                </button>
              )}
            </span>
          );
        })}
      </div>
      {!disabled && rest.length > 0 && (
        <select
          className="select"
          value=""
          aria-label={label}
          onChange={(e) => {
            if (e.target.value) onChange([...value, e.target.value]);
          }}
        >
          <option value="">{value.length ? "Add another person" : label}</option>
          {top.length > 0 ? (
            <>
              <optgroup label={first!.label}>{top.map(option)}</optgroup>
              {others.length > 0 && <optgroup label="Everyone else">{others.map(option)}</optgroup>}
            </>
          ) : (
            rest.map(option)
          )}
        </select>
      )}
    </div>
  );
}

export function ProjectSelect({
  value,
  onChange,
  projects,
  allowEmpty = true,
  emptyLabel = "General (no project)",
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  projects: Project[];
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  const glass = useGlassOn();
  if (glass)
    return (
      <GlassDropdown
        label="Project"
        value={value ?? ""}
        onChange={(v) => onChange(v || null)}
        placeholder={allowEmpty ? emptyLabel : undefined}
        options={projects.filter((p) => p.status !== "completed" || p.id === value).map((p) => ({ value: p.id, label: `${p.code ? `${p.code} · ` : ""}${p.name}` }))}
      />
    );
  return (
    <select className="select" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {projects
        .filter((p) => p.status !== "completed" || p.id === value)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.code ? `${p.code} · ` : ""}
            {p.name}
          </option>
        ))}
    </select>
  );
}

/* ---------------------------------------------------------------- sheet (modal) */
// The springy, drag-to-close panel lives in Sheet.tsx; screens keep importing it from here.
export { Sheet };

/**
 * The round New task button on phones. Drawn straight onto the screen rather than inside the page,
 * so it stays put while a page slides in, is swiped back from the edge or is pulled down to refresh.
 */
export function Fab({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  const glass = useGlassOn();
  if (glass) return <GlassFab label={label} onClick={onClick}>{children}</GlassFab>;
  return createPortal(
    <button type="button" className="fab" onClick={onClick} aria-label={label}>
      {children}
    </button>,
    document.body,
  );
}

/* ---------------------------------------------------------------- toasts */
type ToastKind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: ToastKind;
  text: string;
}
const ToastContext = createContext<(text: string, kind?: ToastKind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const glass = useGlassOn();
  const push = useCallback((text: string, kind: ToastKind = "success") => {
    // Liquid Glass: frosted messages that rise out of the top of the screen.
    if (glassOn()) return glassToast(text, kind);
    const id = ++idRef.current;
    setItems((xs) => [...xs.slice(-2), { id, kind, text }]);
    window.setTimeout(() => setItems((xs) => xs.filter((t) => t.id !== id)), kind === "error" ? 5200 : 3200);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      {glass && <GlassToasts />}
      {createPortal(
        <div className="toasts" aria-live="polite">
          {items.map((t) => (
            <div key={t.id} className={clsx("toast glass-strong", t.kind)}>
              {t.kind === "success" ? <CircleCheck /> : t.kind === "error" ? <CircleAlert /> : <Info />}
              <span>{t.text}</span>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/* ---------------------------------------------------------------- confirm */
interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}
const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  // Liquid Glass: the question rises as a pane of glass over the dimmed page.
  const glassAsk = useGlassConfirm();
  const glassConfirm = useRef(glassAsk.confirm);
  glassConfirm.current = glassAsk.confirm;
  const ask = useCallback((o: ConfirmOptions) => (glassOn() ? glassConfirm.current(o) : new Promise<boolean>((resolve) => setState({ ...o, resolve }))), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  // The panel animates away after it's answered: it keeps its wording until it's gone.
  const last = useRef(state);
  if (state) last.current = state;
  const shown = state ?? last.current;
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {glassAsk.dialog}
      <Sheet
        open={!!state}
        onClose={() => close(false)}
        title={shown?.title}
        footer={
          <>
            <button className="btn" onClick={() => close(false)} type="button">
              Cancel
            </button>
            <button className={clsx("btn", shown?.danger ? "danger" : "primary")} onClick={() => close(true)} type="button">
              {shown?.confirmLabel ?? "Confirm"}
            </button>
          </>
        }
      >
        <div className="muted">{shown?.message}</div>
      </Sheet>
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);

/**
 * The search field at the top of a list, like the one in Mail and Reminders: a filled capsule with a
 * magnifying glass, and a clear button once something's typed.
 */
export function SearchField({ value, onChange, placeholder = "Search" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="search-field">
      <SearchIcon aria-hidden />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} enterKeyHint="search" autoComplete="off" />
      {value && (
        <button type="button" className="search-clear" onClick={() => onChange("")} aria-label="Clear search">
          <CircleX />
        </button>
      )}
    </label>
  );
}

/** Does every word typed appear somewhere in these bits of text? */
export function matchesSearch(q: string, ...texts: (string | null | undefined)[]) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = texts.filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}
