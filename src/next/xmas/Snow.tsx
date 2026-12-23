// Snow over the new screens: soft flakes and a few crystals that turn as they fall. It's drawn behind
// the words, never takes a tap, rests while the app is hidden, and is off when movement is off.
import { useEffect, useRef } from "react";

interface Flake {
  x: number;
  y: number;
  z: number;
  r: number;
  sway: number;
  turn: number;
  spin: number;
  star: boolean;
}

/** A soft round flake. By day it's a cool blue-white, or it would vanish on white glass. */
function dot(night: boolean) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (night) {
    // Dimmer at night, so white words stay clear of it.
    f.addColorStop(0, "rgba(176,204,240,.72)");
    f.addColorStop(0.35, "rgba(160,192,234,.5)");
    f.addColorStop(1, "rgba(150,184,230,0)");
  } else {
    f.addColorStop(0, "rgba(255,255,255,1)");
    f.addColorStop(0.28, "rgba(236,245,255,.95)");
    f.addColorStop(0.62, "rgba(160,196,232,.5)");
    f.addColorStop(1, "rgba(160,196,232,0)");
  }
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return c;
}
/** A six-armed crystal. */
function crystal(night: boolean) {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  g.translate(48, 48);
  g.strokeStyle = night ? "rgba(160,192,234,.7)" : "rgba(104,156,206,.9)";
  g.lineWidth = 5;
  g.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -42);
    for (const [at, len] of [[18, 10], [30, 11]]) {
      g.moveTo(0, -at);
      g.lineTo(-len, -at - len);
      g.moveTo(0, -at);
      g.lineTo(len, -at - len);
    }
    g.stroke();
  }
  return c;
}

export default function Snow({ night }: { night: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const soft = dot(night);
    const star = crystal(night);
    let w = 0;
    let h = 0;
    let flakes: Flake[] = [];
    const size = () => {
      const k = Math.min(1.5, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      g.setTransform(k, 0, 0, k, 0, 0);
      const n = Math.round(Math.min(110, 34 + (w * h) / 12000));
      flakes = Array.from({ length: n }, (_, i) => {
        const z = Math.random();
        const isStar = i % 9 === 0;
        return { x: Math.random() * w, y: Math.random() * h, z, r: isStar ? 6 + z * 5 : 2.2 + z * 4.4, sway: Math.random() * 6.3, turn: Math.random() * 6.3, spin: 0.4 + Math.random() * 0.9, star: isStar };
      });
    };
    size();
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Thirty times a second is smooth enough for snow, and half the work.
      if (now - last < 31) return;
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += (16 + f.z * 34) * dt;
        f.sway += dt * (0.5 + f.z * 0.5);
        f.turn += dt * f.spin;
        const x = f.x + Math.sin(f.sway) * (6 + f.z * 12);
        if (f.y > h + 12) {
          f.y = -12;
          f.x = Math.random() * w;
        }
        g.globalAlpha = (f.star ? 0.5 : 0.62) + f.z * 0.34;
        if (f.star) {
          g.save();
          g.translate(x, f.y);
          g.rotate(f.turn * 0.6);
          // Narrower and wider as it turns: a flat crystal tumbling in the air.
          g.scale(0.25 + 0.75 * Math.abs(Math.cos(f.turn)), 1);
          g.drawImage(star, -f.r, -f.r, f.r * 2, f.r * 2);
          g.restore();
        } else g.drawImage(soft, x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
    };
    const play = () => {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    play();
    const seen = new ResizeObserver(() => (canvas.clientWidth !== w || Math.abs(canvas.clientHeight - h) > 120) && size());
    seen.observe(canvas);
    document.addEventListener("visibilitychange", play);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      document.removeEventListener("visibilitychange", play);
    };
  }, [night]);
  return <canvas ref={ref} className="nx-snow" aria-hidden />;
}
