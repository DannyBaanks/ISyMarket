// Hand-made v2 skins for published templates. The first three live here; the rest are in ./template-skins/.
// Trusted, versioned CSS: no merchant string is ever interpolated here.
// Fonts are inlined as data: URIs because the store CSP only allows `font-src data:`,
// so the same page works in Studio, in /s/<slug>/ and on Netlify without extra files.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { aurea } from "./template-skins/aurea";
import { azucar } from "./template-skins/azucar";
import { bruma } from "./template-skins/bruma";
import { circuito } from "./template-skins/circuito";
import { cota } from "./template-skins/cota";
import { edicion } from "./template-skins/edicion";
import { fuego } from "./template-skins/fuego";
import { habitar } from "./template-skins/habitar";
import { herbario } from "./template-skins/herbario";
import { manada } from "./template-skins/manada";
import { margen } from "./template-skins/margen";
import { materia } from "./template-skins/materia";
import { pausa } from "./template-skins/pausa";
import { punto } from "./template-skins/punto";
import { raiz } from "./template-skins/raiz";
import { taller } from "./template-skins/taller";
import { territorio } from "./template-skins/territorio";

const ROOT = join(import.meta.dir, "../..");
const fontCache = new Map<string, string>();

function fontBase64(candidates: string[]): string {
  const key = candidates.join("|");
  const hit = fontCache.get(key);
  if (hit !== undefined) return hit;
  let out = "";
  for (const rel of candidates) {
    const p = join(ROOT, rel);
    if (existsSync(p)) {
      out = readFileSync(p).toString("base64");
      break;
    }
  }
  fontCache.set(key, out);
  return out;
}

const FONTS = {
  inter: ["node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", "src/web/font-inter.woff2"],
  fraunces: ["node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2"],
  frauncesItalic: ["node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-italic.woff2"],
} as const;

