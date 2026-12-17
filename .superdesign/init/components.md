# Components

**Framework:** React 19 + TypeScript (Vite 6, React Router 7, TanStack Query 5). **Component library:** custom. Shared primitives live in `src/components/ui.tsx` (one file, many exports) plus `src/components/PageHead.tsx`, `Sheet.tsx`, `TaskRow.tsx`, `Brand.tsx`, `ProjectCover.tsx`. **Icons:** `lucide-react`. **Styling:** plain global CSS class names (`.btn`, `.glass`, `.card`, `.pill`, ...), primitive CSS in `src/styles/core.css` (reproduced at the end of this file) re-skinned by `src/styles/liquid.css` (see `theme.md`).

**Liquid Glass UI kit:** `src/components/liquid-glass/` is a vendored MIT kit (bilalgursen/liquid-glass, built on `@ui-sdk/react` headless primitives + Tailwind v4 classes + a canvas/WebGL glass engine, ~1 MB of source). It is NOT reproduced here. The app reaches it only through the thin wrappers in `src/glass/` (below). Glass is on by default, so in the live app `Segmented`, `Switch`, `Fab`, `PersonSelect`/`ProjectSelect`, toasts and confirm dialogs render kit components; with "Reduce transparency" (`data-solid="true"` or the OS setting) every wrapper falls back to the app's own plain-CSS control. **For static mockups, reproduce the plain fallback markup/classes** (`.segmented`, `.switch`, `.fab`, `.toast`, `.sheet`) styled with the liquid look; the kit's visual is: capsule track `rgba(0,0,0,.05)` (dark `rgba(255,255,255,.08)`) with a white (dark `#404040`) selected pill and a moving glass lens.

Common class vocabulary used by every page:
- Surfaces: `.glass` (= card surface; thick glass under liquid), `.glass.card` (padded card), `.card-head` (title row: `h2` with a lucide icon + a right-side link/pill), `.group` / `.group-row` (iOS grouped list), `.banner`, `.empty`, `.list` / `.list-item`, `.section-title`.
- Layout utils: `.page`, `.stack` (column, gap 14), `.row` (flex, gap 10), `.row.wrap`, `.grow`, `.spacer`, `.grid-2/3/4`, `.muted` (text-2), `.faint` (text-3), `.small` (13px), `.tiny` (12px), `.bold`, `.ellipsis`, `.hide-mobile` / `.hide-desktop`.
- Buttons: `.btn` + `primary | brand | success | danger | warn | ghost | plain | glassy | on-dark` + `small | large | btn-wide`; `.icon-btn` (+ `small | plain`).
- Tone helpers on card-head `h2`: `.tone-blue | red | green | purple | orange | teal | indigo | pink | sky | amber` (only colour the icon; under liquid card icons are `--qg-primary-ink`).

---

