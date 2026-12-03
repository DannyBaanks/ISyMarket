import { invalid } from "../core/util";
import { sanitizeSafeCss } from "../core/sanitize";

/*
 ISyMarket Design Engine — Safe creative design layer & Capability Profile Registry for DocumentIR.
 Supports 3D CSS/GPU backdrops, entrance animations, and escape-proof sanitized custom CSS.
 Zero external URLs, hash-verified scripts (no unsafe-inline), 100% compatible with SITE_CSP and prefers-reduced-motion.
*/

export const BUILD_MODES = ["editorial", "storefront", "spa", "showcase_3d"] as const;
export type BuildMode = (typeof BUILD_MODES)[number];

export interface FrameworkSpec {
  id: BuildMode;
  label: string;
  badge: string;
  summary: string;
  defaultBackdrop: BackdropPreset;
  defaultIntro: IntroAnimation;
  allowed_capabilities: readonly string[];
  visual_editing_level: "full" | "props_and_layout" | "slots_only";
  security_envelope: {
    csp_script_policy: "none" | "strict-hash";
    max_custom_css_bytes: number;
    opaque_sandbox: true;
  };
  compute_cost: {
    client_js_kb_budget: number;
    gpu_recommended: boolean;
  };
  limitations: readonly string[];
  compatible_upgrade_to: readonly BuildMode[];
  compatible_downgrade_to: readonly BuildMode[];
}

export const FRAMEWORK_REGISTRY: readonly FrameworkSpec[] = [
  {
    id: "editorial",
    label: "Editorial IR",
    badge: "Clásico",
    summary: "Diseño editorial limpio, ligero, 0 KB de JS cliente y 100% determinista.",
    defaultBackdrop: "none",
    defaultIntro: "none",
    allowed_capabilities: ["ir.layout", "css.tokens", "commerce.bindings"],
    visual_editing_level: "full",
    security_envelope: { csp_script_policy: "none", max_custom_css_bytes: 12000, opaque_sandbox: true },
    compute_cost: { client_js_kb_budget: 0, gpu_recommended: false },
    limitations: ["Sin filtros cliente ni interactividad JS en página"],
    compatible_upgrade_to: ["storefront", "spa", "showcase_3d"],
    compatible_downgrade_to: [],
  },
  {
    id: "storefront",
    label: "Storefront Moderno",
    badge: "Conversión",
    summary: "Hero de alto impacto, tarjetas con zoom suave, header sticky y micro-interacciones CSS (0 KB JS).",
    defaultBackdrop: "aurora_mesh",
    defaultIntro: "hero_rise",
    allowed_capabilities: ["ir.layout", "css.tokens", "css.motion", "commerce.bindings"],
    visual_editing_level: "full",
    security_envelope: { csp_script_policy: "none", max_custom_css_bytes: 12000, opaque_sandbox: true },
    compute_cost: { client_js_kb_budget: 0, gpu_recommended: false },
    limitations: ["Interactividad limitada a CSS y navegación hacia /tienda/<slug>"],
    compatible_upgrade_to: ["spa", "showcase_3d"],
    compatible_downgrade_to: ["editorial"],
  },
  {
    id: "spa",
    label: "SPA Interactiva",
    badge: "Filtros en vivo",
    summary: "Catálogo interactivo con buscador instantáneo y filtros por categoría sin CDN externo (script verificado por hash CSP).",
    defaultBackdrop: "radial_pulse",
    defaultIntro: "curtain_reveal",
    allowed_capabilities: ["ir.layout", "css.tokens", "css.motion", "js.trusted_islands", "commerce.bindings"],
    visual_editing_level: "full",
    security_envelope: { csp_script_policy: "strict-hash", max_custom_css_bytes: 12000, opaque_sandbox: true },
    compute_cost: { client_js_kb_budget: 2, gpu_recommended: false },
    limitations: ["Estado cliente acotado a filtros/búsqueda del catálogo; el checkout corre en servidor"],
    compatible_upgrade_to: ["showcase_3d"],
    compatible_downgrade_to: ["storefront", "editorial"],
  },
  {
    id: "showcase_3d",
    label: "Showcase 3D",
    badge: "3D / Glass",
    summary: "Escena CSS 3D perspectiva, tarjetas con profundidad y glassmorphism con degradación automática prefers-reduced-motion.",
    defaultBackdrop: "grid_3d",
    defaultIntro: "zoom_3d",
    allowed_capabilities: ["ir.layout", "css.tokens", "css.motion", "css.perspective_3d", "commerce.bindings"],
    visual_editing_level: "full",
    security_envelope: { csp_script_policy: "none", max_custom_css_bytes: 12000, opaque_sandbox: true },
    compute_cost: { client_js_kb_budget: 0, gpu_recommended: true },
    limitations: ["Efectos 3D basados en perspectiva CSS (sin shaders WebGL arbitrarios en el documento)"],
    compatible_upgrade_to: [],
    compatible_downgrade_to: ["spa", "storefront", "editorial"],
  },
] as const;

