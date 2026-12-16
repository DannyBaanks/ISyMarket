// "Vitrina": the merchant's real catalog on a turntable, rendered with three.js.
// Built into src/web/showcase.js (scripts/build_web.ts) and loaded lazily by the panel only when the
// canvas is on screen and WebGL works. Product texts are drawn as pixels on a canvas: never HTML.
// Budget: DPR <= 1.75, <= 30 fps, renders nothing while hidden/off-screen, one static frame with
// prefers-reduced-motion. dispose() frees every GPU resource and the context.
import {
  ACESFilmicToneMapping, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Group,
  HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Scene, SRGBColorSpace, TorusGeometry, WebGLRenderer, type Material, type BufferGeometry, type Texture,
} from "three";
import { isCafeDemo, loadModels, productCaption, releaseModels } from "./cafe-canela";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export interface ShowcaseProduct { name: string; price_cents: number; category?: string }
export interface ShowcaseOptions { products: ShowcaseProduct[]; accent: string; dark: boolean; reducedMotion: boolean }
export interface Showcase { update(products: ShowcaseProduct[], accent?: string): void; focus(i: number): void; dispose(): void }

const MAX_ITEMS = 8;
const RING = 1.5;
const mxn = (c: number) => (c / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " MXN";

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width <= width || !line) line = t;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1]!;
    while (ctx.measureText(last + "…").width > width && last.length > 1) last = last.slice(0, -1);
    lines[maxLines - 1] = last + "…";
  }
  return lines;
}

/** The label is the product card: category, name (serif), price (accent). */
function labelTexture(p: ShowcaseProduct | null, accent: string, dark: boolean): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 640;
  const g = c.getContext("2d")!;
  const paper = dark ? "#23272a" : "#fbf9f4", ink = dark ? "#ecebe6" : "#17201d", mute = dark ? "#9aa09c" : "#6d716b";
  g.fillStyle = paper; g.fillRect(0, 0, 512, 640);
  g.fillStyle = accent; g.fillRect(0, 0, 512, 14);
  if (!p) {
    g.strokeStyle = mute; g.setLineDash([14, 12]); g.lineWidth = 4; g.strokeRect(40, 60, 432, 520);
    g.fillStyle = mute; g.font = "500 40px 'Inter Variable', system-ui, sans-serif"; g.textAlign = "center";
    g.fillText("Tu primer", 256, 300); g.fillText("producto", 256, 350);
  } else {
    g.textAlign = "left";
    g.fillStyle = mute; g.font = "600 26px 'Inter Variable', system-ui, sans-serif";
    g.fillText((p.category || "Producto").toUpperCase().slice(0, 24), 44, 92);
    g.fillStyle = ink; g.font = "600 62px 'Fraunces Variable', Georgia, serif";
    wrap(g, p.name, 424, 4).forEach((l, i) => g.fillText(l, 44, 190 + i * 70));
    g.fillStyle = accent; g.font = "700 70px 'Inter Variable', system-ui, sans-serif";
    g.fillText(mxn(p.price_cents), 44, 580);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function shadowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, "rgba(0,0,0,0.38)"); grd.addColorStop(0.55, "rgba(0,0,0,0.14)"); grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

