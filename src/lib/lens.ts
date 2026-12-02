// Lens edges for the QS Team Glass look, from the design system's own bundle: on Chromium (Chrome, Edge,
// Android) an SVG filter bends the colours behind glass near its edges, like light through a thick lens.
// Safari and Firefox don't run SVG filters in backdrop-filter, so they keep plain glass. liquid.css uses
// the filter only when <html> has the qg-lens class added here.
const LENS_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true" focusable="false">' +
  '<filter id="qg-lens" x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB">' +
  '<feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="1" seed="7" result="n"/>' +
  '<feDisplacementMap in="SourceGraphic" in2="n" scale="0.09" xChannelSelector="R" yChannelSelector="G" result="bent"/>' +
  '<feFlood flood-color="#000" flood-opacity="1" x="0.06" y="0.14" width="0.88" height="0.72" result="core0"/>' +
  '<feGaussianBlur in="core0" stdDeviation="0.03" result="core"/>' +
  '<feComposite in="SourceGraphic" in2="core" operator="in" result="calm"/>' +
  "<feMerge><feMergeNode in=\"bent\"/><feMergeNode in=\"calm\"/></feMerge>" +
  "</filter></svg>";

function isChromium(): boolean {
  const d = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData;
  return !!d?.brands?.some((b) => /Chromium/.test(b.brand));
}

export function ensureLens() {
  if (typeof document === "undefined" || !document.body || document.getElementById("qg-lens")) return;
  if (!isChromium()) return;
  const wrap = document.createElement("div");
  wrap.innerHTML = LENS_SVG;
  const svg = wrap.firstChild;
  if (svg) document.body.appendChild(svg);
  document.documentElement.classList.add("qg-lens");
}
