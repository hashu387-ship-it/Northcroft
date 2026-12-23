// The glass of the cards. One canvas sits behind the page, inside the part that scrolls, so a card and
// its glass never come apart. It draws the silk and bends it through every card: Snell's law, glass 1.5,
// a rounded edge, red and blue bent slightly less and more than green, and a frosted middle so words stay
// readable. The silk moves more slowly than the page, which is what makes the glass look alive.
// It draws only while something moves. At rest it draws nothing.
//
// The canvas is about two screens tall and moves along with the page, so a long page costs no more than a
// short one. Any element marked data-nx-glass is a piece of glass; its rounded corners are read from CSS.
import { silk } from "./backdrop";

/** The most pieces of glass on screen at once. Past that, the page gets plain cards. */
const MAX = 16;

const FRAGMENT = `#version 300 es
precision highp float;uniform sampler2D T;uniform vec2 R,X;uniform float D,Y,par,fill,frost,dark,tilt,veil;uniform int N;uniform vec4 S[${MAX}];uniform float Q[${MAX}];out vec4 o;
float bx(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
vec3 tx(vec2 p,float l){return textureLod(T,clamp((p-vec2(0.,Y-par))/X,.001,.999),l).rgb;}
void main(){vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/D;float d=1e4,sh=1e4;int k=0;
 for(int i=0;i<N;i++){vec2 q=p-S[i].xy;if(abs(q.y)>S[i].w+46.)continue;float e=bx(q,S[i].zw,Q[i]);if(e<d){d=e;k=i;}sh=min(sh,bx(q-vec2(0.,9.),S[i].zw,Q[i]));}
 vec3 b=tx(p,0.);b*=1.-(dark>.5?.42:.17)*pow(smoothstep(28.,-12.,sh),1.7)*step(0.,d);b*=1.-(dark>.5?.3:.09)*smoothstep(1.3,.3,abs(d-.5));vec3 c=b;
 if(d<1.){vec2 q=p-S[k].xy,a=abs(q)-S[k].zw+Q[k],g=(a.x>0.&&a.y>0.)?normalize(a):(a.x>a.y?vec2(1.,0.):vec2(0.,1.));g*=vec2(q.x<0.?-1.:1.,q.y<0.?-1.:1.);
  float E=min(22.,S[k].w*.7),x=clamp(-d/E,0.,1.),u=1.-x,pu=u*u*u*u,h=pow(max(1.-pu,0.),.25),sl=min(u*u*u/pow(max(1.-pu,1e-3),.75),5.);
  vec3 n=normalize(vec3(g*sl,1.)),r=refract(vec3(0.,0.,-1.),n,1./1.5);vec2 f=r.xy/-r.z*(h*E+min(64.,S[k].w*1.6));
  vec3 cl=vec3(tx(p+f*.93,0.).r,tx(p+f,0.).g,tx(p+f*1.07,0.).b),so=vec3(0.);float rd=frost*30.+3.;
  for(int i=0;i<16;i++){float t=float(i)*2.39996,m=sqrt((float(i)+.5)/16.)*rd;so+=tx(p+f+m*vec2(cos(t),sin(t)),log2(1.+rd*D*.4));}so/=16.;
  float in_=smoothstep(E*.12,E*.95,-d);c=mix(cl,so,in_);c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),mix(-.25,dark>.5?.3:.05,in_));c=mix(c,dark>.5?vec3(.085,.088,.1):vec3(1.),fill*mix(.2,1.,in_));
  vec2 L=normalize(vec2(-.55+tilt,-.83));float w=dot(g,L),rim=smoothstep(2.2,.2,-d),wd=smoothstep(E*.8,0.,-d);c+=rim*(w>0.?w*w*.9+.2:w*w*.5+.2)*(dark>.5?.5:.8);c+=wd*wd*max(w,0.)*(dark>.5?.1:.2);c*=1.-wd*max(-w,0.)*.15;
  c=mix(b,c,smoothstep(.6,-.6,d));}
 c=mix(c,dark>.5?vec3(.043,.047,.055):vec3(.955,.965,.975),veil);
 float z=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);o=vec4(c+(z-.5)/255.,1.);}`;
const VERTEX = "#version 300 es\nvoid main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}";
const UNIFORMS = ["R", "X", "D", "Y", "par", "fill", "frost", "dark", "tilt", "veil", "N", "S", "Q"] as const;

