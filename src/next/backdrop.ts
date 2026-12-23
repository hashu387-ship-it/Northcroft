// What sits behind the glass: four sheets of silk, each a surface swept between two curves and lit from
// the top left. Their edges are crisp, so the glass can be seen bending them. The top stays quiet,
// because the greeting sits on it. Sea and sand colours by day, black and deep blue at night.
// Drawn once per screen size and theme; nothing is downloaded.
type Curve = [number, number, number, number, number, number, number, number];
interface Sheet {
  from: Curve;
  to: Curve;
  day: string[];
  night: string[];
}

const GROUND = { day: ["#f4f8fb", "#dfeaf2"], night: ["#0c0d10", "#050608"] };
const SHEETS: Sheet[] = [
  { from: [-0.2, 0.05, 0.3, 0, 0.62, 0.25, 1.25, 0.08], to: [-0.2, 0.42, 0.3, 0.24, 0.62, 0.6, 1.25, 0.42], day: ["#f1f8fd", "#b9ddf4", "#6db6e6"], night: ["#2a2d33", "#17191d", "#0a0b0d"] },
  { from: [-0.2, 0.27, 0.32, 0.15, 0.6, 0.5, 1.25, 0.27], to: [-0.2, 0.62, 0.3, 0.5, 0.66, 0.84, 1.25, 0.6], day: ["#8ccbf3", "#3f9fe0", "#1a6db4"], night: ["#1f5f9e", "#123a66", "#071a30"] },
  { from: [-0.2, 0.5, 0.34, 0.36, 0.58, 0.78, 1.25, 0.47], to: [-0.2, 0.84, 0.3, 0.74, 0.68, 1.04, 1.25, 0.8], day: ["#a6e0e6", "#4bb4c8", "#2389ab"], night: ["#33363d", "#1c1e23", "#0b0c0f"] },
  { from: [-0.2, 0.73, 0.32, 0.6, 0.6, 1, 1.25, 0.68], to: [-0.2, 1.2, 0.3, 1.1, 0.7, 1.3, 1.25, 1.2], day: ["#fbf5ea", "#ecdfcb", "#d6c3a6"], night: ["#1b6f86", "#0f4353", "#061c25"] },
];

type Rgb = number[];
const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i] - v) * t);
const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(v)).join()})`;
const ramp = (stops: Rgb[], t: number): Rgb => {
  const p = Math.min(1, t) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  return mix(stops[i], stops[i + 1], p - i);
};
const WHITE = [255, 255, 255];

function sheet(x: CanvasRenderingContext2D, w: number, h: number, s: Sheet, night: boolean, first: boolean) {
  const at = (t: number) => s.from.map((v, i) => (v + (s.to[i] - v) * t) * (i % 2 ? h : w));
  const trace = (p: number[]) => {
    x.beginPath();
    x.moveTo(p[0], p[1]);
    x.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
  };
  const A = at(0);
  const B = at(1);
  const cols = (night ? s.night : s.day).map(hex);
  const gap = Math.max(...[0, 2, 4, 6].map((i) => Math.hypot(A[i] - B[i], A[i + 1] - B[i + 1])));
  const n = Math.ceil(gap / 1.2);
  const scale = x.getTransform().a;
  // The whole sheet once, with the shadow it throws on the one behind.
  x.save();
  x.shadowColor = night ? "rgba(0,4,16,.62)" : "rgba(22,66,140,.3)";
  x.shadowBlur = 34 * scale;
  x.shadowOffsetY = -3 * scale;
  trace(A);
  x.lineTo(B[6], B[7]);
  x.bezierCurveTo(B[4], B[5], B[2], B[3], B[0], B[1]);
  x.closePath();
  x.fillStyle = css(cols[1]);
  x.fill();
  x.restore();
  // Then the folds: fine lines swept from one curve to the other, lighter where they face the light.
  x.lineWidth = (gap / n) * 2.1;
  const shine = night ? (first ? 0.04 : 0.12) : 0.4;
  const dark = night ? [2, 10, 34] : [18, 70, 170];
  const far = night ? [2, 10, 34] : [24, 84, 190];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = at(t);
    const k = Math.cos((t * 0.8 + 0.04) * 6.2832);
    const l = k > 0 ? mix(ramp(cols, t), WHITE, k * shine) : mix(ramp(cols, t), dark, -k * (night ? 0.3 : 0.2));
    const g = x.createLinearGradient(p[0], p[1], p[6], p[7]);
    g.addColorStop(0, css(mix(l, WHITE, shine * 0.3)));
    g.addColorStop(0.55, css(l));
    g.addColorStop(1, css(mix(l, far, night ? 0.16 : 0.1)));
    x.strokeStyle = g;
    trace(p);
    x.stroke();
  }
  // The lit edge.
  x.lineWidth = 1.3;
  x.strokeStyle = `rgba(255,255,255,${night ? (first ? 0.1 : 0.42) : 0.8})`;
  trace(A);
  x.stroke();
}

/** Silk for a screen `w` by `h`, as a canvas `scale` times that size. */
export function silk(w: number, h: number, scale: number, night: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const x = c.getContext("2d");
  if (!x) return c;
  x.scale(scale, scale);
  const g = x.createLinearGradient(0, 0, 0, h);
  (night ? GROUND.night : GROUND.day).forEach((k, i) => g.addColorStop(i, k));
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  SHEETS.forEach((s, i) => sheet(x, w, h, s, night, i === 0));
  return c;
}