export function validateBuildMode(raw: unknown): BuildMode {
  if (raw === undefined || raw === null || raw === "") return "editorial";
  const s = String(raw).trim();
  if (!(BUILD_MODES as readonly string[]).includes(s)) {
    throw invalid(`build_mode must be one of ${BUILD_MODES.join(", ")}`);
  }
  return s as BuildMode;
}

/** Trusted deterministic CSS/JS layer per framework. Never emits interactive JS inside the Editor iframe. */
export function compileFrameworkLayer(mode: BuildMode, opts: { isEditor?: boolean } = {}): { css: string; script: string } {
  if (mode === "editorial") return { css: "", script: "" };

  if (mode === "storefront") {
    return {
      css: `
.ism-page{gap:34px}
.ism-header{position:sticky;top:0;z-index:20;backdrop-filter:blur(12px);background:color-mix(in srgb,var(--color-bg,#fff) 86%,transparent);padding:14px 18px;border-radius:14px;border:1px solid var(--color-border,#e5e7eb)}
.ism-hero{padding:52px 36px;box-shadow:0 20px 50px rgba(0,0,0,.09);position:relative;overflow:hidden}
.ism-hero-media img{transition:transform .6s cubic-bezier(.22,1,.36,1)}
.ism-hero:hover .ism-hero-media img{transform:scale(1.03)}
.ism-card{transition:transform .28s cubic-bezier(.22,1,.36,1),box-shadow .28s ease,border-color .28s ease}
.ism-card:hover{transform:translateY(-5px);box-shadow:0 18px 38px rgba(0,0,0,.14);border-color:var(--color-accent,#2563eb)}
.ism-card-media{overflow:hidden}
.ism-prod-img{transition:transform .45s cubic-bezier(.22,1,.36,1)}
.ism-card:hover .ism-prod-img{transform:scale(1.06)}
.ism-btn,.ism-btn-sm{transition:transform .18s ease,filter .18s ease;box-shadow:0 6px 18px rgba(0,0,0,.14)}
.ism-btn:hover,.ism-btn-sm:hover{transform:translateY(-1px);filter:brightness(1.06)}
@media (prefers-reduced-motion:reduce){.ism-card,.ism-prod-img,.ism-hero-media img,.ism-btn{transition:none!important;transform:none!important}}
`,
      script: "",
    };
  }

  if (mode === "spa") {
    const css = `
.ism-header{position:sticky;top:0;z-index:20;backdrop-filter:blur(14px);background:color-mix(in srgb,var(--color-bg,#fff) 88%,transparent);padding:14px 18px;border-radius:14px;border:1px solid var(--color-border,#e5e7eb)}
.ism-spa-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin:14px 0 6px;padding:10px 12px;border-radius:12px;background:var(--color-surface,#f8f9fa);border:1px solid var(--color-border,#e5e7eb)}
.ism-spa-search{flex:1 1 200px;min-width:160px;padding:8px 12px;border-radius:9px;border:1px solid var(--color-border,#e5e7eb);background:var(--color-bg,#fff);color:var(--color-text,#1f2937);font:inherit;font-size:.9rem}
.ism-spa-pills{display:flex;flex-wrap:wrap;gap:6px}
.ism-spa-pill{padding:6px 12px;border-radius:999px;border:1px solid var(--color-border,#e5e7eb);background:transparent;color:var(--color-text,#1f2937);font:inherit;font-size:.82rem;font-weight:600;cursor:pointer;transition:background .15s,color .15s,border-color .15s}
.ism-spa-pill.active,.ism-spa-pill:hover{background:var(--color-accent,#2563eb);color:#fff;border-color:var(--color-accent,#2563eb)}
.ism-card{transition:transform .24s ease,box-shadow .24s ease,opacity .2s ease}
.ism-card:hover{transform:translateY(-4px);box-shadow:0 16px 34px rgba(0,0,0,.13)}
.ism-card[data-spa-hidden="1"]{display:none!important}
.ism-spa-empty{grid-column:1/-1;text-align:center;padding:24px;color:var(--color-muted,#6b7280);font-size:.92rem}
`;
    // Trusted local SPA filter/search controller: zero eval, zero external calls, hash-verified by CSP, never emitted in editor mode
    const script = opts.isEditor
      ? ""
      : `<script data-isymarket-trusted="1">(function(){var grids=document.querySelectorAll('.ism-grid');grids.forEach(function(grid){var cards=[].slice.call(grid.querySelectorAll('.ism-card'));if(cards.length<2)return;var cats=['Todos'];cards.forEach(function(c){var el=c.querySelector('.ism-card-cat');var t=el?el.textContent.trim():'';if(t&&cats.indexOf(t)<0)cats.push(t);});var bar=document.createElement('div');bar.className='ism-spa-bar';var inp=document.createElement('input');inp.type='search';inp.className='ism-spa-search';inp.placeholder='Buscar productos...';inp.setAttribute('aria-label','Buscar productos');var pills=document.createElement('div');pills.className='ism-spa-pills';var activeCat='Todos';var empty=document.createElement('div');empty.className='ism-spa-empty';empty.textContent='No hay productos que coincidan con tu filtro.';empty.style.display='none';grid.appendChild(empty);function apply(){var q=inp.value.trim().toLowerCase();var shown=0;cards.forEach(function(c){var catEl=c.querySelector('.ism-card-cat');var cat=catEl?catEl.textContent.trim():'';var txt=(c.textContent||'').toLowerCase();var ok=(activeCat==='Todos'||cat===activeCat)&&(!q||txt.indexOf(q)>=0);c.setAttribute('data-spa-hidden',ok?'0':'1');if(ok)shown++;});empty.style.display=shown?'none':'block';}cats.forEach(function(cat){var b=document.createElement('button');b.type='button';b.className='ism-spa-pill'+(cat==='Todos'?' active':'');b.textContent=cat;b.addEventListener('click',function(){activeCat=cat;pills.querySelectorAll('.ism-spa-pill').forEach(function(x){x.classList.toggle('active',x===b);});apply();});pills.appendChild(b);});inp.addEventListener('input',apply);bar.appendChild(inp);if(cats.length>1)bar.appendChild(pills);grid.parentNode.insertBefore(bar,grid);});})();</script>`;
    return { css, script };
  }

  // showcase_3d
  return {
    css: `
.ism-page{perspective:1200px}
.ism-header{position:sticky;top:0;z-index:20;backdrop-filter:blur(16px);background:color-mix(in srgb,var(--color-surface,#171a21) 72%,transparent);padding:14px 20px;border-radius:16px;border:1px solid color-mix(in srgb,var(--color-accent,#2563eb) 32%,var(--color-border,#2a2f3a))}
.ism-hero{backdrop-filter:blur(16px);background:color-mix(in srgb,var(--color-surface,#171a21) 78%,transparent);border:1px solid color-mix(in srgb,var(--color-accent,#2563eb) 36%,var(--color-border,#2a2f3a));box-shadow:0 28px 70px rgba(0,0,0,.32);transform-style:preserve-3d}
.ism-card,.ism-text-block,.ism-contact,.ism-faq,.ism-feature{backdrop-filter:blur(14px);background:color-mix(in srgb,var(--color-surface,#171a21) 76%,transparent);border:1px solid color-mix(in srgb,var(--color-border,#2a2f3a) 85%,var(--color-accent,#2563eb) 15%);transition:transform .35s cubic-bezier(.22,1,.36,1),box-shadow .35s ease,border-color .35s ease}
.ism-card:hover{transform:translateY(-8px) rotateX(3deg) rotateY(-2deg);box-shadow:0 24px 48px rgba(0,0,0,.34);border-color:var(--color-accent,#2563eb)}
.ism-btn,.ism-btn-sm{box-shadow:0 0 24px color-mix(in srgb,var(--color-accent,#2563eb) 45%,transparent)}
@media (prefers-reduced-motion:reduce){.ism-card,.ism-hero{transition:none!important;transform:none!important}}
`,
    script: "",
  };
}

