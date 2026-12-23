// Glass that floats over live words (the bottom bar and the sheets) bends them with the browser's own
// displacement filter: each pixel gets the shift a rounded glass edge would give it, by Snell's law.
// Only Chrome, Edge and Android can run that behind an element. An iPhone gets blurred glass with the same
// rim (WebKit bug 245510). See .nx-glass and .nx-sheet in next.css.
const brands = (navigator as unknown as { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
export const canBend = !!brands?.some((b) => /Chromium/.test(b.brand));

const made = new Set<string>();
let defs: SVGDefsElement | null = null;

/** The shift for every pixel of a w by h piece with corners r, as a picture, and how far white moves. */
function shifts(w: number, h: number, r: number): [string, number] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (!x) return ["", 0];
  const im = x.createImageData(w, h);
  const edge = Math.min(h * 0.36, 26);
  const deep = Math.min(h * 0.55, 46);
  const V = new Float32Array(w * h * 2);
  let max = 1;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const px = i + 0.5 - w / 2;
      const py = j + 0.5 - h / 2;
      const ax = Math.abs(px) - (w / 2 - r);
      const ay = Math.abs(py) - (h / 2 - r);
      const corner = ax > 0 && ay > 0;
      const qx = corner ? ax : ax > ay ? 1 : 0;
      const qy = corner ? ay : ax > ay ? 0 : 1;
      const l = corner ? Math.hypot(ax, ay) : 1;
      const t = (r - (corner ? l : Math.max(ax, ay))) / edge;
      if (t <= 0 || t >= 1) continue;
      const u = 1 - t;
      const slope = Math.min(u ** 3 / Math.max(1 - u ** 4, 1e-4) ** 0.75, 5);
      const a = Math.atan(slope);
      const m = Math.tan(a - Math.asin(Math.sin(a) / 1.5)) * ((1 - u ** 4) ** 0.25 * edge + deep);
      const k = (j * w + i) * 2;
      V[k] = ((-Math.sign(px) * qx) / l) * m;
      V[k + 1] = ((-Math.sign(py) * qy) / l) * m;
      max = Math.max(max, m);
    }
  for (let k = 0; k < w * h; k++) {
    im.data[k * 4] = 127.5 + (V[k * 2] / max) * 127.5;
    im.data[k * 4 + 1] = 127.5 + (V[k * 2 + 1] / max) * 127.5;
    im.data[k * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return [c.toDataURL(), max * 2];
}

/** Gives a floating piece of glass the bend for its size. Safe to call again whenever it changes size. */
export function bend(e: HTMLElement, corner: number) {
  if (!canBend) return;
  const w = e.offsetWidth;
  const h = e.offsetHeight;
  if (!w || !h) return;
  const r = Math.min(h / 2, w / 2, corner);
  const id = `nx-lens-${w}-${h}-${Math.round(r)}`;
  if (!made.has(id)) {
    made.add(id);
    if (!defs) {
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("aria-hidden", "true");
      svg.style.cssText = "position:absolute;width:0;height:0";
      defs = document.createElementNS(NS, "defs");
      svg.append(defs);
      document.body.append(svg);
    }
    const [url, scale] = shifts(w, h, r);
    // Red, green and blue bend by slightly different amounts, then are added back together.
    const channels: [string, number][] = [
      ["1 0 0 0 0 0 0 0 0 0 0 0 0 0 0", 0.93],
      ["0 0 0 0 0 0 1 0 0 0 0 0 0 0 0", 1],
      ["0 0 0 0 0 0 0 0 0 0 0 0 1 0 0", 1.07],
    ];
    defs.insertAdjacentHTML(
      "beforeend",
      `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feImage href="${url}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>${channels
        .map(([keep, k], i) => `<feDisplacementMap in="SourceGraphic" in2="m" scale="${(scale * k).toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/><feColorMatrix values="${keep} 0 0 0 1 0" result="c${i}"/>`)
        .join("")}<feBlend in="c0" in2="c1" mode="screen" result="d"/><feBlend in="d" in2="c2" mode="screen"/></filter>`,
    );
  }
  e.style.setProperty("--nx-bend", `url(#${id})`);
}
