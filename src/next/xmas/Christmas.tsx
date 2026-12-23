// The Christmas card at the top of Today, 23 to 26 December. The gold words show at once; the 3D scene
// takes their place when it's ready, and they simply stay if this phone can't draw it. A tap opens it
// full screen, a small cross puts it away on this device for the year.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { todayISO } from "@/lib/time";
import { moves, useLook } from "../flag";
import { Icon } from "../icons";
import { LINES } from "./letters";
import { closedHere, closeHere, isChristmas } from "./season";
import "./xmas.css";

export default function Christmas() {
  const today = todayISO();
  const [gone, setGone] = useState(() => closedHere(today));
  const [full, setFull] = useState(false);
  if (!isChristmas(today) || gone) return null;
  return (
    <section className="nx-xmas wide" aria-label="Happy Christmas">
      <button type="button" className="see" onClick={() => setFull(true)} aria-label="Happy Christmas. See it full screen">
        {!full && <Show />}
      </button>
      <button type="button" className="shut" aria-label="Put the Christmas card away" onClick={() => (closeHere(today), setGone(true))}>
        <Icon n="close" />
      </button>
      {full && <Full onClose={() => setFull(false)} />}
    </section>
  );
}

function Show() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  const { move } = useLook();
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    // After the screen has settled, so it never holds up checking in.
    const wait = window.setTimeout(() => {
      void import("./scene3d")
        .then((m) => {
          if (live && canvas.current) stop = m.startShow(canvas.current, { move, onReady: () => setOn(true) }).destroy;
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(wait);
      stop?.();
      setOn(false);
    };
  }, [move]);
  return (
    <span className="nx-xmas-show" data-on={on || undefined}>
      {/* A new canvas when the movement switch changes: a used one can't start again. */}
      <canvas key={String(move)} ref={canvas} aria-hidden />
      <Words />
    </span>
  );
}

/** The same words, flat, in gold. */
function Words() {
  return (
    <svg className="nx-xmas-words" viewBox="-60 -860 4800 2080" aria-hidden="true">
      <defs>
        <linearGradient id="nx-xmas-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe9ae" />
          <stop offset="0.5" stopColor="#f2bf4f" />
          <stop offset="1" stopColor="#c88a1d" />
        </linearGradient>
      </defs>
      {LINES.map((l, i) => (
        <g key={i} transform={`translate(${(4662 - l.w) / 2} ${i * 980}) scale(1 -1)`} fill="url(#nx-xmas-gold)">
          {l.d.map((d, j) => <path key={j} d={d} />)}
        </g>
      ))}
    </svg>
  );
}

function Full({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = box.current;
    if (!d) return;
    if (!d.open) d.showModal();
    if (moves()) d.animate([{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: "cubic-bezier(.3,1.1,.4,1)" });
  }, []);
  return createPortal(
    <dialog ref={box} className="nx nx-xmas-full" aria-label="Happy Christmas" onClose={onClose} onClick={onClose}>
      <Show />
      <p>To everyone at Northcroft</p>
      <button type="button" className="nx-round" aria-label="Close" onClick={onClose}>
        <Icon n="close" />
      </button>
    </dialog>,
    document.body,
  );
}
