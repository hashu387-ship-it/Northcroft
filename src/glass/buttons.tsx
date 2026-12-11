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
