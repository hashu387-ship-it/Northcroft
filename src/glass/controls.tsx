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