export const BACKDROP_PRESETS = [
  "none",
  "grid_3d",
  "aurora_mesh",
  "floating_orbs",
  "kinetic_stripes",
  "radial_pulse",
  "particles_3d",
] as const;
export type BackdropPreset = (typeof BACKDROP_PRESETS)[number];

export const INTRO_ANIMATIONS = [
  "none",
  "curtain_reveal",
  "hero_rise",
  "zoom_3d",
  "kinetic_slide",
] as const;
export type IntroAnimation = (typeof INTRO_ANIMATIONS)[number];

export interface DesignBackdrop {
  preset: BackdropPreset;
  intensity?: "subtle" | "medium" | "bold";
  speed?: "slow" | "normal" | "fast";
  accent_color?: string;
  secondary_color?: string;
}

export interface DesignLayer {
  backdrop?: DesignBackdrop;
  intro_animation?: IntroAnimation;
  custom_css?: string;
}

const HEX_RE = /^#[0-9a-f]{3,8}$/i;
const MAX_CUSTOM_CSS = 12_000;

/** Fail-closed CSS sanitizer: blocks CSS hex escapes, comments obfuscation, <style>, @import, url(), expression(), javascript:. */
export function sanitizeDesignCss(raw: unknown): string {
  return sanitizeSafeCss(raw, "custom_css", MAX_CUSTOM_CSS);
}