## `src/components/ui.tsx` — shared primitives (full source)
Exports: `Avatar` (photo or initials on the person's colour, green online dot; props `person`, `size`, `title`), `AvatarStack` (`people`, `size`, `max`), `PersonChip`, `PersonName`, `PersonNames`, `Pill` (`tone`: gray|blue|green|orange|red|purple|teal|yellow, `lg`), `StatusPill`, `StatusRing` (task status circle: todo empty, in_progress half-filled, in_review purple clock, done filled tick), `CountUp`, `PriorityFlag` (urgent/high/normal/low badge, `quiet` hides normal), `EarlyBadge`, `PriorityPicker`, `DueLabel` (clock + date; `.overdue` red, `.today` amber), `ProjectTag` (colour dot + name), `Spinner`, `Loading` (shimmer skeleton rows), `Empty` (illustration + title + text + action), `Progress`, `Switch`, `Segmented` (`value`, `onChange`, `options[{value,label,count}]`), `Field` (label + control + hint), `PersonSelect`, `PeopleSelect`, `ProjectSelect`, `Sheet` (re-export), `Fab` (round + button on phones), `ToastProvider`/`useToast`, `ConfirmProvider`/`useConfirm`, `SearchField` (capsule search with clear button), `matchesSearch`.
```tsx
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
```

## `src/components/PageHead.tsx` — page title row (full source)
Props: `title`, `sub` (always shown: counts/dates), `help` (explanatory line, hidden under 700px), `actions` (right-aligned buttons). Under liquid `.page-head` is a glass panel, radius 34, padding 14×16, h1 34px/700.
```tsx
import type { ReactNode } from "react";

/** A page's title row. `sub` is information (counts, dates) and always shows; `help` explains what
 *  the page is for and is dropped on phones, where the room is better spent on the page itself. */
export function PageHead({ title, sub, help, actions }: { title: ReactNode; sub?: ReactNode; help?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
        {help && <div className="sub help">{help}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
```

## `src/components/Sheet.tsx` — modal panel (props + rendered markup)
Bottom sheet on phones (drag to dismiss, grabber, inset 8px, radius 34), centred panel growing out of its trigger on computers (max-width 620, `wide` 860). Props: `open`, `onClose`, `title`, `children`, `footer`, `wide`. About 330 lines of spring/drag/focus logic are omitted below because they don't affect the static look; the rendered markup is exactly:
```tsx
// src/components/Sheet.tsx (signature and returned JSX; motion logic omitted)
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  // ... spring physics, drag-to-close, focus return, Escape handling ...
  return createPortal(
    <div className="sheet-backdrop" ref={backdropRef} onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <div ref={panelRef} className={clsx("sheet glass-strong", wide && "wide")} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="grabber" />
        <div className="sheet-head" ref={headRef}>
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn small" onClick={() => requestClose()} aria-label="Close" type="button">
            <X />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
```

## `src/components/TaskRow.tsx` — the task list row (full source)
Used on Home, My tasks, project Tasks, folds. Reminders-style row: `StatusRing`, title (17px), meta line (project tag, due label, one coloured note word like "Urgent"/"Changes asked"/"In review", working-now dots, checklist count), assignee avatar(s) on the right; hairline separators start at 38px. Props: `task`, `showProject` (default true), `showAssignee` (default true), `checklist` ([done, total]). `SwipeTaskRow` adds phone swipe actions. Long-press opens a context menu.
```tsx
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { ArrowRight, FolderKanban, Link2, ListChecks, Play, Send, Share, SquareArrowOutUpRight } from "lucide-react";
import { useInvalidate, usePeople, useProjectMap } from "@/lib/api";
import { errorMessage, supabase } from "@/lib/supabase";
import { SwipeRow } from "./Swipe";
import { useMe } from "@/lib/auth";
import { peopleOn } from "@/lib/people";
import { reviewLabel, useTaskSignoff } from "@/lib/signoff";
import type { Task } from "@/lib/types";
import { todayISO } from "@/lib/time";
import { Avatar, AvatarStack, DueLabel, ProjectTag, StatusRing, useToast } from "./ui";
import { WorkingDots } from "./Tracked";
import { MorphLink } from "./Morph";
import { useContextMenu, type MenuItems } from "./ContextMenu";

/** Press and hold a task (or right-click it): open, start or hand in, open its project, copy or share its link. */
function useTaskMenu(task: Task) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const projects = useProjectMap();
  return useContextMenu(
    (): MenuItems => {
      const mine = peopleOn(task).includes(me.id);
      const blocked = !!task.approval || task.hold === "on";
      const url = `${window.location.origin}/tasks/${task.id}`;
      const project = projects.get(task.project_id);
      return [
        { label: "Open", icon: <SquareArrowOutUpRight />, run: () => navigate(`/tasks/${task.id}`) },
        mine && !blocked && task.status === "todo" && {
          label: "Start",
          icon: <Play />,
          run: async () => {
            const { error } = await supabase.from("tasks").update({ status: "in_progress" }).eq("id", task.id);
            if (error) toast(errorMessage(error), "error");
            else toast("Marked as in progress");
            await invalidate("tasks", "activity");
          },
        },
        mine && !blocked && task.status === "in_progress" && { label: "Submit for review", icon: <Send />, run: () => navigate(`/tasks/${task.id}?submit=1`) },
        project && { label: `Open ${project.name}`, icon: <FolderKanban />, run: () => navigate(`/projects/${project.id}`) },
        null,
        {
          label: "Copy link",
          icon: <Link2 />,
          run: async () => {
            try {
              await navigator.clipboard.writeText(url);
              toast("Link copied");
            } catch {
              toast("Couldn't copy the link", "error");
            }
          },
        },
        typeof navigator.share === "function" && {
          label: "Share",
          icon: <Share />,
          run: () => navigator.share({ title: task.title, url }).catch(() => undefined),
        },
      ];
    },
    { title: () => task.title },
  );
}

/**
 * The one thing worth saying about a task besides its project and due date, in plain coloured text
 * (no badges): turned down, waiting for an OK, on hold, hold asked, changes asked, who has it for
 * review, or Urgent / High priority. Normal and low priority say nothing. Progress shows as "60%".
 */
function rowNote(task: Task, changesRequested: boolean, review: string): { text: string; tone: "red" | "orange" | "purple" | "muted" } | null {
  if (task.approval === "declined") return { text: "Turned down", tone: "red" };
  if (task.approval === "pending") return { text: "Waiting for OK", tone: "purple" };
  if (task.status === "done") return null;
  if (task.hold === "on") return { text: "On hold", tone: "orange" };
  if (task.hold === "asked") return { text: "Hold asked", tone: "orange" };
  if (changesRequested) return { text: "Changes asked", tone: "orange" };
  if (task.status === "in_review") return { text: review || "In review", tone: "purple" };
  if (task.priority === "urgent") return { text: "Urgent", tone: "red" };
  if (task.priority === "high") return { text: "High", tone: "orange" };
  if (task.status === "in_progress" && typeof task.progress === "number" && task.progress > 0) return { text: `${task.progress}%`, tone: "muted" };
  return null;
}

function RowNote({ note }: { note: ReturnType<typeof rowNote> }) {
  if (!note) return null;
  const flag = note.text === "Urgent" || note.text === "High";
  return (
    <span className={clsx("tr-note", note.tone)} title={flag ? `${note.text} priority` : undefined}>
      {flag && <i className="tr-flag" aria-hidden />}
      {note.text}
    </span>
  );
}

export function TaskRow({
  task,
  showProject = true,
  showAssignee = true,
  checklist,
}: {
  task: Task;
  showProject?: boolean;
  showAssignee?: boolean;
  checklist?: [number, number];
}) {
  const people = usePeople();
  const projects = useProjectMap();
  const signoff = useTaskSignoff();
  const me = useMe();
  const qc = useQueryClient();
  const changesRequested = !!task.changes_note && (task.status === "in_progress" || task.status === "todo");
  const team = peopleOn(task);
  const menu = useTaskMenu(task);
  const note = rowNote(task, changesRequested, task.status === "in_review" ? reviewLabel(task, signoff, me.id) : "");
  // Its state, so a look can colour the row: done, on hold, waiting for review, or overdue.
  const state =
    task.status === "done" ? "done" : task.hold === "on" ? "hold" : task.status === "in_review" ? "review" : task.due_date && task.due_date < todayISO() ? "late" : null;
  return (
    <MorphLink
      {...menu}
      to={`/tasks/${task.id}`}
      morphKey={`task-${task.id}`}
      className={clsx("task-row", task.status === "done" && "done", state && `st-${state}`)}
      onClick={() => qc.setQueryData(["tasks", "one", task.id], (old: Task | null | undefined) => old ?? task)}
    >
      <StatusRing status={task.status} />
      <div className="body">
        <div className="t">{task.title}</div>
        <div className="m">
          {showProject && <ProjectTag project={projects.get(task.project_id)} />}
          <DueLabel date={task.due_date} done={task.status === "done" || task.status === "in_review" || task.hold === "on" || !!task.approval} />
          <RowNote note={note} />
          <WorkingDots taskId={task.id} />
          {checklist && checklist[1] > 0 && task.status !== "done" && (
            <span className="tr-count" title="Checklist">
              <ListChecks size={12} />
              {checklist[0]}/{checklist[1]}
            </span>
          )}
        </div>
      </div>
      {showAssignee &&
        (team.length > 1 ? (
          <AvatarStack people={team.map((id) => people.get(id))} size={24} max={3} />
        ) : (
          <Avatar person={people.get(team[0])} size={26} />
        ))}
    </MorphLink>
  );
}

/**
 * A task row that can be swiped on a phone: right to start it (or, once started, to open its
 * "Submit for review" form, so the usual sign-off steps apply), left to open it. Only the people on
 * a task can start or submit it; anyone can swipe to open.
 */
export function SwipeTaskRow(props: Parameters<typeof TaskRow>[0]) {
  const { task } = props;
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const invalidate = useInvalidate();
  const mine = peopleOn(task).includes(me.id);
  const blocked = !!task.approval || task.hold === "on";
  let leading = null;
  if (mine && !blocked && task.status === "todo") {
    leading = {
      label: "Start",
      icon: <Play />,
      color: "#0a84ff",
      run: async () => {
        const { error } = await supabase.from("tasks").update({ status: "in_progress" }).eq("id", task.id);
        if (error) toast(errorMessage(error), "error");
        else toast("Marked as in progress");
        await invalidate("tasks", "activity");
      },
    };
  } else if (mine && !blocked && task.status === "in_progress") {
    leading = { label: "Submit", icon: <Send />, color: "#28a745", run: () => navigate(`/tasks/${task.id}?submit=1`) };
  }
  return (
    <SwipeRow leading={leading} trailing={{ label: "Open", icon: <ArrowRight />, color: "#5b74a8", run: () => navigate(`/tasks/${task.id}`) }}>
      <TaskRow {...props} />
    </SwipeRow>
  );
}
```

## `src/glass/` — Liquid Glass wrappers (full source)
`useGlass.ts`: `glassOn()` / `useGlassOn()` (glass unless Reduce transparency), `isDark()` / `useDark()`, `useGlassTheme()`.
```ts
// When the Liquid Glass UI kit draws its glass, and in which tone.
//
// Glass is on unless "Reduce transparency" is on, in Settings > Appearance (data-solid on <html>)
// or on the phone or computer itself. Then the app's own plain controls come back instead.
// Dark follows Settings > Appearance (data-theme), or the phone when it's on Automatic.
import { useSyncExternalStore } from "react";

const media = (q: string) => (typeof window !== "undefined" && "matchMedia" in window ? window.matchMedia(q) : null);
const DARK = "(prefers-color-scheme: dark)";
const SOLID = "(prefers-reduced-transparency: reduce)";

function subscribe(fn: () => void) {
  const queries = [media(DARK), media(SOLID)].filter((q): q is MediaQueryList => !!q);
  window.addEventListener("nc-appearance", fn);
  queries.forEach((q) => q.addEventListener("change", fn));
  return () => {
    window.removeEventListener("nc-appearance", fn);
    queries.forEach((q) => q.removeEventListener("change", fn));
  };
}

/** True while the glass controls should show (Reduce transparency is off everywhere). */
export function glassOn() {
  return document.documentElement.dataset.solid !== "true" && !media(SOLID)?.matches;
}

/** True when the app is showing in dark. */
export function isDark() {
  const t = document.documentElement.dataset.theme;
  return t === "dark" || (t !== "light" && !!media(DARK)?.matches);
}

export const useGlassOn = () => useSyncExternalStore(subscribe, glassOn, () => true);
export const useDark = () => useSyncExternalStore(subscribe, isDark, () => true);
export const useGlassTheme = (): "light" | "dark" => (useDark() ? "dark" : "light");
```

`buttons.tsx`: `MainButton` (main action; tinted glass in `--qg-glass-primary`, falls back to `.btn.primary.large`), `MainLink`, `GlassFab` (round + button, 64px, bottom-right above the tab bar on phones), `CheckInAction` (teal glass action button with pending/success states), `SlideToApprove`, `SignInAction` (+ `SWEEP_COLOURS`).
```tsx
// Main buttons and the app's big moments, drawn with Liquid Glass UI (src/components/liquid-glass).
// Each falls back to the app's own button while Reduce transparency is on.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { GlassActionButton, GlassButton, GlassSlideToConfirm } from "@/components/liquid-glass";
import { useGlassOn } from "./useGlass";

/** The main action's own colour (Settings > Appearance decides it), so the glass is tinted like the app's main buttons. */
const MAIN = "gl-main bg-(--qg-glass-primary) text-(--qg-on-primary)";
const GO = "gl-go bg-(--qg-teal,#1f8a5b) text-white";

type MainProps = {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  /** Full width of its card, as on the sign-in and check-in cards. */
  wide?: boolean;
  /** The app's own classes for the plain fallback (e.g. "large"). */
  plainClass?: string;
  style?: React.CSSProperties;
  "aria-label"?: string;
};

/** A main action: tinted glass in the app's main colour that swells under the finger. */
export function MainButton({ children, onClick, type = "button", disabled, wide, plainClass = "large", style, ...rest }: MainProps) {
  const glass = useGlassOn();
  if (!glass)
    return (
      <button className={`btn primary ${plainClass} ${wide ? "btn-wide" : ""}`} onClick={onClick} type={type} disabled={disabled} style={style} aria-label={rest["aria-label"]}>
        {children}
      </button>
    );
  return (
    <GlassButton material="tinted" size="lg" type={type} onClick={onClick} disabled={disabled} style={style} aria-label={rest["aria-label"]} className={`${MAIN} ${wide ? "w-full" : ""}`}>
      <span className="gl-label">{children}</span>
    </GlassButton>
  );
}

/** A router link that looks like a main action. */
export function MainLink({ to, children, wide }: { to: string; children: ReactNode; wide?: boolean }) {
  const glass = useGlassOn();
  if (!glass)
    return (
      <Link className={`btn primary large ${wide ? "btn-wide" : ""}`} to={to}>
        {children}
      </Link>
    );
  return (
    <GlassButton asChild material="tinted" size="lg" className={`${MAIN} ${wide ? "w-full" : ""}`}>
      <Link to={to}>
        <span className="gl-label">{children}</span>
      </Link>
    </GlassButton>
  );
}

/** The round + button in the corner of a list. */
export function GlassFab({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  const glass = useGlassOn();
  return createPortal(
    glass ? (
      <span className="gl-fab">
        <GlassButton material="tinted" size="xl" aria-label={label} onClick={onClick} className={`${MAIN} w-16 !px-0`}>
          {children}
        </GlassButton>
      </span>
    ) : (
      <button type="button" className="fab" onClick={onClick} aria-label={label}>
        {children}
      </button>
    ),
    document.body,
  );
}

/**
 * Check in: the arrow is a droplet that melts into the button while the location is found and the
 * time saved (Checking in...), then it reads Checked in. `onAction` is the real check-in: it
 * resolves once it's saved and rejects when it wasn't.
 */
export function CheckInAction({ onAction, children, icon, pendingLabel, successLabel, errorLabel, disabled }: { onAction: () => Promise<unknown>; children: ReactNode; icon?: ReactNode; pendingLabel: string; successLabel: string; errorLabel: string; disabled?: boolean }) {
  return (
    <GlassActionButton material="tinted" size="lg" className={`${GO} w-full`} icon={icon} pendingLabel={pendingLabel} successLabel={successLabel} errorLabel={errorLabel} onAction={onAction} onActionError={() => undefined} disabled={disabled}>
      {children}
    </GlassActionButton>
  );
}

/**
 * A request is approved by sliding the glass thumb to the end, so a stray tap never approves
 * anything. `onConfirm` is the real approval (Approving... then Approved).
 */
export function SlideToApprove({ onConfirm, children = "Slide to approve" }: { onConfirm: () => Promise<unknown>; children?: string }) {
  return (
    <span className="gl-slide">
      <GlassSlideToConfirm size="md" pendingLabel="Approving" successLabel="Approved" errorLabel="Not approved" onConfirm={onConfirm} onConfirmError={() => undefined} className="w-full" fillClassName="bg-(--qg-teal,#1f8a5b)">
        {children}
      </GlassSlideToConfirm>
    </span>
  );
}

/** Northcroft navy to red, then a light blue and its pale wash: the band that crosses the page after signing in. */
export const SWEEP_COLOURS = ["#012061", "#d70015", "#5b80c9", "#e3ebfa"] as const;

/**
 * Sign in: while the password is checked the page leans in; once signed in, a band of navy and red
 * turns the page to Home behind it. `onAction` signs in (rejects on a wrong password), `change`
 * goes to the next page.
 */
export function SignInAction({ onAction, change, children, icon, disabled }: { onAction: () => Promise<unknown>; change: () => unknown; children: ReactNode; icon?: ReactNode; disabled?: boolean }) {
  return (
    <GlassActionButton
      type="submit"
      material="tinted"
      size="lg"
      className={`${MAIN} w-full`}
      icon={icon}
      pendingLabel="Signing in"
      successLabel="Signed in"
      errorLabel="Try again"
      onAction={onAction}
      onActionError={() => undefined}
      disabled={disabled}
      sweep={{ change, from: "bottom", colors: SWEEP_COLOURS }}
    >
      {children}
    </GlassActionButton>
  );
}
```

`controls.tsx`: `GlassSwitch`, `GlassCheck`, `GlassSegmented` (kit `GlassTabs`, size md), `GlassDropdown` (kit `GlassSelect`, falls back to `<select class="input">`).
```tsx
// The app's everyday controls drawn with Liquid Glass UI (src/components/liquid-glass).
// Each one falls back to the app's own plain control while Reduce transparency is on.
// Tailwind classes for the kit live only in src/glass (see styles/glass-kit.css).
import type { ReactNode } from "react";
import { Switch as KitSwitch } from "@/components/liquid-glass/controls/Switch";
import { Checkbox as KitCheckbox } from "@/components/liquid-glass/controls/Checkbox";
import { GlassTabs } from "@/components/liquid-glass/glass-tabs";
import { GlassSelect } from "@/components/liquid-glass/glass-select";
import { useGlassOn, useGlassTheme } from "./useGlass";

/** The kit draws its own label beside a switch or a box; in the app the row says what it is. */
const quietLabel = "gl-quiet-label";

export function GlassSwitch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  const theme = useGlassTheme();
  return (
    <span className={`gl-switch ${quietLabel}`}>
      <KitSwitch checked={checked} onChange={onChange} disabled={disabled} label={label ?? "On or off"} theme={theme} size="md" />
    </span>
  );
}

/** A tick box. `label` is read out; pass `showLabel` to show it beside the box too. */
export function GlassCheck({ checked, onChange, label, showLabel, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; showLabel?: boolean; disabled?: boolean }) {
  const glass = useGlassOn();
  const theme = useGlassTheme();
  if (!glass) return <input type="checkbox" className="fix-check" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />;
  return (
    <span className={showLabel ? "gl-check" : `gl-check ${quietLabel}`} onClick={(e) => e.stopPropagation()}>
      <KitCheckbox checked={checked} onChange={onChange} label={label} theme={theme} size="sm" disabled={disabled} />
    </span>
  );
}

/** The segmented control above a list (Mine / Team, This week / Next week). */
export function GlassSegmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number }[]; label?: string }) {
  return (
    <GlassTabs
      aria-label={label ?? "Show"}
      value={value}
      onValueChange={onChange}
      size="md"
      className="gl-tabs max-w-full"
      options={options.map((o) => ({
        value: o.value,
        label:
          o.count === undefined ? (
            o.label
          ) : (
            <span className="inline-flex items-center gap-1.5">
              {o.label}
              <span className="gl-count tabular-nums opacity-70">{o.count}</span>
            </span>
          ),
      }))}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * A dropdown whose list swells out of its button. While Reduce transparency is on it's the app's
 * own select. `label` names it for screen readers (the field's label is usually above it).
 */
export function GlassDropdown({ value, onChange, options, label, placeholder, disabled, className }: { value: string; onChange: (v: string) => void; options: SelectOption[]; label: string; placeholder?: string; disabled?: boolean; className?: string }) {
  const glass = useGlassOn();
  if (!glass)
    return (
      <select className={className ?? "input"} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={label}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    );
  return (
    // The app wraps a field in a <label>, and the open list sits inside it: a tap on an option would
    // also count as a tap on the label, which presses the dropdown again and reopens the list.
    <span className={`gl-select ${quietLabel}`} onClick={(e) => (e.target as Element).closest?.("[data-glass-popup]") && e.preventDefault()}>
      <GlassSelect
        label={label}
        value={value === "" ? null : value}
        onValueChange={(v) => onChange(v ?? "")}
        options={placeholder !== undefined ? [{ value: "", label: placeholder }, ...options] : options}
        placeholder={placeholder}
        disabled={disabled}
        className="w-full"
      />
    </span>
  );
}
```

`popups.tsx`: `glassToast`, `GlassToasts` (frosted toasts from the top: centred on phones, top-right on computers), `useGlassConfirm` (glass "Are you sure?" alert dialog; Cancel + Confirm/destructive).
```tsx
// The app's messages ("Saved", "Couldn't send") and its "Are you sure?" questions, drawn with
// Liquid Glass UI. ui.tsx's useToast() and useConfirm() keep working as they did everywhere; they
// send to these while the glass is on, and to the app's own ones while Reduce transparency is on.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createConfirm, GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from "@/components/liquid-glass/glass-dialog";
import { GlassToaster, toast } from "@/components/liquid-glass/glass-toast";

export type ToastKind = "success" | "error" | "info";

/** Shows one message as frosted glass that comes up out of the top of the screen. */
export function glassToast(text: string, kind: ToastKind = "success") {
  const duration = kind === "error" ? 5200 : 3200;
  if (kind === "error") toast.error(text, { duration });
  else if (kind === "info") toast.info(text, { duration });
  else toast.success(text, { duration });
}

/** Where the glass messages appear: the top of the screen, in the middle on a phone, at the end on a computer. */
export function GlassToasts() {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 900px)").matches);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 900px)");
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return (
    <div className="gl-toasts">
      <GlassToaster side="top" align={wide ? "end" : "center"} maxVisible={3} labels={{ less: "Show less", clear: "Clear" }} aria-label="Messages" />
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

/**
 * The "Are you sure?" question as a pane of glass that rises over the dimmed page. A press outside
 * doesn't close it, and focus starts on Cancel, the answer that loses nothing.
 */
export function useGlassConfirm() {
  const [ask] = useState(() => createConfirm());
  const [shown, setShown] = useState<ConfirmOptions | null>(null);
  const queue = useRef(Promise.resolve(true));
  const confirm = (o: ConfirmOptions) => {
    // One question at a time: a second one waits for the first to be answered.
    const answer = queue.current.then(async () => {
      setShown(o);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      return ask();
    });
    queue.current = answer.catch(() => false);
    return answer.then((v) => !!v, () => false);
  };
  const dialog = (
    <GlassDialog alert controller={ask.controller}>
      <GlassDialogContent className="gl-confirm">
        <GlassDialogTitle>{shown?.title}</GlassDialogTitle>
        {typeof shown?.message === "string" ? <GlassDialogDescription>{shown.message}</GlassDialogDescription> : shown?.message ? <div className="gl-confirm-body text-sm">{shown.message}</div> : null}
        <GlassDialogFooter>
          <GlassDialogClose>Cancel</GlassDialogClose>
          <GlassDialogClose variant={shown?.danger ? "destructive" : "solid"} value="confirm">
            {shown?.confirmLabel ?? "Confirm"}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
  return { confirm, dialog };
}
```

## `src/components/Brand.tsx` — logo and mark (full source)
`QsLogo` (full "QS TEAM" wordmark image, tone `blue` on dark / `ink` on light, `size` = height) and `QsMark` (square app-icon tile on `#041234`, used in the sidebar brand row at 34px). Images live in `public/brand/`.
```tsx
// The QS Team logo: "QS TEAM", "Estimate | Analyse | Deliver", the building, crane and red sweep.
// The Northcroft name, flower and "Middle East & Africa" were taken off it (Nov 2026); the original
// files are still in public/brand.
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";

/**
 * The logo comes in two colours: blue (white lettering with a soft glow) in dark mode and wherever it
 * sits on something dark, and ink (navy lettering, no glow) in light mode. Red stays red in both.
 */
export type LogoTone = "blue" | "ink";

/** The tone for the current look. `onDark`: the logo always sits on a dark background there. */
function readTone(onDark: boolean): LogoTone {
  if (typeof document === "undefined") return "blue";
  const theme = document.documentElement.dataset.theme;
  const dark = theme ? theme === "dark" : window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
  return dark || onDark ? "blue" : "ink";
}

/** Calls back when the look changes: Settings > Appearance, or the phone switching light and dark. */
function onLookChange(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette"] });
  const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
  mq?.addEventListener?.("change", cb);
  return () => {
    mo.disconnect();
    mq?.removeEventListener?.("change", cb);
  };
}

/** The logo tone for the current look, following changes as they happen. */
export function useLogoTone(onDark = false): LogoTone {
  return useSyncExternalStore(onLookChange, () => readTone(onDark), () => "blue");
}

const LOGO = "/brand/qs-team-logo-";
/** Width over height of the logo files. */
const LOGO_RATIO = 1550 / 546;
/** The logo comes in three widths; the browser picks the smallest that is sharp on the screen. */
const logoSrcSet = (tone: LogoTone) => `${LOGO}${tone}-600.webp 600w, ${LOGO}${tone}-1000.webp 1000w, ${LOGO}${tone}-1550.webp 1550w`;

/**
 * The full QS Team logo. Used on the opening screen, sign-in, the Face ID lock, Settings > About and
 * the weekly report. `size` is its height. `onDark` keeps the light version where the background is
 * always dark (the opening screen, the Face ID lock); `tone` fixes the colour (the report). `print`
 * always uses the largest file, for the report's printout and PDF.
 */
export function QsLogo({
  size = 120,
  print,
  onDark,
  tone,
  style,
  className,
}: {
  size?: number;
  print?: boolean;
  onDark?: boolean;
  tone?: LogoTone;
  style?: CSSProperties;
  className?: string;
}) {
  const auto = useLogoTone(!!onDark);
  // Some light looks still have a dark side menu, so the place decides too: light text around the
  // logo means a dark background, which needs the light version.
  const ref = useRef<HTMLSpanElement>(null);
  const [darkHere, setDarkHere] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    if (tone || onDark || !ref.current) return;
    const m = getComputedStyle(ref.current).color.match(/[\d.]+/g);
    if (!m) return;
    const [r, g, b] = m.map(Number);
    setDarkHere((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55);
  }, [auto, tone, onDark]);
  let t = tone ?? auto;
  if (!tone && !onDark && darkHere !== null && (t === "blue" || t === "ink")) t = darkHere ? "blue" : "ink";
  return (
    <span ref={ref} className={`qs-logo tone-${t}${className ? ` ${className}` : ""}`} style={style}>
      <img
        src={print ? `${LOGO}${t}-1550.webp` : `${LOGO}${t}-1000.webp`}
        srcSet={print ? undefined : logoSrcSet(t)}
        sizes={print ? undefined : `${Math.round(size * LOGO_RATIO)}px`}
        width={Math.round(size * LOGO_RATIO)}
        height={size}
        alt="QS Team"
        decoding="async"
        draggable={false}
      />
    </span>
  );
}


/**
 * The square QS Team mark: the building, crane and red sweep on dark navy (the app icon's picture).
 * Used where the full logo would be too small to read: the side menu and Team chat. `size` is its side.
 */
export function QsMark({ size = 40, style, className }: { size?: number; style?: CSSProperties; className?: string }) {
  const src = size > 80 ? "/brand/qs-team-mark-blue-512.webp" : "/brand/qs-team-mark-blue-160.webp";
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt="QS Team"
      className={className ? `qs-mark ${className}` : "qs-mark"}
      style={{ background: "#041234", ...style }}
      decoding="async"
      draggable={false}
    />
  );
}
```

## `src/components/ProjectCover.tsx` — project tile and cover (full source)
`ProjectTile` (the project's 3-letter code on its own colour, radius 28% of size; stands in for a cover photo on Projects cards and the project hero), `AddCoverButton`, `ProjectCover` (photo banner with shade; only when the project has a `cover_url`).
```tsx
// A project's cover: its photo if one was added. Without one there is no banner; the project is
// shown by a tile with its code on its colour. The lead manager and seniors can add, change or remove a photo.
import { useRef, useState } from "react";
import clsx from "clsx";
import { ImagePlus, Trash2 } from "lucide-react";
import { useInvalidate } from "@/lib/api";
import { coverCredit, removeProjectCover, setProjectCover } from "@/lib/covers";
import { errorMessage } from "@/lib/supabase";
import { inkOn } from "@/lib/color";
import type { Project } from "@/lib/types";
import { Spinner, useConfirm, useToast } from "./ui";

/** The project's code on its own colour: what stands in for a cover when there is no photo. */
export function ProjectTile({ project, size = 40 }: { project: Pick<Project, "name" | "code" | "color">; size?: number }) {
  const code = (project.code ?? project.name).replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return (
    <span className="proj-tile" style={{ ["--size" as string]: `${size}px`, background: project.color ?? "var(--text-3)", color: inkOn(project.color) }} aria-hidden>
      {code}
    </span>
  );
}

function useCover(project: Project) {
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await setProjectCover(project.id, file, project.cover_url);
      await invalidate("projects");
      toast("Cover photo updated");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onRemove() {
    if (!(await confirm({ title: "Remove the cover photo?", message: "The project goes back to its plain header.", confirmLabel: "Remove", danger: true }))) return;
    setBusy(true);
    try {
      await removeProjectCover(project.id, project.cover_url);
      await invalidate("projects");
      toast("Cover photo removed");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  }

  const input = <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files?.[0])} />;
  return { busy, pick: () => fileRef.current?.click(), onRemove, input };
}

/** "Add cover photo" for a project that has none, to sit beside Edit in the project's header. */
export function AddCoverButton({ project }: { project: Project }) {
  const cover = useCover(project);
  return (
    <>
      <button type="button" className="btn small" onClick={cover.pick} disabled={cover.busy} aria-label="Add a cover photo" title="Add a cover photo">
        {cover.busy ? <Spinner size={14} /> : <ImagePlus />} <span className="hide-mobile">Cover photo</span>
      </button>
      {cover.input}
    </>
  );
}

export function ProjectCover({ project, editable = false, size = "card" }: { project: Project; editable?: boolean; size?: "card" | "hero" }) {
  const cover = useCover(project);
  // No photo, no banner: the card and the project page show the project's tile instead.
  if (!project.cover_url) return null;

  // A cover photo the app ships with says who took it (on the project page; a tooltip on the card).
  const credit = coverCredit(project.cover_url);
  const creditText = credit ? `Photo: ${credit.by}, ${credit.licence}` : undefined;

  return (
    <div className={clsx("project-cover", size)} style={{ ["--pc" as string]: project.color }} title={size === "card" ? creditText : undefined}>
      <img src={project.cover_url} alt="" loading="lazy" decoding="async" />
      <span className="cover-shade" aria-hidden />
      {credit && size === "hero" && (
        <a className="cover-credit" href={credit.source} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          {creditText}
        </a>
      )}
      {editable && (
        <div className="cover-actions" onClick={(e) => e.preventDefault()}>
          <button type="button" className="btn small on-dark" onClick={cover.pick} disabled={cover.busy}>
            {cover.busy ? <Spinner size={14} /> : <ImagePlus />} Change cover
          </button>
          <button type="button" className="btn small on-dark" onClick={cover.onRemove} disabled={cover.busy} aria-label="Remove cover photo">
            <Trash2 />
          </button>
          {cover.input}
        </div>
      )}
    </div>
  );
}
```

## `src/lib/color.ts` — ink on a colour (used by Avatar and ProjectTile)
```ts
/** Colour helpers for people's and projects' own colours. */

function parseHex(color: string | null | undefined): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((color ?? "").trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Dark ink for initials and codes on light colours (orange, green, teal, yellow), white on the rest.
 *  White stays wherever it reaches 3:1, the least that large bold letters need. */
export const INK_DARK = "#1c1c1e";
export function inkOn(color: string | null | undefined): string {
  const rgb = parseHex(color);
  if (!rgb) return "#fff";
  return 1.05 / (luminance(rgb) + 0.05) >= 3 ? "#fff" : INK_DARK;
}
```

Other shared components (not reproduced; mostly behaviour): `Swipe.tsx` (`SwipeRow` with leading/trailing coloured actions), `Morph.tsx` (`MorphLink`: card → page view transition), `ContextMenu.tsx` (long-press glass menu, `.ctx-menu`), `Illustrations.tsx` (small navy-and-red line drawings for `Empty`), `People.tsx` (person card popover), `Tracked.tsx` (stopwatch/working-now strip), `Voice.tsx` (voice notes), `Attachments.tsx`, `CommentThread.tsx` (chat thread + composer), `Search.tsx` (global search panel), `Offline.tsx`.

---

## Primitive CSS: `src/styles/core.css` (base layer; liquid re-skins it, see `theme.md`)

### Building blocks — card, card-head, grids, utilities, stat, buttons, icon buttons, pills, badges, avatars, segmented, tabs, fields, switch, lists, tables, progress, empty, spinner, skeleton, sheets, toasts, banner, section titles (lines 780–1438)
```css
/* src/styles/core.css lines 780-1438 */
/* ================================================================== building blocks */
.card { padding: var(--pad); }
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
  min-width: 0;
}
/* On the smallest phones (320 px) a title and its button didn't fit on one line and the button ran
   off the screen; there the button drops under the title. */
@media (max-width: 359px) {
  .card-head { flex-wrap: wrap; row-gap: 8px; }
  .card-head > .row { flex-wrap: wrap; }
}
.card-head h2,
.card-head h3 {
  font-size: var(--t-headline);
  font-weight: 600;
  letter-spacing: -0.01em;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.card-head h2 svg,
.card-head h3 svg { width: 19px; height: 19px; color: var(--accent); stroke-width: 2; flex: none; }
.card-head a,
.card-head .link { font-size: var(--t-sub); font-weight: 500; }

.grid { display: grid; gap: 14px; }
.grid-2 { display: grid; gap: 14px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.grid-3 { display: grid; gap: 14px; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.grid-4 { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
@media (max-width: 1100px) { .grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 899px) {
  .grid-2, .grid-3 { grid-template-columns: minmax(0, 1fr); }
  .grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.stack { display: flex; flex-direction: column; gap: 14px; }
.row { display: flex; align-items: center; gap: 10px; }
.row.wrap { flex-wrap: wrap; }
.spacer { flex: 1; }
.muted { color: var(--text-2); }
.faint { color: var(--text-3); }
.small { font-size: var(--t-foot); }
.tiny { font-size: var(--t-cap); }
.bold { font-weight: 600; }
.nowrap { white-space: nowrap; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.num { font-variant-numeric: tabular-nums; }
.divider { height: 0.5px; background: var(--separator); margin: 4px 0; border: 0; }
.danger-text { color: var(--red); }
.success-text { color: var(--green); }
.warn-text { color: var(--orange); }

/* ---- stat tiles: a number, a label, like the Health and Fitness summaries */
.stat {
  padding: 14px 15px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.stat .label { font-size: var(--t-foot); color: var(--text-2); font-weight: 600; display: flex; align-items: center; gap: 6px; }
.stat .label svg { width: 15px; height: 15px; color: var(--accent); }
.stat .value { font-family: var(--font-rounded); font-size: 28px; font-weight: 700; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; line-height: 1.12; }
.stat .hint { font-size: var(--t-cap); color: var(--text-3); }

/* ---- buttons: capsules. Plain ones are tinted grey with the accent label; the main action is
   filled; glassy ones float. */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 15px;
  border-radius: 999px;
  border: 0;
  background: var(--fill);
  color: var(--accent-ink, var(--accent));
  font-weight: 600;
  font-size: var(--t-sub);
  letter-spacing: -0.01em;
  white-space: nowrap;
  text-decoration: none;
  transition: transform 0.4s var(--spring), background 0.2s var(--ease), box-shadow 0.2s var(--ease), opacity 0.2s;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.btn svg { width: 17px; height: 17px; stroke-width: 2.1; flex: none; }
.btn:hover { background: var(--fill-2); }
.btn:active { transform: scale(0.95); transition-duration: 0.08s, 0.2s, 0.2s, 0.2s; }
.btn:disabled,
.btn[aria-disabled="true"] { opacity: 0.4; pointer-events: none; }
.btn.primary,
.btn.brand {
  background: var(--accent-fill, var(--accent));
  color: var(--on-accent);
  box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.35);
}
.btn.primary:hover,
.btn.brand:hover { background: var(--accent-fill-press, var(--accent-press)); }
.btn.success { background: var(--green-fill); color: #fff; }
.btn.danger { background: var(--red-soft); color: var(--red); }
.btn.warn { background: var(--orange-soft); color: var(--orange); }
.btn.glassy { color: var(--text); }
.btn.glassy:hover { background-color: var(--glass-strong); }
.btn.ghost,
.btn.plain { background: transparent; }
.btn.ghost:hover,
.btn.plain:hover { background: var(--fill); }
.btn.on-dark { background: rgba(255, 255, 255, 0.18); color: #fff; }
.btn.small { height: 30px; padding: 0 12px; font-size: var(--t-foot); }
.btn.small svg { width: 15px; height: 15px; }
.btn.large { height: 50px; padding: 0 24px; font-size: 17px; }
.btn.large svg { width: 20px; height: 20px; }
.btn.btn-wide { width: 100%; }
.btn.loading { opacity: 0.6; pointer-events: none; }

.icon-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  border: 0;
  background: var(--fill);
  color: var(--accent);
  flex-shrink: 0;
  padding: 0;
  transition: background 0.2s, transform 0.4s var(--spring);
  position: relative;
  -webkit-touch-callout: none;
}
.icon-btn:hover { background: var(--fill-2); }
.icon-btn:active { transform: scale(0.9); transition-duration: 0.08s, 0.08s; }
.icon-btn svg { width: 18px; height: 18px; stroke-width: 2; }
.icon-btn.small { width: 30px; height: 30px; }
.icon-btn.small svg { width: 15px; height: 15px; }
.icon-btn.plain { background: transparent; }
.icon-btn.plain:hover { background: var(--fill); }
.icon-btn.glassy { color: var(--text); }
.icon-btn .dot {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 17px;
  height: 17px;
  border-radius: 9px;
  background: var(--brand-red);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  display: grid;
  place-items: center;
  padding: 0 4px;
}

/* ---- pills (tags) and badges */
.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: var(--t-cap);
  font-weight: 600;
  background: var(--fill);
  color: var(--text-2);
  white-space: nowrap;
  vertical-align: middle;
}
.pill svg { width: 12px; height: 12px; stroke-width: 2.2; }
.pill.blue { background: var(--accent-soft); color: var(--accent-ink, var(--accent)); }
.pill.green { background: var(--green-soft); color: var(--green); }
.pill.orange { background: var(--orange-soft); color: var(--orange); }
.pill.red { background: var(--red-soft); color: var(--red); }
.pill.purple { background: var(--purple-soft); color: var(--purple); }
.pill.teal { background: var(--teal-soft); color: var(--teal); }
.pill.yellow { background: var(--yellow-soft); color: var(--yellow); }
.pill.gray { background: var(--fill); color: var(--text-2); }
.pill.lg { height: 28px; font-size: var(--t-foot); padding: 0 11px; }
.dot-swatch { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; display: inline-block; }
.badge {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--brand-red);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  display: inline-grid;
  place-items: center;
}

/* ---- avatars */
.avatar {
  --size: 32px;
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  display: inline-grid;
  place-items: center;
  font-family: var(--font-rounded);
  font-weight: 600;
  font-size: calc(var(--size) * 0.4);
  color: #fff;
  flex-shrink: 0;
  letter-spacing: 0;
  user-select: none;
}
.avatar.photo { object-fit: cover; background: var(--fill-2); padding: 0; }
.photo-picker { position: relative; border: 0; padding: 0; background: none; border-radius: 50%; flex-shrink: 0; }
.photo-picker .photo-badge {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--accent);
  color: #fff;
  border: 3px solid var(--solid);
}
.pname { display: inline-flex; align-items: center; gap: 5px; vertical-align: middle; white-space: nowrap; max-width: 100%; }
.pname-text { overflow: hidden; text-overflow: ellipsis; }
.pnames { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; vertical-align: middle; }
.avatar-stack { display: inline-flex; }
.avatar-stack .avatar { margin-left: -8px; border: 2px solid var(--solid); }
.avatar-stack .avatar:first-child { margin-left: 0; }
.avatar-on {
  --size: 32px;
  position: relative;
  display: inline-grid;
  flex-shrink: 0;
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
}
.online-dot {
  position: absolute;
  right: 0;
  bottom: 0;
  width: clamp(9px, calc(var(--size) * 0.26), 18px);
  height: clamp(9px, calc(var(--size) * 0.26), 18px);
  border-radius: 50%;
  background: var(--green-fill);
  border: clamp(2px, calc(var(--size) * 0.035), 3px) solid var(--solid);
  box-sizing: border-box;
  animation: online-in 0.3s var(--spring);
}
@keyframes online-in {
  from { transform: scale(0); }
  to { transform: scale(1); }
}
.avatar-stack > .avatar-on { margin-left: -8px; }
.avatar-stack > .avatar-on:first-child { margin-left: 0; }
.avatar-stack .avatar-on > .avatar { margin-left: 0; }

/* ---- segmented control: a capsule with a lens that slides to the choice */
.segmented {
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  background: var(--fill);
  gap: 0;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.segmented::-webkit-scrollbar { display: none; }
:is(.segmented, .tabs)[data-more="right"] {
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 40px), transparent);
}
:is(.segmented, .tabs)[data-more="left"] {
  -webkit-mask-image: linear-gradient(to left, #000 calc(100% - 40px), transparent);
  mask-image: linear-gradient(to left, #000 calc(100% - 40px), transparent);
}
:is(.segmented, .tabs)[data-more="left right"] {
  -webkit-mask-image: linear-gradient(to right, transparent, #000 40px, #000 calc(100% - 40px), transparent);
  mask-image: linear-gradient(to right, transparent, #000 40px, #000 calc(100% - 40px), transparent);
}
.segmented button {
  border: 0;
  background: transparent;
  height: 30px;
  padding: 0 14px;
  border-radius: 999px;
  font-weight: 500;
  font-size: var(--t-foot);
  color: var(--text);
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1 0 auto;
  transition: background 0.3s var(--spring), transform 0.35s var(--spring), box-shadow 0.3s var(--ease);
}
.segmented button:active { transform: scale(0.95); }
.segmented button.active {
  background: var(--solid);
  font-weight: 600;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.12), 0 0 0 0.5px rgba(0, 0, 0, 0.04);
  animation: lens-in 0.4s var(--spring);
}
:root[data-theme="dark"] .segmented button.active { background: #636366; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .segmented button.active { background: #636366; } }
.segmented button .n { font-size: var(--t-cap); color: var(--text-2); }
@keyframes lens-in {
  from { transform: scale(0.86); }
  to { transform: none; }
}

/* ---- tabs inside pages: the same capsule */
.tabs {
  display: flex;
  gap: 0;
  padding: 2px;
  border-radius: 999px;
  background: var(--fill);
  overflow-x: auto;
  scrollbar-width: none;
  margin-bottom: 16px;
  width: fit-content;
  max-width: 100%;
}
.tabs::-webkit-scrollbar { display: none; }
.tabs a,
.tabs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 14px;
  border-radius: 999px;
  color: var(--text);
  font-weight: 500;
  font-size: var(--t-foot);
  white-space: nowrap;
  border: 0;
  background: transparent;
  transition: background 0.3s var(--spring), transform 0.35s var(--spring);
}
.tabs a svg,
.tabs button svg { width: 15px; height: 15px; }
.tabs a:active,
.tabs button:active { transform: scale(0.95); }
.tabs a.active,
.tabs button.active {
  background: var(--solid);
  color: var(--text);
  font-weight: 600;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.12);
  animation: lens-in 0.4s var(--spring);
}
:root[data-theme="dark"] :is(.tabs a.active, .tabs button.active) { background: #636366; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) :is(.tabs a.active, .tabs button.active) { background: #636366; } }

/* ---- forms: filled fields, like iOS, with a thin grey edge so they stand out in bright sun
   (the fill alone was 1.1:1 against the page; the edge is 3:1 or more in light and dark) */
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.field > span,
.field-label { font-size: var(--t-foot); font-weight: 500; color: var(--text-2); padding-left: 2px; }
.input,
.select,
.textarea {
  width: 100%;
  min-height: 44px;
  padding: 10px 13px;
  border-radius: 12px;
  border: 0;
  background: var(--fill);
  box-shadow: inset 0 0 0 1px var(--field-edge);
  color: var(--text);
  font-size: 16px;
  outline: none;
  transition: box-shadow 0.2s var(--ease), background 0.2s var(--ease);
  -webkit-appearance: none;
  appearance: none;
}
.solid .input,
.glass .input,
.solid .select,
.glass .select,
.solid .textarea,
.glass .textarea { background: var(--solid-2); }
:root[data-theme="dark"] :is(.solid, .glass) :is(.input, .select, .textarea) { background: var(--solid-2); }
.select {
  padding-right: 36px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%238e8e93' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 13px center;
}
@media (min-width: 900px) {
  .input, .select, .textarea { font-size: 14.5px; min-height: 38px; padding: 8px 12px; border-radius: 10px; }
}
.textarea { min-height: 100px; resize: vertical; line-height: 1.45; }
.input:focus,
.select:focus,
.textarea:focus {
  box-shadow: 0 0 0 2px var(--accent);
}
.input[type="date"],
.input[type="time"] { min-width: 0; }
.form-grid { display: grid; gap: 12px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.form-grid .full { grid-column: 1 / -1; }
@media (max-width: 599px) { .form-grid { grid-template-columns: minmax(0, 1fr); } }
.check {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 500;
  cursor: pointer;
}
.check input { width: 22px; height: 22px; accent-color: var(--accent); }

/* ---- switch: iOS green, with a knob that swells under the finger */
.switch { position: relative; width: 51px; height: 31px; flex-shrink: 0; display: inline-block; }
.switch input { opacity: 0; width: 0; height: 0; position: absolute; }
.switch .track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: var(--fill-2);
  transition: background 0.3s var(--ease);
  cursor: pointer;
}
.switch .track::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 27px;
  height: 27px;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.15), 0 1px 1px rgba(0, 0, 0, 0.1);
  transition: transform 0.4s var(--spring), width 0.3s var(--spring);
}
.switch:active .track::after { width: 33px; }
.switch input:checked + .track { background: var(--green-fill); }
.switch input:checked + .track::after { transform: translateX(20px); }
.switch:active input:checked + .track::after { transform: translateX(14px); }
.switch input:disabled + .track { opacity: 0.45; cursor: default; }
.switch input:focus-visible + .track { outline: 3px solid var(--accent-soft); }

/* ---- lists: inset grouped rows with hairlines that start where the text starts */
.list { display: flex; flex-direction: column; }
.list-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: var(--row-y) 2px;
  border-bottom: 0.5px solid var(--separator);
  color: var(--text);
  min-width: 0;
  transition: background 0.3s var(--ease);
}
.list-item:last-child { border-bottom: 0; }
a.list-item,
button.list-item { border-radius: 12px; }
a.list-item:hover,
button.list-item:hover { background: var(--fill); }
a.list-item:active,
button.list-item:active { background: var(--fill-2); transition-duration: 0.05s; }
button.list-item { background: none; border-left: 0; border-right: 0; border-top: 0; text-align: left; width: 100%; }
.list-item .grow { flex: 1; min-width: 0; }
.list-item .title { font-weight: 500; font-size: var(--t-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.list-item .meta { font-size: var(--t-foot); color: var(--text-2); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 1px; }
.list-item .chev { color: var(--text-4); width: 16px; height: 16px; flex: none; }

/* ---- tables: numbers on a solid surface, hairline rows */
.table-wrap { overflow-x: auto; border-radius: var(--r); -webkit-overflow-scrolling: touch; }
.table { width: 100%; border-collapse: collapse; font-size: var(--t-foot); min-width: 640px; }
.table th {
  text-align: left;
  font-size: var(--t-cap);
  font-weight: 600;
  color: var(--text-2);
  padding: 9px 12px;
  border-bottom: 0.5px solid var(--separator);
  background: var(--solid);
  white-space: nowrap;
  position: sticky;
  top: 0;
}
.table td { padding: 10px 12px; border-bottom: 0.5px solid var(--separator); vertical-align: middle; }
.table tr:last-child td { border-bottom: 0; }
.table tbody tr { transition: background 0.2s; }
.table tbody tr.clickable { cursor: pointer; }
.table tbody tr.clickable:hover { background: var(--fill); }
.table .r { text-align: right; }
.table tfoot td { font-weight: 700; background: var(--solid-2); }

/* ---- progress */
.progress { height: 6px; border-radius: 999px; background: var(--fill-2); overflow: hidden; }
.progress > i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width 0.6s var(--spring-soft); }

/* ---- empty and loading */
.empty {
  text-align: center;
  padding: 26px 18px;
  color: var(--text-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-size: var(--t-sub);
}
.empty svg { width: 38px; height: 38px; color: var(--text-3); stroke-width: 1.5; margin-bottom: 4px; }
.empty b { color: var(--text); font-size: var(--t-headline); font-weight: 600; }
.spinner {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2.5px solid var(--fill-2);
  border-top-color: var(--text-2);
  animation: spin 0.8s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
.center-screen { min-height: 70dvh; display: grid; place-items: center; }
.skeleton {
  background: linear-gradient(90deg, var(--fill) 25%, var(--fill-2) 37%, var(--fill) 63%);
  background-size: 400% 100%;
  animation: shimmer 1.5s ease infinite;
  border-radius: 8px;
}
@keyframes shimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }

/* ---- sheets: glass that rises from the bottom on phones (inset from the edges, like iOS 26),
   and a centred panel on computers */
.sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: var(--scrim);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  opacity: 0;
  /* No will-change: opacity here: it would cut the sheet's blur off from the page behind
     (Chrome treats it as a backdrop root), so text would show through the sheet sharp. */
}
.sheet {
  width: 100%;
  max-width: 620px;
  max-height: calc(100dvh - 48px);
  display: flex;
  flex-direction: column;
  border-radius: var(--r-xl);
  overflow: hidden;
  will-change: transform, opacity;
}
.sheet.wide { max-width: 860px; }
.sheet-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 16px 10px 20px;
}
.sheet-head h2 { font-size: var(--t-headline); font-weight: 600; flex: 1; letter-spacing: -0.01em; }
.sheet-head .icon-btn { background: var(--fill); color: var(--text-2); }
.sheet-body { padding: 8px 20px 20px; overflow-y: auto; flex: 1; -webkit-overflow-scrolling: touch; }
.sheet-foot {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
  padding: 10px 16px calc(14px + var(--safe-bottom));
  flex-wrap: wrap;
}
.sheet .grabber { display: none; width: 36px; height: 5px; border-radius: 3px; background: var(--fill-3); margin: 6px auto 0; }
@keyframes fade-in { from { opacity: 0; } }
@media (max-width: 899px) {
  .sheet-backdrop { align-items: flex-end; padding: 0 8px calc(8px + var(--safe-bottom)); }
  .sheet,
  .sheet.wide {
    max-width: none;
    max-height: calc(100dvh - var(--safe-top) - 20px);
    border-radius: 34px;
  }
  .sheet-foot { padding-bottom: 14px; }
  .sheet .grabber { display: block; margin: 0 auto; padding: 0; box-sizing: content-box; border: 9px solid transparent; border-width: 7px 40px 3px; background-clip: padding-box; touch-action: none; }
  .sheet-head { touch-action: none; }
  .sheet-foot .btn { flex: 1; height: 50px; font-size: 17px; }
}

/* ---- toasts: a capsule of glass at the top, like a Live Activity alert */
.toasts {
  position: fixed;
  z-index: 200;
  left: 50%;
  transform: translateX(-50%);
  top: calc(var(--safe-top) + 10px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: min(460px, calc(100vw - 24px));
  pointer-events: none;
}
.toast {
  padding: 11px 18px 11px 14px;
  border-radius: 26px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 500;
  font-size: var(--t-sub);
  pointer-events: auto;
  max-width: 100%;
  animation: toast-in 0.5s var(--spring);
}
.toast svg { width: 22px; height: 22px; flex-shrink: 0; }
.toast.error svg { color: var(--red-fill); }
.toast.success svg { color: var(--green-fill); }
.toast.info svg { color: var(--accent); }
@keyframes toast-in { from { opacity: 0; transform: translateY(-14px) scale(0.9); } }

/* ---- banner: a note on a solid card */
.banner {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 13px 15px;
  border-radius: var(--r-lg);
  margin-bottom: 16px;
  background: var(--solid);
  color: var(--text);
}
.banner svg { width: 24px; height: 24px; flex-shrink: 0; color: var(--accent); }
.banner .grow { flex: 1; min-width: 0; }

/* ---- grouped section headers */
.section-title {
  font-size: var(--t-foot);
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  color: var(--text-2);
  margin: 18px 16px 7px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.section-title .n { color: var(--text-3); font-weight: 500; }
.section-title.red { color: var(--red); }

```

### Task rows, status ring, due, priority (lines 1439–1538)
```css
/* src/styles/core.css lines 1439-1538 */
/* ================================================================== tasks */
/* Like Reminders: a round check, the title, and a quiet line underneath. */
.task-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: var(--row-y) 4px;
  border-radius: 12px;
  color: var(--text);
  transition: background 0.3s var(--ease);
  min-width: 0;
  position: relative;
}
.task-row + .task-row { border-radius: 12px; }
.task-row + .task-row::before {
  content: "";
  position: absolute;
  top: 0;
  left: 38px;
  right: 0;
  height: 0.5px;
  background: var(--separator);
}
.task-row:hover { background: var(--fill); }
.task-row:active { background: var(--fill-2); transition-duration: 0.05s; }
.task-row .body { flex: 1; min-width: 0; }
.task-row .t { font-weight: 400; font-size: var(--t-body); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.task-row.done .t { color: var(--text-3); text-decoration: none; }
.task-row .m { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: var(--t-foot); color: var(--text-2); margin-top: 2px; }
.task-row .m .sep { color: var(--text-4); }
.status-ring {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1.6px solid var(--text-4);
  flex-shrink: 0;
  display: grid;
  place-items: center;
  color: #fff;
  transition: background 0.3s var(--ease), border-color 0.3s var(--ease);
}
.status-ring svg { width: 13px; height: 13px; stroke-width: 3; }
.status-ring.in_progress { border-color: var(--accent); background: conic-gradient(var(--accent) 0 50%, transparent 50% 100%); }
.status-ring.in_review { border-color: var(--purple-fill); background: var(--purple-fill); }
.status-ring.done { border-color: var(--accent); background: var(--accent); }
.due { display: inline-flex; align-items: center; gap: 4px; font-weight: 500; }
.due svg { width: 13px; height: 13px; }
.due.overdue { color: var(--red); font-weight: 600; }
.due.today { color: var(--orange); font-weight: 600; }

/* Priority: a small tag, the way Reminders flags importance. No gloss, no glow. */
.prio {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px 0 5px;
  border-radius: 999px;
  border: 0;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  color: var(--yellow);
  background: var(--yellow-soft);
  vertical-align: middle;
}
.prio svg { width: 12px; height: 12px; flex: none; stroke-width: 2.3; }
.prio.urgent { color: #fff; background: #d70015; }
.prio.high { color: var(--red); background: var(--red-soft); }
.prio.low { color: var(--green); background: var(--green-soft); }
.prio.small { height: 18px; font-size: 11px; padding: 0 6px 0 4px; }
.task-row.done .prio,
.board-card.done .prio { opacity: 0.5; }
.prio-picker { display: flex; flex-wrap: wrap; gap: 8px; }
.prio-picker .prio {
  height: 36px;
  padding: 0 15px 0 11px;
  font-size: var(--t-sub);
  gap: 6px;
  cursor: pointer;
  font-family: inherit;
  transition: transform 0.35s var(--spring), background 0.2s;
}
.prio-picker .prio svg { width: 16px; height: 16px; }
.prio-picker .prio:active { transform: scale(0.95); }
.prio-picker .prio:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.prio-picker .prio.off { color: var(--text); background: var(--fill); }
.prio-picker .prio.off.urgent svg,
.prio-picker .prio.off.high svg { color: var(--red-fill); }
.prio-picker .prio.off.normal svg { color: var(--yellow-fill); }
.prio-picker .prio.off.low svg { color: var(--green-fill); }
.prio-picker .prio.off:hover { background: var(--fill-2); }
.prio-picker .prio:disabled { cursor: default; opacity: 0.5; }
@media (max-width: 599px) {
  .prio-picker { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .prio-picker .prio { justify-content: center; padding: 0 6px; font-size: var(--t-foot); gap: 3px; }
}

```

### Grouped lists (Settings style) (lines 1694–1761)
```css
/* src/styles/core.css lines 1694-1761 */
/* ================================================================== grouped lists (Settings style) */
/* A rounded group of rows, each with a coloured tile, a label, a detail and a chevron. */
.group {
  background: var(--solid);
  border-radius: var(--r-lg);
  overflow: hidden;
}
.group + .group { margin-top: 22px; }
.group-title {
  font-size: var(--t-foot);
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  color: var(--text-2);
  margin: 22px 16px 7px;
}
.group-title + .group { margin-top: 0; }
.group-foot { font-size: var(--t-foot); color: var(--text-2); margin: 7px 16px 0; }
.group-row {
  display: flex;
  align-items: center;
  gap: 13px;
  min-height: 46px;
  padding: 0 14px 0 14px;
  color: var(--text);
  background: none;
  border: 0;
  width: 100%;
  text-align: left;
  font-size: var(--t-body);
  position: relative;
  transition: background 0.25s var(--ease);
}
.group-row:hover { background: var(--fill); }
.group-row:active { background: var(--fill-2); transition-duration: 0.05s; }
.group-row + .group-row::before {
  content: "";
  position: absolute;
  top: 0;
  left: 56px;
  right: 0;
  height: 0.5px;
  background: var(--separator);
}
.group-row.no-tile + .group-row::before,
.group-row.no-tile::before { left: 16px; }
.group-row .tile {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  color: #fff;
  flex: none;
  box-shadow: inset 0 0.5px 0 rgba(255, 255, 255, 0.4);
}
.group-row .tile svg { width: 18px; height: 18px; stroke-width: 2.1; }
.group-row .label { flex: 1; min-width: 0; padding: 11px 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.group-row .label small { display: block; font-size: var(--t-foot); color: var(--text-2); white-space: normal; }
.group-row .detail { color: var(--text-2); font-size: var(--t-sub); white-space: nowrap; }
.group-row .chev { width: 15px; height: 15px; color: var(--text-4); flex: none; stroke-width: 2.6; }
.group-row .badge { margin-left: 4px; }
.group-row.danger { color: var(--red); justify-content: center; }
.group-row.profile { min-height: 76px; gap: 14px; }
.group-row.profile .label b { display: block; font-size: 19px; font-weight: 600; letter-spacing: -0.01em; }
.topbar .bar-btn { position: relative; }
.brand .logo-mark { flex: none; border-radius: 9px; box-shadow: none; }
.topbar .bar-dot { position: absolute; top: 4px; right: 4px; width: 11px; height: 11px; border-radius: 50%; background: var(--brand-red); border: 2px solid var(--bg); }
```

### Search field (lines 1783–1813)
```css
/* src/styles/core.css lines 1783-1813 */
/* ---- the search field at the top of a list (components/ui.tsx SearchField) */
.search-field {
  position: relative;
  display: flex;
  align-items: center;
  height: 38px;
  border-radius: 999px;
  background: var(--fill);
  box-shadow: inset 0 0 0 1px var(--field-edge);
  margin: 4px 0 10px;
}
.search-field > svg { position: absolute; left: 12px; width: 17px; height: 17px; color: var(--text-2); pointer-events: none; }
.search-field input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  padding: 0 38px 0 36px;
  font-size: var(--t-body);
  color: var(--text);
  outline: none;
  -webkit-appearance: none;
  appearance: none;
}
.search-field input::placeholder { color: var(--text-2); }
.search-field input::-webkit-search-cancel-button { display: none; }
.search-field:focus-within { box-shadow: 0 0 0 2px var(--accent); }
.search-clear { position: absolute; right: 6px; border: 0; background: none; padding: 4px; color: var(--text-3); display: grid; place-items: center; }
.search-clear svg { width: 18px; height: 18px; fill: var(--text-3); color: var(--bg); }
.group-foot + .group, .group-foot + div > .group:first-child { margin-top: 22px; }
```
