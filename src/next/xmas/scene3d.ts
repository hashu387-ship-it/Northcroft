// The Christmas scene in 3D: a fir tree with snow on its branches, baubles and warm lights, "Happy
// Christmas" in gold beside it, and snow falling at every depth. Built from code, so there is no model
// or picture to download; three.js itself loads only when the card is on screen in the Christmas days.
import {
  AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, DirectionalLight, ExtrudeGeometry,
  Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PMREMGenerator, PointLight, Points,
  Scene, ShaderMaterial, Shape, ShapePath, SphereGeometry, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { LINES } from "./letters";

/** The same tree every time: a small fixed random. */
function dice(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const left = (s: Shape) => Math.min(...s.getPoints(2).map((v) => v.x));
/** The outlines of a line as solid shapes with their holes, left to right. */
function shapesOf(d: string): Shape[] {
  const p = new ShapePath();
  const t = d.trim().split(/\s+/);
  for (let i = 0; i < t.length; ) {
    const c = t[i++];
    const n = () => Number(t[i++]) / 1000;
    if (c === "M") p.moveTo(n(), n());
    else if (c === "L") p.lineTo(n(), n());
    else if (c === "Q") p.quadraticCurveTo(n(), n(), n(), n());
  }
  // These outlines run anticlockwise, their holes clockwise.
  return p.toShapes(true).sort((a, b) => left(a) - left(b));
}

function glow(inner: string, outer: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, inner);
  f.addColorStop(0.25, outer);
  f.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

function makeTree() {
  const rnd = dice(20261225);
  const tree = new Group();
  const tiers = 19;
  const spots: { at: Vector3; out: Vector3; snow: number; tone: number; len: number }[] = [];
  const tips: Vector3[] = [];
  for (let k = 0; k < tiers; k++) {
    const u = k / (tiers - 1); // 0 at the bottom
    const y = 0.62 + u * 2.62;
    const reach = (1 - u) ** 0.92 * 1.28 + 0.1;
    const arms = Math.round(19 - u * 11);
    for (let a = 0; a < arms; a++) {
      const turn = ((a + (k % 2) * 0.5 + rnd() * 0.35) / arms) * Math.PI * 2;
      const far = reach * (0.86 + rnd() * 0.22);
      const steps = Math.max(5, Math.round(far * 14));
      for (let s = 1; s <= steps; s++) {
        const v = s / steps;
        const r = far * v;
        // A branch leaves the trunk level, hangs, and lifts a little at its tip.
        const drop = 0.46 * far * v ** 1.35 - 0.12 * v ** 5;
        const mid = new Vector3(Math.cos(turn) * r, y - drop, Math.sin(turn) * r);
        for (let n = 0; n < 6; n++) {
          const side = (n - 2.5) * 0.44 + (rnd() - 0.5) * 0.4;
          const out = new Vector3(Math.cos(turn + side), 0.12 + rnd() * 0.5 - (n % 2) * 0.28, Math.sin(turn + side)).normalize();
          spots.push({ at: mid, out, snow: v * 0.75 + out.y * 0.6 + rnd() * 0.5, tone: v * 0.7 + rnd() * 0.3, len: (0.15 + rnd() * 0.075) * (1.08 - v * 0.35) });
        }
        if (s === steps) tips.push(mid);
      }
    }
  }
  const needle = new ConeGeometry(0.0125, 1, 3, 1, true);
  needle.translate(0, 0.5, 0);
  const green = new InstancedMesh(needle, new MeshStandardMaterial({ roughness: 0.75, metalness: 0 }), spots.length);
  const o = new Object3D();
  const up = new Vector3(0, 1, 0);
  const dark = new Color("#0b3a26");
  const light = new Color("#2f8552");
  const white = new Color("#f3f9ff");
  const c = new Color();
  spots.forEach((s, i) => {
    o.position.copy(s.at);
    o.quaternion.setFromUnitVectors(up, s.out);
    const snowy = s.snow > 1.16;
    o.scale.set(snowy ? 1.65 : 1, s.len, snowy ? 1.65 : 1);
    o.updateMatrix();
    green.setMatrixAt(i, o.matrix);
    green.setColorAt(i, snowy ? c.copy(white) : c.copy(dark).lerp(light, s.tone));
  });
  tree.add(green);

  const trunk = new Mesh(new ConeGeometry(0.1, 2.9, 9), new MeshStandardMaterial({ color: "#2c1d14", roughness: 0.9 }));
  trunk.position.y = 1.4;
  tree.add(trunk);

  // Baubles hang from the tips: gold, red and silver.
  const hung = tips.filter((v, i) => i % 6 === 1 && v.y > 0.24);
  const ball = new InstancedMesh(new SphereGeometry(0.083, 20, 14), new MeshStandardMaterial({ roughness: 0.16, metalness: 0.9, envMapIntensity: 1.5 }), hung.length);
  const paint = ["#e2b13c", "#c8102e", "#c8102e", "#e8eef5", "#e2b13c"];
  hung.forEach((t, i) => {
    o.position.set(t.x * 0.98, t.y - 0.085, t.z * 0.98);
    o.quaternion.identity();
    o.scale.setScalar(0.82 + rnd() * 0.4);
    o.updateMatrix();
    ball.setMatrixAt(i, o.matrix);
    ball.setColorAt(i, c.set(paint[i % paint.length]));
  });
  tree.add(ball);

  // Warm lights wound round the tree, each twinkling in its own time.
  const turns = 120;
  const at = new Float32Array(turns * 3);
  const beat = new Float32Array(turns);
  for (let i = 0; i < turns; i++) {
    const u = i / turns;
    const a = u * Math.PI * 2 * 7.3;
    const r = (1 - u) ** 0.92 * 1.3 + 0.13;
    at.set([Math.cos(a) * r, 0.2 + u * 2.9, Math.sin(a) * r], i * 3);
    beat[i] = rnd() * 6.3;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(at, 3));
  g.setAttribute("beat", new BufferAttribute(beat, 1));
  const lights = new ShaderMaterial({
    uniforms: { t: { value: 0 }, k: { value: 1 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: "attribute float beat;uniform float t,k;varying float b;void main(){vec4 p=modelViewMatrix*vec4(position,1.);b=.55+.45*sin(t*1.7+beat);gl_PointSize=k*(50.+34.*b)/-p.z;gl_Position=projectionMatrix*p;}",
    fragmentShader: "varying float b;void main(){float d=length(gl_PointCoord-.5)*2.;float core=smoothstep(.34,.0,d);float halo=pow(max(0.,1.-d),2.4);gl_FragColor=vec4(mix(vec3(1.,.66,.25),vec3(1.,.95,.8),core),(core*1.2+halo*.9)*b);}",
  });
  tree.add(new Points(g, lights));

  // The star.
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.092 : 0.225;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  const star = new Mesh(
    new ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.02, bevelSegments: 2 }),
    new MeshStandardMaterial({ color: "#ffd774", metalness: 0.9, roughness: 0.22, emissive: "#ff9d1c", emissiveIntensity: 0.55 }),
  );
  star.position.y = 3.42;
  tree.add(star);
  const shine = new Sprite(new SpriteMaterial({ map: glow("rgba(255,226,150,.85)", "rgba(255,180,70,.34)"), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  shine.position.y = 3.42;
  shine.scale.setScalar(1.5);
  tree.add(shine);
  return { tree, lights, star, shine };
}

function makeWords() {
  const gold = new MeshStandardMaterial({ color: "#ffd062", metalness: 0.72, roughness: 0.26, envMapIntensity: 1.9, emissive: "#8a5400", emissiveIntensity: 0.62 });
  const words = new Group();
  const letters: Mesh[] = [];
  LINES.forEach((line, row) => {
    const g = new Group();
    for (const shape of shapesOf(line.d.join(" "))) {
      const m = new Mesh(new ExtrudeGeometry(shape, { depth: 0.13, curveSegments: 5, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.014, bevelSegments: 2 }), gold);
      letters.push(m);
      g.add(m);
    }
    g.position.set(-line.w / 2000, row ? -0.98 : 0.1, 0);
    words.add(g);
  });
  return { words, letters };
}

function makeSnow(n: number) {
  const rnd = dice(77);
  const p = new Float32Array(n * 3);
  const s = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    p.set([(rnd() - 0.5) * 15, rnd() * 11, (rnd() - 0.55) * 10], i * 3);
    s.set([0.5 + rnd(), rnd() * 6.3], i * 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("own", new BufferAttribute(s, 2));
  const m = new ShaderMaterial({
    uniforms: { t: { value: 0 }, k: { value: 1 } },
    transparent: true, depthWrite: false,
    vertexShader: "attribute vec2 own;uniform float t,k;varying float a;void main(){vec3 q=position;q.y=mod(q.y-t*(.34+.3*own.x),11.)-2.6;q.x+=sin(t*.6*own.x+own.y)*.35;vec4 p=modelViewMatrix*vec4(q,1.);float d=-p.z;gl_PointSize=k*(15.+20.*own.x)/d;a=smoothstep(.6,2.,d)*smoothstep(26.,9.,d);gl_Position=projectionMatrix*p;}",
    fragmentShader: "varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.95,.98,1.,smoothstep(1.,.25,d)*a*.92);}",
  });
  const pts = new Points(g, m);
  pts.frustumCulled = false;
  return { pts, m };
}

export interface Show {
  destroy: () => void;
}

/** Draws in `canvas` until destroyed. With `move` off it draws one still picture. Throws without WebGL. */
export function startShow(canvas: HTMLCanvasElement, { move, onReady }: { move: boolean; onReady: () => void }): Show {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  gl.toneMappingExposure = 1.1;
  const scene = new Scene();
  const env = new PMREMGenerator(gl);
  const room = env.fromScene(new RoomEnvironment(), 0.03);
  scene.environment = room.texture;
  scene.environmentIntensity = 0.5;
  const cam = new PerspectiveCamera(30, 1, 0.1, 60);

  scene.add(new AmbientLight("#8fb4e8", 0.7));
  const moon = new DirectionalLight("#dcebff", 2.3);
  moon.position.set(-4, 7, 6);
  scene.add(moon);
  const warm = new PointLight("#ffb24d", 14, 9, 1.8);
  scene.add(warm);

  const { tree, lights, star, shine } = makeTree();
  const { words, letters } = makeWords();
  const snow = makeSnow(520);
  const hill = new Mesh(new SphereGeometry(16, 64, 32, 0, Math.PI * 2, 0, 0.6), new MeshStandardMaterial({ color: "#b4cdec", roughness: 1 }));
  hill.position.y = -15.98;
  scene.add(hill, tree, words, snow.pts);

  let h = 1;
  const fit = () => {
    const w = canvas.clientWidth || 1;
    h = canvas.clientHeight || 1;
    gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    gl.setSize(w, h, false);
    const ratio = w / h;
    cam.aspect = ratio;
    if (ratio > 1.15) {
      // Side by side: the words on the left, the tree on the right.
      const half = Math.min(3.6, 2.02 * ratio);
      tree.position.set(half - 1.42, 0, 0);
      tree.scale.setScalar(1);
      const wide = Math.min(1, (half * 2 - 2.95) / 4.75);
      words.scale.setScalar(wide);
      words.position.set(-half + 0.28 + 2.33 * wide, 2.06, 0.5);
      cam.position.set(0, 1.92, 7.9);
      cam.lookAt(0, 1.72, 0);
    } else {
      // Tall: the words above the tree.
      const back = Math.max(8.6, 10.4 / Math.max(0.42, ratio) / 1.75);
      tree.position.set(0, -0.35, 0);
      tree.scale.setScalar(1.12);
      words.scale.setScalar(0.63);
      words.position.set(0, 4.78, 0);
      cam.position.set(0, 2.6, back + 1.2);
      cam.lookAt(0, 2.45, 0);
    }
    // The hill and the snowfall reach both edges of a wide card.
    hill.scale.x = Math.max(1, ratio * 0.62);
    snow.pts.scale.x = Math.max(1, ratio * 0.36);
    warm.position.set(tree.position.x, 1.5, 1.9);
    cam.updateProjectionMatrix();
    const k = (gl.getPixelRatio() * h) / 420;
    lights.uniforms.k.value = k * 1.9;
    snow.m.uniforms.k.value = k * 1.9;
  };
  fit();

  /** A spring that ends at 1. */
  const spring = (t: number) => (t <= 0 ? 0 : 1 - Math.exp(-5.2 * t) * Math.cos(7.5 * t));
  const draw = (t: number) => {
    lights.uniforms.t.value = t;
    snow.m.uniforms.t.value = t + 20;
    tree.rotation.y = 0.5 + t * 0.22;
    const full = (canvas.clientWidth / h > 1.15 ? 1 : 1.12) * (0.55 + 0.45 * spring(t * 1.1));
    tree.scale.setScalar(full);
    star.rotation.y = -tree.rotation.y + Math.sin(t * 0.8) * 0.5;
    shine.scale.setScalar(1.35 + Math.sin(t * 2.1) * 0.16);
    words.rotation.y = 0.14 + Math.sin(t * 0.55) * 0.2;
    words.rotation.x = Math.sin(t * 0.43) * 0.05;
    letters.forEach((l, i) => {
      const s = spring((t - 0.25 - i * 0.055) * 1.15);
      l.position.y = (s - 1) * 0.7 + Math.sin(t * 1.1 + i * 0.5) * 0.012;
      l.scale.setScalar(Math.max(0.001, s));
    });
    gl.render(scene, cam);
  };

  let frame = 0;
  let begun = 0;
  let spent = 0;
  let drawn = 0;
  let visible = true;
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (!begun) begun = now;
    const t = spent + (now - begun) / 1000;
    // Thirty a second once everything has landed: enough for a slow turn, and easier on the battery.
    if (t > 3 && t - drawn < 0.03) return;
    drawn = t;
    draw(t);
  };
  const play = () => {
    cancelAnimationFrame(frame);
    if (begun) spent += (performance.now() - begun) / 1000;
    begun = 0;
    if (!move) draw(6);
    else if (visible && !document.hidden) frame = requestAnimationFrame(loop);
  };
  play();
  onReady();
  const size = new ResizeObserver(() => {
    fit();
    if (!move) draw(6);
  });
  size.observe(canvas);
  const view = new IntersectionObserver(([e]) => {
    if (e.isIntersecting === visible) return;
    visible = e.isIntersecting;
    play();
  });
  view.observe(canvas);
  document.addEventListener("visibilitychange", play);
  return {
    destroy() {
      cancelAnimationFrame(frame);
      size.disconnect();
      view.disconnect();
      document.removeEventListener("visibilitychange", play);
      scene.traverse((x) => {
        const m = x as Mesh;
        m.geometry?.dispose();
        const mat = m.material as MeshBasicMaterial | MeshBasicMaterial[] | undefined;
        for (const one of Array.isArray(mat) ? mat : mat ? [mat] : []) {
          one.map?.dispose();
          one.dispose();
        }
      });
      room.dispose();
      env.dispose();
      gl.dispose();
    },
  };
}