export function validateDesignLayer(raw: unknown): DesignLayer | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) throw invalid("design must be an object");
  const r = raw as Record<string, unknown>;
  const out: DesignLayer = {};

  if (r.backdrop !== undefined && r.backdrop !== null) {
    if (typeof r.backdrop === "string") {
      if (!(BACKDROP_PRESETS as readonly string[]).includes(r.backdrop)) {
        throw invalid(`backdrop preset must be one of ${BACKDROP_PRESETS.join(", ")}`);
      }
      out.backdrop = { preset: r.backdrop as BackdropPreset };
    } else if (typeof r.backdrop === "object" && !Array.isArray(r.backdrop)) {
      const b = r.backdrop as Record<string, unknown>;
      const preset = typeof b.preset === "string" ? b.preset : "none";
      if (!(BACKDROP_PRESETS as readonly string[]).includes(preset)) {
        throw invalid(`backdrop.preset must be one of ${BACKDROP_PRESETS.join(", ")}`);
      }
      const bd: DesignBackdrop = { preset: preset as BackdropPreset };
      if (b.intensity !== undefined) {
        if (b.intensity !== "subtle" && b.intensity !== "medium" && b.intensity !== "bold") {
          throw invalid("backdrop.intensity must be subtle, medium, or bold");
        }
        bd.intensity = b.intensity;
      }
      if (b.speed !== undefined) {
        if (b.speed !== "slow" && b.speed !== "normal" && b.speed !== "fast") {
          throw invalid("backdrop.speed must be slow, normal, or fast");
        }
        bd.speed = b.speed;
      }
      if (typeof b.accent_color === "string" && b.accent_color.trim()) {
        if (!HEX_RE.test(b.accent_color.trim())) throw invalid("backdrop.accent_color must be a #hex color");
        bd.accent_color = b.accent_color.trim();
      }
      if (typeof b.secondary_color === "string" && b.secondary_color.trim()) {
        if (!HEX_RE.test(b.secondary_color.trim())) throw invalid("backdrop.secondary_color must be a #hex color");
        bd.secondary_color = b.secondary_color.trim();
      }
      out.backdrop = bd;
    } else {
      throw invalid("design.backdrop must be a preset name or object");
    }
  }

  if (r.intro_animation !== undefined && r.intro_animation !== null) {
    if (typeof r.intro_animation !== "string" || !(INTRO_ANIMATIONS as readonly string[]).includes(r.intro_animation)) {
      throw invalid(`intro_animation must be one of ${INTRO_ANIMATIONS.join(", ")}`);
    }
    out.intro_animation = r.intro_animation as IntroAnimation;
  }

  if (r.custom_css !== undefined) {
    const css = sanitizeDesignCss(r.custom_css);
    if (css) out.custom_css = css;
  }

  return Object.keys(out).length ? out : undefined;
}

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function compileDesignLayer(design: DesignLayer | undefined, brandName: string): { css: string; html: string } {
  if (!design) return { css: "", html: "" };
  const cssParts: string[] = [];
  const htmlParts: string[] = [];

  const bd = design.backdrop;
  if (bd && bd.preset !== "none") {
    const opacity = bd.intensity === "bold" ? "0.62" : bd.intensity === "subtle" ? "0.24" : "0.42";
    const dur = bd.speed === "fast" ? "9s" : bd.speed === "slow" ? "26s" : "16s";
    const c1 = bd.accent_color || "var(--color-accent,#2563eb)";
    const c2 = bd.secondary_color || "var(--color-primary,#111827)";

    cssParts.push(`
body{position:relative;overflow-x:hidden}
.ism-page{position:relative;z-index:2}
.ism-design-bg{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;opacity:${opacity}}
`);

    if (bd.preset === "grid_3d") {
      cssParts.push(`
.ism-bg-grid3d{position:absolute;inset:-40% -50% 0 -50%;transform-origin:50% 100%;transform:perspective(640px) rotateX(68deg);background-image:linear-gradient(to right,${c1} 1px,transparent 1px),linear-gradient(to bottom,${c1} 1px,transparent 1px);background-size:64px 64px;animation:ismGridMove ${dur} linear infinite;mask-image:linear-gradient(to top,rgba(0,0,0,1) 15%,transparent 92%)}
.ism-bg-glow{position:absolute;inset:0;background:radial-gradient(ellipse 70% 45% at 50% 18%,${c1},transparent 70%);opacity:.45;animation:ismPulse ${dur} ease-in-out infinite alternate}
@keyframes ismGridMove{0%{background-position:0 0}100%{background-position:0 64px}}
@keyframes ismPulse{0%{transform:scale(1)}100%{transform:scale(1.12)}}
`);
      htmlParts.push(`<div class="ism-design-bg" aria-hidden="true"><div class="ism-bg-glow"></div><div class="ism-bg-grid3d"></div></div>`);
    } else if (bd.preset === "aurora_mesh") {
      cssParts.push(`
.ism-orb{position:absolute;border-radius:50%;filter:blur(72px);will-change:transform}
.ism-orb-1{width:54vw;height:54vw;left:-12vw;top:-14vw;background:${c1};animation:ismFloat1 ${dur} ease-in-out infinite alternate}
.ism-orb-2{width:46vw;height:46vw;right:-10vw;top:18vh;background:${c2};opacity:.65;animation:ismFloat2 ${dur} ease-in-out infinite alternate}
.ism-orb-3{width:42vw;height:42vw;left:22vw;bottom:-16vw;background:${c1};opacity:.55;animation:ismFloat1 ${dur} ease-in-out infinite alternate-reverse}
@keyframes ismFloat1{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(6vw,5vh,0) scale(1.14)}}
@keyframes ismFloat2{0%{transform:translate3d(0,0,0) scale(1.05)}100%{transform:translate3d(-7vw,-6vh,0) scale(.92)}}
`);
      htmlParts.push(`<div class="ism-design-bg" aria-hidden="true"><div class="ism-orb ism-orb-1"></div><div class="ism-orb ism-orb-2"></div><div class="ism-orb ism-orb-3"></div></div>`);
    } else if (bd.preset === "floating_orbs") {
      cssParts.push(`
.ism-sphere{position:absolute;border-radius:50%;background:radial-gradient(circle at 30% 28%,#fff 0%,${c1} 32%,${c2} 100%);box-shadow:0 24px 60px rgba(0,0,0,.22);will-change:transform}
.ism-sphere-1{width:260px;height:260px;top:6%;right:6%;animation:ismSphereA ${dur} ease-in-out infinite alternate}
.ism-sphere-2{width:170px;height:170px;bottom:14%;left:4%;animation:ismSphereB ${dur} ease-in-out infinite alternate}
.ism-sphere-3{width:110px;height:110px;top:46%;left:74%;animation:ismSphereA ${dur} ease-in-out infinite alternate-reverse}
@keyframes ismSphereA{0%{transform:translate3d(0,0,0) rotate(0deg)}100%{transform:translate3d(-24px,32px,0) rotate(18deg)}}
@keyframes ismSphereB{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(28px,-24px,0) scale(1.08)}}
`);
      htmlParts.push(`<div class="ism-design-bg" aria-hidden="true"><div class="ism-sphere ism-sphere-1"></div><div class="ism-sphere ism-sphere-2"></div><div class="ism-sphere ism-sphere-3"></div></div>`);
    } else if (bd.preset === "kinetic_stripes") {
      cssParts.push(`
.ism-stripes{position:absolute;inset:-50%;background:repeating-linear-gradient(-32deg,transparent 0 38px,${c1} 38px 46px,transparent 46px 96px);animation:ismStripes ${dur} linear infinite}
@keyframes ismStripes{0%{transform:translate3d(0,0,0)}100%{transform:translate3d(96px,60px,0)}}
`);
      htmlParts.push(`<div class="ism-design-bg" aria-hidden="true"><div class="ism-stripes"></div></div>`);
    } else if (bd.preset === "radial_pulse") {
      cssParts.push(`
.ism-rings{position:absolute;inset:-25%;background:repeating-radial-gradient(circle at 50% 35%,transparent 0 42px,${c1} 43px 45px,transparent 46px 90px);animation:ismRingSpin ${dur} linear infinite}
@keyframes ismRingSpin{0%{transform:rotate(0deg) scale(1)}50%{transform:rotate(180deg) scale(1.06)}100%{transform:rotate(360deg) scale(1)}}
`);
      htmlParts.push(`<div class="ism-design-bg" aria-hidden="true"><div class="ism-rings"></div></div>`);
    } else if (bd.preset === "particles_3d") {
      cssParts.push(`
.ism-stars,.ism-stars-2{position:absolute;inset:-20%;background-image:radial-gradient(2px 2px at 14% 22%,${c1},transparent),radial-gradient(3px 3px at 78% 18%,${c1},transparent),radial-gradient(2px 2px at 42% 66%,${c2},transparent),radial-gradient(3px 3px at 88% 74%,${c1},transparent),radial-gradient(2px 2px at 26% 84%,${c1},transparent);background-size:240px 240px;animation:ismDrift ${dur} linear infinite}
.ism-stars-2{background-size:360px 360px;opacity:.65;animation-direction:reverse}
@keyframes ismDrift{0%{transform:translate3d(0,0,0)}100%{transform:translate3d(0,-240px,0)}}
`);
      htmlParts.push(`<div class="ism-design-bg" aria-hidden="true"><div class="ism-stars"></div><div class="ism-stars-2"></div></div>`);
    }
  }

  const intro = design.intro_animation;
  if (intro && intro !== "none") {
    if (intro === "curtain_reveal") {
      cssParts.push(`
.ism-intro-curtain{position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:var(--color-primary,#111827);color:var(--color-bg,#ffffff);font-family:var(--font-display,Georgia,serif);font-size:clamp(1.8rem,5vw,3.8rem);font-weight:700;letter-spacing:-.03em;pointer-events:none;animation:ismCurtainOut 1.15s cubic-bezier(.77,0,.18,1) .25s forwards}
@keyframes ismCurtainOut{0%{transform:translateY(0);opacity:1}80%{transform:translateY(-100%);opacity:1}100%{transform:translateY(-100%);opacity:0;visibility:hidden}}
`);
      htmlParts.push(`<div class="ism-intro-curtain" aria-hidden="true">${escHtml(brandName)}</div>`);
    } else if (intro === "hero_rise") {
      cssParts.push(`
.ism-header{animation:ismRise .55s cubic-bezier(.22,1,.36,1) both}
.ism-hero{animation:ismRise .75s cubic-bezier(.22,1,.36,1) .1s both}
.ism-catalog,.ism-feature,.ism-text-block{animation:ismRise .8s cubic-bezier(.22,1,.36,1) .22s both}
@keyframes ismRise{from{opacity:0;transform:translate3d(0,28px,0) scale(.98);filter:blur(4px)}to{opacity:1;transform:none;filter:none}}
`);
    } else if (intro === "zoom_3d") {
      cssParts.push(`
.ism-page{perspective:1200px}
.ism-hero{transform-origin:50% 0%;animation:ismZoom3d .85s cubic-bezier(.22,1,.36,1) both}
.ism-card{animation:ismZoom3d .7s cubic-bezier(.22,1,.36,1) .15s both}
@keyframes ismZoom3d{from{opacity:0;transform:rotateX(10deg) translate3d(0,30px,-40px) scale(.95)}to{opacity:1;transform:none}}
`);
    } else if (intro === "kinetic_slide") {
      cssParts.push(`
.ism-hero{animation:ismSlideL .7s cubic-bezier(.22,1,.36,1) both}
.ism-card:nth-child(odd){animation:ismSlideL .65s cubic-bezier(.22,1,.36,1) .12s both}
.ism-card:nth-child(even){animation:ismSlideR .65s cubic-bezier(.22,1,.36,1) .18s both}
@keyframes ismSlideL{from{opacity:0;transform:translate3d(-28px,0,0)}to{opacity:1;transform:none}}
@keyframes ismSlideR{from{opacity:0;transform:translate3d(28px,0,0)}to{opacity:1;transform:none}}
`);
    }
  }

  if (design.custom_css) {
    cssParts.push(`/* ISyMarket Design custom CSS */\n${design.custom_css}`);
  }

  cssParts.push(`@media (prefers-reduced-motion: reduce){.ism-design-bg *,.ism-intro-curtain,.ism-header,.ism-hero,.ism-card,.ism-catalog,.ism-feature,.ism-text-block{animation:none!important;transition:none!important}.ism-intro-curtain{display:none!important}}`);

  return { css: cssParts.join("\n"), html: htmlParts.join("\n") };
}