export interface SceneLook {
  night: boolean;
  glass: "clear" | "frosted" | "solid";
  /** 0 to 1: how far the silk is quietened, for an old screen whose words sit straight on the background. */
  veil: number;
  /** Movement is on (the switch, and the phone's own reduced motion). */
  move: boolean;
}

export interface Scene {
  look(l: SceneLook): void;
  /** Something on the page changed size or place. */
  refresh(): void;
  destroy(): void;
}

type Gl = { gl: WebGL2RenderingContext; at: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> };

function setUp(cv: HTMLCanvasElement): Gl | null {
  const gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;
  try {
    const make = (type: number, code: string) => {
      const h = gl.createShader(type);
      if (!h) throw new Error("no shader");
      gl.shaderSource(h, code);
      gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h) ?? "shader");
      return h;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
    gl.useProgram(p);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.enable(gl.SCISSOR_TEST);
    return { gl, at: Object.fromEntries(UNIFORMS.map((k) => [k, gl.getUniformLocation(p, k)])) as Gl["at"] };
  } catch (e) {
    console.error("glass", e);
    return null;
  }
}

/**
 * `wrap` is an empty box behind the page, inside `main` (the part that scrolls on a phone; on a computer
 * the window does). `layer` is the page. The state goes on <html> as data-nx-gl ("on" or "off"), so the
 * styles can give cards a plain background whenever there's no glass behind them.
 */
