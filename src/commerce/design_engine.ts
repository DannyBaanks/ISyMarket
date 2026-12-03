import { invalid } from "../core/util";

/*
 ISyMarket Design Engine — Safe creative design layer for DocumentIR.
 Supports 3D CSS/GPU backdrops, entrance animations, and strictly sanitized custom CSS.
 Zero external URLs, zero scripts, 100% compatible with SITE_CSP and prefers-reduced-motion.
*/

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

/** Fail-closed CSS sanitizer: allows full creative CSS (3D transforms, keyframes, glassmorphism, gradients) while blocking XSS/SSRF vectors. */
export function sanitizeDesignCss(raw: unknown): string {
  if (raw === undefined || raw === null || raw === "") return "";
  if (typeof raw !== "string") throw invalid("custom_css must be a string");
  if (raw.length > MAX_CUSTOM_CSS) throw invalid(`custom_css exceeds ${MAX_CUSTOM_CSS} chars`);
  const cleaned = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  if (/<\/?style|<script|@import|@charset|url\s*\(|expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.test(cleaned)) {
    throw invalid("custom_css contains forbidden construct (no <style>, @import, url(), expression(), or javascript:)");
  }
  return cleaned.trim();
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