export function mountShowcase(canvas: HTMLCanvasElement, opts: ShowcaseOptions): Showcase {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  const key = new DirectionalLight(0xfff1dc, 1.7); key.position.set(3, 5, 4);
  const rim = new DirectionalLight(0xdfeee9, 0.8); rim.position.set(-4, 3, -3);
  scene.add(key, rim, new HemisphereLight(0xffffff, 0x8a7f70, 0.45));

  const disposables: Array<BufferGeometry | Material | Texture> = [env];
  const own = <T extends BufferGeometry | Material | Texture>(x: T) => (disposables.push(x), x);

  const floor = new Mesh(own(new PlaneGeometry(7.5, 7.5)), own(new MeshBasicMaterial({ map: own(shadowTexture()), transparent: true, depthWrite: false })));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.18;
  const plinthMat = own(new MeshStandardMaterial({ color: opts.dark ? 0x2b2f31 : 0xefe9dc, roughness: 0.82, metalness: 0 }));
  const plinth = new Mesh(own(new CylinderGeometry(2.3, 2.42, 0.34, 96)), plinthMat);
  const ringMat = own(new MeshStandardMaterial({ color: new Color(opts.accent), roughness: 0.35, metalness: 0.2 }));
  const ring = new Mesh(own(new TorusGeometry(2.31, 0.018, 12, 160)), ringMat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.17;
  scene.add(floor, plinth, ring);

  const turntable = new Group();
  turntable.position.y = 0.17;
  scene.add(turntable);
  const boxGeo = own(new RoundedBoxGeometry(0.96, 1.22, 0.5, 4, 0.08));
  const labelGeo = own(new PlaneGeometry(0.8, 1.0));
  const blobGeo = own(new CircleGeometry(0.62, 32));
  const blobTex = own(shadowTexture());
  const boxMat = own(new MeshStandardMaterial({ color: opts.dark ? 0x30363a : 0xf6f1e6, roughness: 0.7 }));
  const blobMat = own(new MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  let items: Array<{ group: Group; label?: MeshBasicMaterial }> = [];
  function clearItems() {
    for (const { group, label } of items) {
      turntable.remove(group);
      label?.map?.dispose();
      label?.dispose();
    }
  }
  let accent = opts.accent;
  let products = opts.products;

  let models: Group[] | null = null;
  let caption: ((i: number) => void) | undefined;
  const build = () => {
    clearItems();
    const list: Array<ShowcaseProduct | null> = products.length ? products.slice(0, MAX_ITEMS) : [null];
    const n = list.length;
    items = list.map((p, i) => {
      const group = new Group();
      const a = (i / n) * Math.PI * 2;
      group.position.set(Math.sin(a) * (n === 1 ? 0 : RING), 0, Math.cos(a) * (n === 1 ? 0 : RING));
      const blob = new Mesh(blobGeo, blobMat);
      blob.rotation.x = -Math.PI / 2; blob.position.y = 0.002;
      group.add(blob);
      turntable.add(group);
      const model = models?.[i];
      if (model) {
        blob.scale.setScalar(1.65);
        group.add(model);
        return { group };
      }
      const body = new Mesh(boxGeo, boxMat); body.position.y = 0.63;
      const tex = labelTexture(p, accent, opts.dark);
      const label = new MeshBasicMaterial({ map: tex, toneMapped: false, transparent: !p, opacity: p ? 1 : 0.85 });
      const face = new Mesh(labelGeo, label); face.position.set(0, 0.63, 0.252);
      group.add(body, face);
      return { group, label };
    });
  };
  build();

  // ---- motion
  let target = 0, angle = 0, vel = 0, dragging = false, lastX = 0, focused = -1, idle = true;
  let px = 0, py = 0;
  const step = () => (items.length ? (Math.PI * 2) / items.length : 0);
  const focus = (i: number) => {
    if (i < 0 || i >= items.length) return;
    focused = i; idle = false;
    const t = -i * step();
    target = angle + (((t - angle) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI; // shortest way
    kick();
  };
  if (isCafeDemo(canvas, products)) {
    void loadModels().then(loaded => {
      if (!loaded) return; // retain the labeled boxes when offline or missing a file
      if (disposed) { releaseModels(loaded); return; }
      models = loaded;
      idle = false; vel = 0;
      camera.position.y = 3.85;
      target = Math.round(angle / step()) * step();
      caption = productCaption(canvas, products.map(p => p.name + " · " + mxn(p.price_cents)), focus);
      build();
      kick();
    });
  }
  const onDown = (e: PointerEvent) => { dragging = true; idle = false; lastX = e.clientX; vel = 0; canvas.setPointerCapture(e.pointerId); kick(); };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    px = ((e.clientX - r.left) / r.width - 0.5) * 2; py = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (dragging) { const d = (e.clientX - lastX) / r.width * 4; angle += d; target = angle; vel = d; lastX = e.clientX; }
    kick();
  };
  const onUp = () => {
    dragging = false;
    if (models) {
      vel = 0;
      target = Math.round(angle / step()) * step();
      kick();
    }
  };
  const onLeave = () => { px = py = 0; kick(); };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1.1 ? 38 : 30;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(() => { resize(); kick(); });
  ro.observe(canvas);

  let visible = true, raf = 0, last = 0, disposed = false;
  const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible) kick(); });
  io.observe(canvas);
  const onVis = () => { if (!document.hidden) kick(); };
  document.addEventListener("visibilitychange", onVis);

  function frame(now: number) {
    raf = 0;
    if (disposed || !visible || document.hidden) return;
    if (now - last < 1000 / 30) { raf = requestAnimationFrame(frame); return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    let moving = false;
    const elevation = models ? 3.85 : 2.35;
    if (!opts.reducedMotion) {
      if (!dragging) {
        if (Math.abs(vel) > 0.0005) { angle += vel; target = angle; vel *= 0.92; moving = true; }
        else if (idle) { angle += dt * 0.12; target = angle; moving = true; }
        else if (Math.abs(target - angle) > 0.0005) { angle += (target - angle) * Math.min(1, dt * 6); moving = true; }
      } else moving = true;
      camera.position.x += (px * 0.5 - camera.position.x) * Math.min(1, dt * 4);
      camera.position.y += (elevation - py * 0.25 - camera.position.y) * Math.min(1, dt * 4);
      if (Math.abs(px * 0.5 - camera.position.x) > 0.002 || Math.abs(elevation - py * .25 - camera.position.y) > .002) moving = true;
    } else {
      angle = target;
      camera.position.x = 0; camera.position.y = elevation;
    }
    camera.position.z = models ? 7.4 : 6.9;
    camera.lookAt(0, models ? .23 : .72, 0);
    if (caption) {
      const n = items.length;
      caption(((Math.round(-angle / step()) % n) + n) % n);
    }
    turntable.rotation.y = angle;
    items.forEach((it, i) => {
      // Give solid pieces a three-quarter view at the sides. Keep flat labels front-facing.
      it.group.rotation.y = -angle - (models ? .32 * Math.sin(angle + i * step()) : 0);
      const lift = !models && i === focused ? 0.12 : 0;
      const y = it.group.position.y + (lift - it.group.position.y) * (opts.reducedMotion ? 1 : Math.min(1, dt * 8));
      if (Math.abs(y - it.group.position.y) > 0.0005) moving = true;
      it.group.position.y = y;
    });
    renderer.render(scene, camera);
    if (moving) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && !disposed) raf = requestAnimationFrame(frame); }
  resize();
  void document.fonts?.ready.then(() => { if (!disposed && !models) { build(); kick(); } });
  kick();

  return {
    update(next, nextAccent) {
      products = next;
      if (nextAccent && nextAccent !== accent) { accent = nextAccent; ringMat.color.set(accent); }
      const keep = focused;
      build();
      if (keep >= items.length) focused = -1;
      kick();
    },
    focus,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp); canvas.removeEventListener("pointercancel", onUp); canvas.removeEventListener("pointerleave", onLeave);
      clearItems();
      for (const d of disposables) d.dispose();
      if (models) releaseModels(models);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