export function startScene(wrap: HTMLElement, layer: HTMLElement): Scene {
  const root = document.documentElement;
  const cv = document.createElement("canvas");
  wrap.append(cv);
  let g = setUp(cv);
  let look: SceneLook = { night: false, glass: "clear", veil: 0, move: true };
  /** x, y, half width, half height, corner; from the top of the page. */
  let pieces: number[][] = [];
  let raf = 0;
  let dead = false;
  let silkW = 0;
  let silkH = 0;
  let silkNight: boolean | null = null;
  let pageH = 0;
  let cvH = 0;
  let cvTop = 0;
  let q = 1;

  const drawing = () => !!g && look.glass !== "solid";
  const flag = () => {
    root.dataset.nxGl = drawing() ? "on" : "off";
  };

  function paintSilk() {
    if (!g) return;
    const w = wrap.clientWidth;
    const h = Math.round(window.innerHeight * 1.3);
    // Wider or taller than before, or day turned to night. A keyboard opening (shorter) changes nothing.
    if (silkNight === look.night && silkW === w && h <= silkH + 90 && !(h < silkH * 0.6)) return;
    if (!w || !h) return;
    silkW = w;
    silkH = h;
    silkNight = look.night;
    const scale = Math.min(window.devicePixelRatio || 1, 2, 2400 / w, 2800 / h);
    const { gl } = g;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, silk(w, h, scale, look.night));
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  function measure() {
    const main = wrap.parentElement;
    if (!main) return;
    const vh = window.innerHeight;
    const foot = parseFloat(getComputedStyle(main).paddingBottom) || 0;
    const at = wrap.getBoundingClientRect();
    // offsetTop, not the rectangle on screen: a page part-way through a swipe doesn't change its length.
    pageH = Math.max(Math.ceil(layer.offsetTop + layer.offsetHeight + foot), main.clientHeight, vh);
    wrap.style.height = `${pageH}px`;
    const w = wrap.clientWidth;
    cvH = Math.min(pageH, Math.ceil(vh * 2.2));
    q = Math.min(window.devicePixelRatio || 1, 2, 4096 / cvH, 4096 / Math.max(1, w));
    const W = Math.round(w * q);
    const H = Math.round(cvH * q);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
      cv.style.height = `${cvH}px`;
    }
    pieces = [];
    for (const e of layer.querySelectorAll<HTMLElement>("[data-nx-glass]")) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const corner = Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, r.height / 2, r.width / 2);
      pieces.push([r.x - at.x + r.width / 2, r.y - at.y + r.height / 2, r.width / 2, r.height / 2, corner]);
    }
  }

  function frame() {
    raf = 0;
    if (dead || !g || !drawing() || !cv.width) return;
    const { gl, at } = g;
    const vh = window.innerHeight;
    const y = -wrap.getBoundingClientRect().top;
    // Keep the canvas around what's on screen.
    const most = Math.max(0, pageH - cvH);
    if (y - cvTop < vh * 0.35 || cvTop + cvH - (y + vh) < vh * 0.35) cvTop = Math.round(Math.min(most, Math.max(0, y - (cvH - vh) / 2)));
    if (cvTop > most) cvTop = most;
    cv.style.transform = `translate3d(0,${cvTop}px,0)`;

    // Only what's on screen, and a little above and below it for a fast flick.
    const from = Math.max(cvTop, y - vh * 0.45);
    const to = Math.min(cvTop + cvH, y + vh * 1.45);
    if (to <= from) return;
    let shown = pieces.filter((r) => r[1] + r[3] + 46 > from && r[1] - r[3] - 46 < to);
    if (shown.length > MAX) shown = shown.filter((r) => r[1] + r[3] > y && r[1] - r[3] < y + vh);
    const many = shown.length > MAX;
    if (many !== (root.dataset.nxMany === "true")) {
      if (many) root.dataset.nxMany = "true";
      else delete root.dataset.nxMany;
    }
    if (many) shown = [];

    gl.viewport(0, 0, cv.width, cv.height);
    gl.scissor(0, Math.floor(cv.height - (to - cvTop) * q), cv.width, Math.ceil((to - from) * q));
    gl.uniform2f(at.R, cv.width, cv.height);
    gl.uniform2f(at.X, silkW, silkH);
    gl.uniform1f(at.D, q);
    gl.uniform1f(at.Y, y - cvTop);
    gl.uniform1f(at.par, look.move ? Math.min(Math.max(y, 0) * 0.14, silkH - vh > 0 ? silkH - vh : 0) : 0);
    const clear = look.glass === "clear";
    gl.uniform1f(at.fill, clear ? (look.night ? 0.6 : 0.7) : look.night ? 0.78 : 0.8);
    gl.uniform1f(at.frost, clear ? 0.42 : 1);
    gl.uniform1f(at.dark, look.night ? 1 : 0);
    gl.uniform1f(at.tilt, look.move ? Math.sin(y / 420) * 0.5 : 0);
    gl.uniform1f(at.veil, look.veil);
    gl.uniform1i(at.N, shown.length);
    if (shown.length) {
      gl.uniform4fv(at.S, shown.flatMap((r) => [r[0], r[1] - cvTop, r[2], r[3]]));
      gl.uniform1fv(at.Q, shown.map((r) => r[4]));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const kick = () => {
    if (!raf && !dead && drawing()) raf = requestAnimationFrame(frame);
  };
  const refresh = () => {
    if (dead) return;
    measure();
    if (!drawing()) return;
    paintSilk();
    kick();
  };

  // New pieces of glass, and any that change size, are noticed by themselves.
  const sized = new ResizeObserver(refresh);
  const watch = () => {
    sized.disconnect();
    sized.observe(layer);
    sized.observe(wrap.parentElement ?? layer);
    layer.querySelectorAll("[data-nx-glass]").forEach((e) => sized.observe(e));
  };
  const added = new MutationObserver((list) => {
    if (list.some((m) => m.type === "childList")) watch();
    // The page itself is being pulled or swiped: draw in this same frame, so the glass goes with it.
    if (list.some((m) => m.type === "attributes") && drawing()) {
      measure();
      cancelAnimationFrame(raf);
      frame();
    }
  });
  added.observe(layer, { childList: true, subtree: true });
  added.observe(layer, { attributes: true, attributeFilter: ["style"] });
  watch();

  const lost = (e: Event) => {
    e.preventDefault();
    g = null;
    flag();
  };
  const restored = () => {
    g = setUp(cv);
    silkNight = null;
    flag();
    refresh();
  };
  cv.addEventListener("webglcontextlost", lost);
  cv.addEventListener("webglcontextrestored", restored);
  document.addEventListener("scroll", kick, { capture: true, passive: true });
  window.addEventListener("resize", refresh);
  // A page kept in the background may come back with its picture gone.
  const seen = () => document.visibilityState === "visible" && refresh();
  document.addEventListener("visibilitychange", seen);
  void document.fonts?.ready.then(refresh);
  flag();

  return {
    look(l) {
      look = l;
      flag();
      refresh();
    },
    refresh,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      sized.disconnect();
      added.disconnect();
      document.removeEventListener("scroll", kick, { capture: true });
      window.removeEventListener("resize", refresh);
      document.removeEventListener("visibilitychange", seen);
      // Let the graphics memory go at once: phones allow only a few of these.
      g?.gl.getExtension("WEBGL_lose_context")?.loseContext();
      cv.remove();
      delete root.dataset.nxGl;
      delete root.dataset.nxMany;
    },
  };
}