function face(family: string, files: readonly string[], style: "normal" | "italic"): string {
  const b64 = fontBase64([...files]);
  if (!b64) return ""; // graceful: the token stack falls back to system fonts
  return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:100 900;font-style:${style};font-display:swap}`;
}

const interFace = () => face("ISM Inter", FONTS.inter, "normal");
const frauncesFaces = () => face("ISM Fraunces", FONTS.fraunces, "normal") + face("ISM Fraunces", FONTS.frauncesItalic, "italic");
const bothFaces = () => interFace() + frauncesFaces();

// Shared rhythm for every v2 skin: open sections instead of identical boxes,
// sticky header, accessible accordion, full-bleed helpers and reduced motion.
const baseV2 = `
html,body{overflow-x:clip}
.ism-page{overflow-wrap:anywhere;gap:clamp(40px,6vw,84px)!important}
.ism-header{position:sticky;top:0;z-index:30;min-height:68px;gap:18px}
.ism-nav{gap:20px}
.ism-btn,.ism-btn-sm,.ism-btn-ghost,.ism-nav a.ism-btn{min-height:44px;transition:transform .2s ease,background-color .2s ease,color .2s ease,box-shadow .2s ease,border-color .2s ease}
.ism-btn-sm{min-height:40px}
.ism-hero{position:relative;isolation:isolate;overflow:hidden}
.ism-hero-copy{position:relative;z-index:2;min-width:0}
.ism-hero:has(.ism-hero-media)::after,.ism-hero:has(.ism-hero-media)::before{display:none}
.ism-hero-media{position:relative;z-index:1}
.ism-card{min-width:0;transition:transform .35s cubic-bezier(.2,.8,.2,1),box-shadow .35s ease,border-color .35s ease,background-color .35s ease}
.ism-card-media{overflow:hidden}
.ism-prod-img{transition:transform .6s cubic-bezier(.2,.8,.2,1)}
.ism-card:hover .ism-prod-img{transform:scale(1.05)}
.ism-card h3{overflow-wrap:anywhere}
.ism-sec-head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:8px 24px}
.ism-sec-head p{margin:0}
.ism-faq-item summary{list-style:none;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 0}
.ism-faq-item summary::-webkit-details-marker{display:none}
.ism-faq-item summary::after{content:"+";flex:none;font-weight:400;font-size:1.5em;line-height:1;transition:transform .25s ease}
.ism-faq-item[open] summary::after{transform:rotate(45deg)}
.ism-faq-item p{padding-bottom:12px}
a:focus-visible,summary:focus-visible{outline:3px solid var(--color-accent);outline-offset:3px}
@media (max-width:720px){
 .ism-header{min-height:58px}
 .ism-nav{gap:10px}
 .ism-hero{grid-template-columns:minmax(0,1fr)!important}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

// Applied after each skin so a skin's desktop grid never leaks into phones.
const mobileStackV2 = `
@media (max-width:720px){
 [data-node-id="catalog_aside"],[data-node-id="editorial_pair"],[data-node-id="info_pair"],[data-node-id="benefits_strip"]{grid-template-columns:minmax(0,1fr)!important}
}
`;

// ── La Esquina · abarrotes ────────────────────────────────────────────────
// Tiendita de barrio: toldo a rayas, letrero amarillo, etiquetas de precio y ticket.
const esquina = `
.ism-page{padding-top:0!important;padding-bottom:0!important}
.ism-header{background:var(--color-primary);color:var(--color-bg);border:0;padding:12px 0;margin-bottom:30px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax -40px)}
.ism-header::after{content:"";position:absolute;left:calc(50% - 50vw);width:100vw;top:100%;height:26px;pointer-events:none;background:repeating-linear-gradient(90deg,var(--color-accent) 0 34px,var(--color-bg) 34px 68px);-webkit-mask:radial-gradient(17px at 50% 0,#000 98%,transparent 100%) 0 100%/34px 17px repeat-x,linear-gradient(#000 0 0) 0 0/100% 10px no-repeat;mask:radial-gradient(17px at 50% 0,#000 98%,transparent 100%) 0 100%/34px 17px repeat-x,linear-gradient(#000 0 0) 0 0/100% 10px no-repeat}
.ism-brand{color:var(--color-bg);font-weight:850;letter-spacing:-.02em;font-size:1.25rem}
.ism-logo-mark{background:var(--color-sign,#F4C430);color:var(--color-primary);border-radius:10px;transform:rotate(-6deg);font-weight:900;box-shadow:2px 2px 0 rgba(0,0,0,.25)}
.ism-nav a{color:var(--color-bg);font-weight:600}
.ism-nav a.ism-buy{color:var(--color-sign,#F4C430)}
.ism-nav a.ism-btn{background:var(--color-sign,#F4C430);color:var(--color-primary);border-radius:999px;font-weight:800;padding:10px 20px}
.ism-nav a.ism-btn:hover{transform:translateY(-1px)}
.ism-hero{grid-template-columns:minmax(0,1.35fr) minmax(0,.9fr);align-items:center;min-height:430px;padding:clamp(28px,5vw,64px);gap:28px;margin-top:22px;background:var(--color-sign,#F4C430);border:3px solid var(--color-primary);border-radius:26px;box-shadow:10px 10px 0 var(--color-primary)}
.ism-hero::after{content:"";position:absolute;z-index:0;inset:0 0 0 48%;pointer-events:none;background:radial-gradient(circle,rgba(15,59,34,.22) 2.2px,transparent 2.6px) 0 0/18px 18px;-webkit-mask:linear-gradient(90deg,transparent,#000 55%);mask:linear-gradient(90deg,transparent,#000 55%)}
.ism-hero::before{content:"";position:absolute;z-index:0;width:clamp(260px,34vw,440px);aspect-ratio:1;right:-6%;bottom:-38%;border-radius:50%;background:var(--color-accent);opacity:.95;box-shadow:0 0 0 22px rgba(255,255,255,.35)}
.ism-hero .ism-eyebrow{display:inline-block;background:var(--color-primary);color:var(--color-sign,#F4C430);padding:6px 12px;border-radius:999px;letter-spacing:.12em;font-size:.72rem;font-weight:800}
.ism-hero h1{color:var(--color-primary);font-weight:900;font-size:clamp(2.9rem,7.4vw,6.6rem);line-height:.9;letter-spacing:-.055em;margin:18px 0 0;text-wrap:balance}
.ism-hero .ism-lead{color:var(--color-primary);font-size:1.12rem;font-weight:500;margin-top:18px;opacity:.85}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;font-weight:800;padding:12px 24px;box-shadow:0 4px 0 rgba(0,0,0,.25)}
.ism-btn:hover{transform:translateY(-2px);box-shadow:0 6px 0 rgba(0,0,0,.25)}
.ism-btn-ghost{border:2px solid var(--color-primary);color:var(--color-primary);border-radius:999px;font-weight:700}
.ism-btn-ghost:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-hero [data-node-id="hero_motto"]{position:relative;z-index:2;justify-self:center;align-self:center;width:clamp(170px,19vw,230px);aspect-ratio:1;display:grid;place-items:center;text-align:center;padding:22px;border-radius:50%;background:var(--color-bg);color:var(--color-primary);border:0;box-shadow:0 0 0 5px var(--color-primary),0 0 0 11px var(--color-bg),0 0 0 14px var(--color-primary),8px 14px 0 14px rgba(0,0,0,.18);transform:rotate(-9deg)}
.ism-hero [data-node-id="hero_motto"] h2{color:var(--color-primary);font-weight:900;font-size:clamp(1.3rem,2.1vw,1.85rem);line-height:1;letter-spacing:-.03em;margin:0;text-transform:uppercase}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:14px!important}
[data-node-id="benefits_strip"]>.ism-text-block{display:grid;grid-template-columns:44px 1fr;column-gap:14px;align-items:start;background:var(--color-surface);border:1.5px solid var(--color-border);border-radius:16px;padding:18px}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"✓";grid-row:span 2;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--color-accent);color:#fff;font-weight:900;font-size:1.2rem}
[data-node-id="benefits_strip"] h2{font-size:1.02rem;font-weight:800;letter-spacing:-.01em;margin:2px 0 2px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.92rem;line-height:1.45}
.ism-catalog .ism-sec-head{margin-bottom:8px}
.ism-catalog h2{display:inline;font-weight:900;font-size:clamp(2rem,4.2vw,3.4rem);letter-spacing:-.045em;background:linear-gradient(transparent 60%,var(--color-sign,#F4C430) 60% 90%,transparent 90%)}
.ism-grid{gap:18px}
.ism-card{background:var(--color-surface);border:1.5px solid var(--color-border);border-radius:20px;padding:10px}
.ism-card:hover{transform:translateY(-6px);border-color:var(--color-primary);box-shadow:0 18px 34px -16px rgba(15,59,34,.45)}
.ism-card-media{border-radius:14px;background:#EEF2E1;aspect-ratio:1}
.ism-card-body{padding:14px 6px 4px;gap:6px}
.ism-card-cat{align-self:start;font-size:.68rem;font-weight:800;letter-spacing:.1em;color:var(--color-accent);background:#E8F1DD;padding:4px 9px;border-radius:999px}
.ism-card h3{font-weight:800;font-size:1.12rem;letter-spacing:-.02em;margin:2px 0 0}
.ism-card p{font-size:.88rem;color:var(--color-muted);margin:0}
.ism-card-foot{padding-top:14px}
.ism-card-foot strong{position:relative;display:inline-block;background:var(--color-sign,#F4C430);color:var(--color-primary);font-weight:900;font-size:1.08rem;letter-spacing:-.02em;padding:6px 12px 6px 20px;clip-path:polygon(11px 0,100% 0,100% 100%,11px 100%,0 50%);border-radius:0 6px 6px 0}
.ism-card-foot strong::before{content:"";position:absolute;left:8px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:var(--color-surface)}
.ism-btn-sm{background:var(--color-accent);color:#fff;border-radius:999px;font-weight:800;padding:8px 16px}
.ism-btn-sm::before{content:"+";font-size:1.15em;font-weight:900;margin-right:6px;line-height:1}
.ism-btn-sm:hover{background:var(--color-primary)}
[data-node-id="catalog_aside"]{grid-template-columns:1.25fr 1fr!important;gap:20px!important;align-items:stretch}
[data-node-id="story_section"]{background:var(--color-primary);color:var(--color-bg);border:0;border-radius:22px;padding:clamp(26px,4vw,44px);position:relative;overflow:hidden}
[data-node-id="story_section"]::after{content:"";position:absolute;right:-60px;bottom:-60px;width:200px;height:200px;border-radius:50%;border:26px solid var(--color-accent);opacity:.7}
[data-node-id="story_section"] h2{color:var(--color-sign,#F4C430);font-weight:900;font-size:clamp(1.9rem,3.4vw,2.8rem);letter-spacing:-.04em}
[data-node-id="story_section"] p{position:relative;z-index:1;max-width:48ch;font-size:1.02rem;opacity:.92}
.ism-contact{background:var(--color-surface);border:0;border-radius:0;padding:36px 28px;position:relative;filter:drop-shadow(0 10px 18px rgba(15,59,34,.12));-webkit-mask:conic-gradient(from -45deg at bottom,transparent 90deg,#000 0) bottom/18px 9px repeat-x,conic-gradient(from 135deg at top,transparent 90deg,#000 0) top/18px 9px repeat-x,linear-gradient(#000 0 0) center/100% calc(100% - 17px) no-repeat;mask:conic-gradient(from -45deg at bottom,transparent 90deg,#000 0) bottom/18px 9px repeat-x,conic-gradient(from 135deg at top,transparent 90deg,#000 0) top/18px 9px repeat-x,linear-gradient(#000 0 0) center/100% calc(100% - 17px) no-repeat}
.ism-contact h2{font-weight:900;letter-spacing:-.03em;font-size:1.7rem;padding-bottom:12px;border-bottom:2px dashed var(--color-border)}
.ism-contact .ism-actions{flex-direction:column;align-items:stretch}
.ism-faq{background:transparent;border:0;border-top:3px solid var(--color-primary);border-radius:0;padding:24px 0 0}
.ism-faq h2{font-weight:900;letter-spacing:-.04em;font-size:clamp(1.8rem,3vw,2.4rem)}
.ism-faq-item{border-top:1.5px dashed var(--color-border)}
.ism-faq-item summary{font-weight:700;font-size:1.05rem}
.ism-faq-item summary::after{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--color-sign,#F4C430);color:var(--color-primary);font-weight:800;font-size:1.2rem}
.ism-footer{background:var(--color-primary);color:var(--color-bg);border:0;padding:34px 0 30px;margin-top:10px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-footer strong{color:var(--color-sign,#F4C430);font-size:1.15rem;font-weight:800}
.ism-footer .ism-muted{color:var(--color-bg);opacity:.75}
@media (max-width:720px){
 .ism-header{padding:10px 0;margin-bottom:22px}
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:26px 22px 30px!important;box-shadow:6px 6px 0 var(--color-primary);border-radius:20px}
 .ism-hero::before{width:210px;right:-70px;bottom:-90px}
 .ism-hero::after{inset:40% 0 0 0}
 .ism-hero h1{font-size:clamp(2.5rem,13vw,3.6rem)}
 .ism-hero [data-node-id="hero_motto"]{justify-self:end;width:132px;padding:14px;margin:8px 6px 0 0}
 .ism-hero [data-node-id="hero_motto"] h2{font-size:1.05rem}
 .ism-grid,.ism-grid:not([style*="--ism-grid-cols"]){grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 .ism-card{padding:6px;border-radius:16px}
 .ism-card-body{padding:10px 4px 2px}
 .ism-card p{display:none}
 .ism-card-foot{flex-direction:column;align-items:stretch;gap:8px}
 .ism-card-foot strong{align-self:start}
}
`;

// ── Miga & Tiempo · panadería ─────────────────────────────────────────────
// Editorial de oficio: Fraunces en cursiva, arco de horno, sello y capitulares.
const miga = `
.ism-header{background:color-mix(in srgb,var(--color-bg) 92%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--color-primary);box-shadow:0 4px 0 -3px var(--color-primary);padding:14px 0}
.ism-brand{font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.45rem;letter-spacing:-.01em}
.ism-logo-mark{background:transparent;color:var(--color-accent);border:1.5px solid var(--color-accent);border-radius:50%;font-family:var(--font-display);font-style:italic;font-weight:600;font-size:1.15rem}
.ism-nav a{text-transform:uppercase;letter-spacing:.12em;font-size:.72rem;font-weight:600}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-nav a.ism-btn,.ism-btn{background:var(--color-accent);color:#FFF6EA;border-radius:999px;padding:11px 22px;font-weight:600;letter-spacing:.02em}
.ism-btn:hover,.ism-nav a.ism-btn:hover{background:var(--color-primary)}
.ism-btn-ghost{border:1px solid var(--color-primary);border-radius:999px;color:var(--color-primary);font-style:italic;font-family:var(--font-display);font-size:1rem}
.ism-btn-ghost:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-hero{grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);align-items:center;min-height:clamp(520px,62vw,640px);padding:clamp(24px,4vw,48px) 0;gap:32px;background:transparent;border:0;border-radius:0}
.ism-hero::after{content:"";position:absolute;z-index:0;top:4%;bottom:0;right:2%;width:min(44%,500px);border-radius:999px 999px 0 0;background:radial-gradient(ellipse 28% 4.5% at 50% 76%,rgba(59,34,24,.38),transparent 70%),radial-gradient(ellipse 36% 21% at 50% 63%,#F1C98D 0 35%,#D08A45 62%,#9A5427 90%,transparent 93%),radial-gradient(circle at 30% 20%,rgba(255,249,239,.55) 0 1.2px,transparent 1.8px) 0 0/16px 16px,linear-gradient(180deg,#E9CFA9 0%,#DDB687 70%,#C99A66 100%);box-shadow:inset 0 0 0 10px var(--color-bg),inset 0 0 0 11px var(--color-primary)}
.ism-hero::before{content:"";position:absolute;z-index:1;top:4%;bottom:0;right:2%;width:min(44%,500px);background:repeating-linear-gradient(118deg,transparent 0 30px,rgba(255,240,214,.85) 30px 35px,transparent 35px 62px);-webkit-mask:radial-gradient(ellipse 26% 12% at 50% 60%,#000 60%,transparent 64%);mask:radial-gradient(ellipse 26% 12% at 50% 60%,#000 60%,transparent 64%)}
.ism-hero .ism-eyebrow{display:flex;align-items:center;gap:12px;color:var(--color-accent);letter-spacing:.22em;font-size:.72rem;font-weight:700}
.ism-hero .ism-eyebrow::before{content:"";width:42px;height:1px;background:currentColor}
.ism-hero h1{font-family:var(--font-display);font-style:italic;font-weight:380;font-size:clamp(3.6rem,8.6vw,8rem);line-height:.88;letter-spacing:-.045em;margin:20px 0 0;text-wrap:balance;color:var(--color-primary)}
.ism-hero .ism-lead{font-family:var(--font-display);font-size:1.25rem;color:var(--color-muted);margin-top:22px;max-width:34ch}
.ism-hero [data-node-id="hero_motto"]{position:absolute;z-index:3;top:clamp(36px,7%,70px);right:max(2%,calc(2% + min(44%,500px) - 150px));width:148px;aspect-ratio:1;display:grid;place-items:center;text-align:center;padding:18px;border-radius:50%;background:var(--color-accent);color:#FFF4E2;border:0;transform:rotate(-12deg);box-shadow:0 0 0 6px var(--color-bg),0 0 0 7px var(--color-accent),0 14px 30px -10px rgba(59,34,24,.6)}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-display);font-style:italic;font-weight:500;color:#FFF4E2;font-size:1.35rem;line-height:1.02;margin:0}
.ism-hero [data-node-id="hero_motto"]::after{content:"";position:absolute;inset:9px;border-radius:50%;border:1px dashed rgba(255,244,226,.6)}
[data-node-id="editorial_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:clamp(28px,5vw,72px)!important;align-items:center;border-top:1px solid var(--color-primary);padding-top:clamp(32px,5vw,64px)}
[data-node-id="story_section"]{background:transparent;border:0;border-radius:0;padding:0}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(2.2rem,4.4vw,3.6rem);line-height:.98;letter-spacing:-.03em;margin-bottom:22px}
[data-node-id="story_section"] p{font-size:1.08rem;line-height:1.7;max-width:46ch}
[data-node-id="story_section"] p::first-letter{float:left;font-family:var(--font-display);font-style:italic;font-weight:500;font-size:4.4em;line-height:.82;margin:6px 12px 0 0;color:var(--color-accent)}
.ism-feature{background:var(--color-surface);border:1px solid var(--color-border);border-radius:0;padding:20px;grid-template-columns:minmax(0,1fr);gap:18px;box-shadow:14px 14px 0 -1px var(--color-bg),14px 14px 0 0 var(--color-border)}
.ism-feature-media{border-radius:999px 999px 0 0;overflow:hidden;background:#EAD7BB}
.ism-feature-media img{max-height:none;aspect-ratio:4/3;object-fit:cover}
.ism-feature-body{text-align:center;padding:4px 10px 10px}
.ism-feature .ism-eyebrow{letter-spacing:.24em;font-size:.68rem}
.ism-feature h2{font-family:var(--font-display);font-style:italic;font-weight:450;font-size:2rem}
.ism-feature-body strong{display:block;margin:4px auto 14px;font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.5rem;color:var(--color-accent)}
.ism-catalog .ism-sec-head{flex-direction:column;align-items:center;text-align:center;gap:10px;margin-bottom:22px}
.ism-catalog .ism-sec-head h2{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(2.4rem,5vw,4rem);letter-spacing:-.035em;display:flex;align-items:center;gap:22px}
.ism-catalog .ism-sec-head h2::before,.ism-catalog .ism-sec-head h2::after{content:"";width:clamp(24px,6vw,80px);height:1px;background:var(--color-primary)}
.ism-catalog .ism-sec-head p{font-family:var(--font-display);font-style:italic;font-size:1.1rem}
.ism-grid{gap:clamp(18px,3vw,40px)}
.ism-card{background:transparent;border:0;border-radius:0}
.ism-card-media{border-radius:999px 999px 0 0;background:#EAD7BB;aspect-ratio:4/5}
.ism-card-body{padding:18px 2px 0;gap:6px}
.ism-card-cat{color:var(--color-accent);letter-spacing:.22em;font-size:.66rem;font-weight:700}
.ism-card h3{font-family:var(--font-display);font-weight:450;font-size:1.55rem;letter-spacing:-.02em;line-height:1.05;margin:0}
.ism-card p{font-size:.9rem;color:var(--color-muted);margin:0}
.ism-card-foot{border-top:1px solid var(--color-border);margin-top:12px;padding-top:12px}
.ism-card-foot strong{font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.4rem}
.ism-btn-sm{background:transparent;color:var(--color-primary);border:1px solid var(--color-primary);border-radius:999px;font-weight:600}
.ism-btn-sm::after{content:"→";margin-left:6px}
.ism-btn-sm:hover,.ism-card:hover .ism-btn-sm{background:var(--color-accent);border-color:var(--color-accent);color:#FFF6EA}
[data-node-id="quote_band"]{background:var(--color-primary);color:var(--color-bg);border:0;border-radius:0;text-align:center;padding:clamp(56px,8vw,104px) 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
[data-node-id="quote_band"]::before{content:"✻";display:block;color:#E3A56B;font-size:1.6rem;margin-bottom:18px}
[data-node-id="quote_band"] h2{font-family:var(--font-display);font-style:italic;font-weight:350;color:var(--color-bg);font-size:clamp(2rem,5vw,4.2rem);line-height:1.02;letter-spacing:-.03em;max-width:18ch;margin:0 auto 14px;text-wrap:balance}
[data-node-id="quote_band"] p{margin:0;text-transform:uppercase;letter-spacing:.24em;font-size:.72rem;color:#E3A56B}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:clamp(28px,5vw,72px)!important;align-items:start}
.ism-faq,.ism-contact{background:transparent;border:0;border-top:1px solid var(--color-primary);border-radius:0;padding:26px 0 0}
.ism-faq h2,.ism-contact h2{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(1.9rem,3.2vw,2.6rem);letter-spacing:-.03em}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{font-family:var(--font-display);font-size:1.18rem;font-weight:500}
.ism-contact .ism-actions{flex-direction:column;align-items:flex-start}
.ism-footer{text-align:center;border-top:1px solid var(--color-primary);box-shadow:0 -4px 0 -3px var(--color-primary);padding:40px 0 18px}
.ism-footer::before{content:"— ✻ —";display:block;color:var(--color-accent);letter-spacing:.3em;margin-bottom:14px}
.ism-footer strong{font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.3rem}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"],.ism-nav a[href="#productos"]{display:none}
 .ism-hero{min-height:0;padding:0 0 12px!important;gap:20px}
 .ism-hero::after,.ism-hero::before{position:relative;grid-row:1;width:100%;height:300px;top:auto;right:auto;bottom:auto;display:block}
 .ism-hero::before{position:absolute;top:0;left:0}
 .ism-hero h1{font-size:clamp(3rem,15vw,4.4rem)}
 .ism-hero [data-node-id="hero_motto"]{top:206px;right:14px;width:112px;padding:12px}
 .ism-hero [data-node-id="hero_motto"] h2{font-size:1.05rem}
 .ism-catalog .ism-sec-head h2::before,.ism-catalog .ism-sec-head h2::after{display:none}
 .ism-grid{grid-template-columns:minmax(0,1fr)!important}
 .ism-card{display:grid;grid-template-columns:120px 1fr;gap:14px;align-items:center}
 .ism-card-media{border-radius:60px 60px 0 0}
 .ism-card-body{padding:0}
 .ism-card p{display:none}
 .ism-card h3{font-size:1.25rem}
 .ism-feature{box-shadow:none}
}
`;

// ── Asfalto / 01 · streetwear ────────────────────────────────────────────
// Brutalista: cinta corrida, tipografía gigante, retícula y numeración de drop.
const asfalto = `
.ism-page{padding-top:0!important}
.ism-header{background:color-mix(in srgb,var(--color-bg) 88%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--color-border);padding:12px 0}
.ism-brand{text-transform:uppercase;font-weight:900;letter-spacing:-.03em;font-size:1.2rem}
.ism-logo-mark{background:var(--color-accent);color:#0E0F10;border-radius:0;font-weight:900}
.ism-nav a{text-transform:uppercase;letter-spacing:.14em;font-size:.7rem;font-weight:700}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-btn,.ism-nav a.ism-btn,.ism-btn-sm{background:var(--color-accent);color:#0E0F10;border-radius:0;text-transform:uppercase;letter-spacing:.08em;font-weight:900;font-size:.8rem;padding:12px 20px;border:2px solid var(--color-accent)}
.ism-btn:hover,.ism-nav a.ism-btn:hover,.ism-btn-sm:hover{background:transparent;color:var(--color-accent)}
.ism-btn-ghost{border:2px solid var(--color-primary);border-radius:0;color:var(--color-primary);text-transform:uppercase;letter-spacing:.08em;font-weight:800;font-size:.8rem}
.ism-btn-ghost:hover{background:var(--color-primary);color:#0E0F10}
.ism-page [data-node-id="ticker_main"]{background:var(--color-accent);color:#0E0F10;border:0;border-radius:0;padding:11px 0;overflow:hidden;white-space:nowrap;box-shadow:0 0 0 100vmax var(--color-accent);clip-path:inset(0 -100vmax);margin-top:calc(clamp(40px,6vw,84px) * -1 + 1px)}
[data-node-id="ticker_main"] h2{display:inline-block;margin:0;color:#0E0F10;font-weight:900;font-size:.92rem;letter-spacing:.14em;text-transform:uppercase;animation:ismTicker 26s linear infinite;padding-right:2em}
@keyframes ismTicker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.ism-hero{grid-template-columns:minmax(0,1.5fr) minmax(0,.7fr);align-items:end;min-height:clamp(520px,58vw,640px);padding:clamp(28px,5vw,64px) 0;gap:24px;background:transparent;border:0;border-radius:0;border-bottom:1px solid var(--color-border)}
.ism-hero::before{content:"";position:absolute;z-index:0;inset:0 -100vmax;background:linear-gradient(rgba(242,242,236,.05) 1px,transparent 1px) 0 0/56px 56px,linear-gradient(90deg,rgba(242,242,236,.05) 1px,transparent 1px) 0 0/56px 56px;-webkit-mask:linear-gradient(transparent,#000 30%,#000 80%,transparent);mask:linear-gradient(transparent,#000 30%,#000 80%,transparent)}
.ism-hero::after{content:"";position:absolute;z-index:0;top:8%;bottom:8%;right:0;width:38%;background:repeating-linear-gradient(-45deg,var(--color-accent) 0 3px,transparent 3px 16px);-webkit-mask:linear-gradient(90deg,transparent,#000 70%);mask:linear-gradient(90deg,transparent,#000 70%);opacity:.9}
.ism-hero .ism-eyebrow{display:flex;align-items:center;gap:10px;color:var(--color-accent);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.2em;font-size:.74rem}
.ism-hero .ism-eyebrow::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--color-accent);box-shadow:0 0 12px var(--color-accent);animation:ismPulse 1.6s ease-in-out infinite}
@keyframes ismPulse{50%{opacity:.25}}
.ism-hero h1{color:var(--color-primary);text-transform:uppercase;font-weight:900;font-size:clamp(3.6rem,12.4vw,11rem);line-height:.8;letter-spacing:-.065em;margin:22px 0 0;text-shadow:.045em .045em 0 var(--color-accent)}
.ism-hero .ism-lead{color:var(--color-muted);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.92rem;margin-top:26px}
.ism-hero [data-node-id="hero_motto"]{position:relative;z-index:2;justify-self:end;align-self:end;margin-bottom:8px;background:var(--color-primary);color:#0E0F10;border:0;border-radius:0;padding:16px 18px;transform:rotate(-5deg);box-shadow:8px 8px 0 var(--color-accent)}
.ism-hero [data-node-id="hero_motto"] h2{color:#0E0F10;text-transform:uppercase;font-weight:900;font-size:clamp(1.15rem,1.9vw,1.6rem);line-height:.95;letter-spacing:-.03em;margin:0;max-width:11ch}
.ism-feature{background:var(--color-surface);border:1px solid var(--color-border);border-radius:0;padding:0;gap:0;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
.ism-feature-media{position:relative;background:#141618;border-right:1px solid var(--color-border);min-height:340px;display:grid}
.ism-feature-media img{width:100%;height:100%;max-height:none;object-fit:cover}
.ism-feature-media::after{content:"Nuevo";position:absolute;top:0;left:0;background:var(--color-accent);color:#0E0F10;font-weight:900;text-transform:uppercase;letter-spacing:.12em;font-size:.7rem;padding:8px 12px}
.ism-feature-body{padding:clamp(24px,4vw,48px)}
.ism-feature .ism-eyebrow{color:var(--color-accent);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.2em}
.ism-feature h2{text-transform:uppercase;font-weight:900;font-size:clamp(2.2rem,4.4vw,3.6rem);line-height:.9;letter-spacing:-.05em;margin:10px 0 14px}
.ism-feature-body strong{display:block;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:1.5rem;color:var(--color-accent);margin:8px 0 18px}
.ism-catalog .ism-sec-head{border-bottom:1px solid var(--color-border);padding-bottom:16px;margin-bottom:8px}
.ism-catalog h2{text-transform:uppercase;font-weight:900;font-size:clamp(2.6rem,6.4vw,5.4rem);line-height:.85;letter-spacing:-.06em;margin:0}
.ism-catalog .ism-sec-head p{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.82rem;text-transform:uppercase;letter-spacing:.1em}
.ism-grid{counter-reset:drop;gap:16px}
.ism-card{counter-increment:drop;position:relative;background:var(--color-surface);border:1px solid var(--color-border);border-radius:0}
.ism-card::before{content:"N.º " counter(drop,decimal-leading-zero);position:absolute;z-index:2;top:10px;left:10px;background:#0E0F10;color:var(--color-accent);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.7rem;letter-spacing:.1em;padding:4px 7px;border:1px solid var(--color-border)}
.ism-card:hover{transform:translate(-5px,-5px);border-color:var(--color-accent);box-shadow:5px 5px 0 var(--color-accent)}
.ism-card-media{background:#141618;aspect-ratio:1;border-bottom:1px solid var(--color-border)}
.ism-card-body{padding:16px}
.ism-card-cat{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--color-accent);letter-spacing:.14em;font-size:.68rem}
.ism-card h3{text-transform:uppercase;font-weight:900;letter-spacing:-.03em;font-size:1.3rem;line-height:.95;margin:2px 0 4px}
.ism-card p{color:var(--color-muted);font-size:.86rem;margin:0}
.ism-card-foot{border-top:1px dashed var(--color-border);margin-top:14px}
.ism-card-foot strong{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:1.05rem}
.ism-btn-sm{padding:8px 14px;font-size:.72rem}
.ism-btn-sm::after{content:"→";margin-left:8px}
.ism-text-block,.ism-contact,.ism-faq{background:transparent;border:0;border-top:1px solid var(--color-border);border-radius:0;padding:28px 0 0}
[data-node-id="story_section"]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start}
[data-node-id="story_section"] h2,.ism-contact h2,.ism-faq h2{text-transform:uppercase;font-weight:900;font-size:clamp(2rem,4.2vw,3.4rem);line-height:.88;letter-spacing:-.055em}
[data-node-id="story_section"] p{color:var(--color-muted);font-size:1.02rem;max-width:52ch}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:clamp(24px,4vw,56px)!important}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{text-transform:uppercase;letter-spacing:.04em;font-weight:800;font-size:.95rem}
.ism-faq-item summary::after{color:var(--color-accent)}
.ism-footer{border-top:2px solid var(--color-accent);padding:30px 0 12px;text-transform:uppercase;letter-spacing:.08em;font-size:.78rem}
.ism-footer strong{color:var(--color-primary);font-weight:900}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"],.ism-nav a[href="#productos"]{display:none}
 .ism-hero{min-height:0;padding:36px 0 30px!important;align-items:start}
 .ism-hero::after{width:60%;top:auto;height:180px;bottom:0;opacity:.6}
 .ism-hero h1{font-size:clamp(3.2rem,19vw,5.2rem)}
 .ism-hero [data-node-id="hero_motto"]{justify-self:start;margin:10px 0 0 4px}
 .ism-feature{grid-template-columns:minmax(0,1fr)!important}
 .ism-feature-media{min-height:240px;border-right:0;border-bottom:1px solid var(--color-border)}
 [data-node-id="story_section"]{grid-template-columns:minmax(0,1fr)}
 .ism-grid,.ism-grid:not([style*="--ism-grid-cols"]){grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 .ism-card-body{padding:10px}
 .ism-card p{display:none}
 .ism-card h3{font-size:1rem}
 .ism-card-foot{flex-direction:column;align-items:stretch;gap:8px}
}
`;

const SKINS_V2: Record<string, { fonts: () => string; css: string }> = {
  tpl_04_abarrotes: { fonts: interFace, css: esquina },
  tpl_02_panaderia_artesanal: { fonts: frauncesFaces, css: miga },
  tpl_01_streetwear: { fonts: interFace, css: asfalto },
  tpl_03_cafe_especialidad: { fonts: bothFaces, css: bruma },
  tpl_06_restaurante: { fonts: bothFaces, css: fuego },
  tpl_17_reposteria: { fonts: bothFaces, css: azucar },
  tpl_20_mercado_local: { fonts: bothFaces, css: territorio },
  tpl_05_joyeria: { fonts: bothFaces, css: aurea },
  tpl_08_moda_editorial: { fonts: bothFaces, css: edicion },
  tpl_10_cosmetica: { fonts: bothFaces, css: materia },
  tpl_15_muebles_interiorismo: { fonts: bothFaces, css: habitar },
  tpl_07_electronica: { fonts: interFace, css: circuito },
  tpl_14_ferreteria: { fonts: interFace, css: taller },
  tpl_18_deporte_outdoor: { fonts: bothFaces, css: cota },
  tpl_12_papeleria: { fonts: bothFaces, css: punto },
  tpl_09_floreria: { fonts: bothFaces, css: herbario },
  tpl_11_libreria: { fonts: bothFaces, css: margen },
  tpl_13_mascotas: { fonts: interFace, css: manada },
  tpl_16_artesanias: { fonts: bothFaces, css: raiz },
  tpl_19_bienestar: { fonts: bothFaces, css: pausa },
};

/** Returns the v2 skin (fonts + CSS) when the document was applied from a v1.1+ revision of a hand-made template. */
export function templateArtCssV2(templateId: string | null | undefined, revision: string | null | undefined): string | null {
  if (!templateId || !revision) return null;
  const skin = SKINS_V2[templateId];
  if (!skin) return null;
  const [major, minor] = revision.split(".").map((n) => Number(n));
  if (major !== 1 || !Number.isFinite(minor) || (minor ?? 0) < 1) return null;
  return skin.fonts() + baseV2 + skin.css + mobileStackV2;
}
