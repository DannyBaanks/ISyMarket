// Manada · mascotas
// Juguetón y redondo: huellitas, placa de collar que se mece, hueso detrás del lema y bordes gruesos con sombra dura.
const paw = (c: string, ox = 0, oy = 0) => [
  `radial-gradient(14px 11px at ${48 + ox}px ${60 + oy}px,${c} 96%,transparent)`,
  ...([[33, 41], [42, 31], [54, 31], [63, 41]] as [number, number][]).map(([x, y]) => `radial-gradient(5.5px 5.5px at ${x + ox}px ${y + oy}px,${c} 96%,transparent)`),
];
const PAWS = (c: string) => [...paw(c).map((g) => `${g} 0 0/96px 96px`), ...paw(c).map((g) => `${g} 48px 48px/96px 96px`)].join(",");
const INK = "var(--color-primary)";
export const manada = `
body{background:var(--color-bg)}
.ism-header{padding:16px 0}
.ism-brand{font-weight:900;font-size:1.5rem;letter-spacing:-.04em}
.ism-logo-mark{background:var(--color-accent);color:#fff;border:3px solid ${INK};border-radius:50%;box-shadow:3px 3px 0 ${INK}}
.ism-nav a{font-weight:800}
.ism-nav a.ism-btn{background:var(--color-accent);color:#fff;border:3px solid ${INK};border-radius:999px;box-shadow:3px 3px 0 ${INK}}
.ism-btn{background:var(--color-accent);color:#fff;border:3px solid ${INK};border-radius:999px;padding:12px 24px;font-weight:900;box-shadow:4px 4px 0 ${INK};transition:transform .15s ease,box-shadow .15s ease}
.ism-btn:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 ${INK}}
.ism-btn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 ${INK}}
.ism-btn-ghost{background:var(--color-surface);color:${INK};border:3px solid ${INK};border-radius:999px;box-shadow:4px 4px 0 ${INK};font-weight:900}
.ism-hero{position:relative;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:clamp(24px,4vw,56px);align-items:center;margin-top:18px;background:${PAWS("rgba(43,29,24,.07)")},var(--color-yellow,#FFC93C);border:4px solid ${INK};border-radius:40px;box-shadow:10px 10px 0 ${INK};padding:clamp(36px,5vw,64px) clamp(28px,5vw,64px)!important;min-height:520px}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{display:inline-block;background:var(--color-surface);border:3px solid ${INK};border-radius:999px;padding:6px 14px;font-weight:900;font-size:.72rem;letter-spacing:.12em;color:${INK};transform:rotate(-2deg)}
.ism-hero h1{font-weight:900;font-size:clamp(3.2rem,16cqi,7rem);line-height:.88;letter-spacing:-.06em;margin:18px 0;color:${INK}}
.ism-hero .ism-lead{font-size:1.15rem;font-weight:600;color:${INK};max-width:34ch}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;gap:30px;background:transparent;border:0;box-shadow:none;padding:0}
.ism-hero [data-node-id="hero_motto"]::before{content:"13";display:grid;place-items:center;width:min(220px,60%);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 50% 13%,var(--color-yellow,#FFC93C) 0 7%,${INK} 7% 9.5%,transparent 10%),radial-gradient(circle at 50% 50%,transparent 0 37%,rgba(255,255,255,.22) 37% 39%,transparent 40%),var(--color-accent-2);border:4px solid ${INK};box-shadow:6px 6px 0 ${INK};color:#fff;font-size:clamp(3.2rem,6vw,5rem);font-weight:900;letter-spacing:-.05em;transform-origin:50% -30px;animation:ismSwing 3.2s ease-in-out infinite alternate}
@keyframes ismSwing{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}
.ism-hero [data-node-id="hero_motto"] h2{position:relative;isolation:isolate;margin:0;padding:18px 46px;font-weight:900;font-size:clamp(1.1rem,1.8vw,1.4rem);text-align:center;color:${INK};filter:drop-shadow(3px 0 0 ${INK}) drop-shadow(-3px 0 0 ${INK}) drop-shadow(0 3px 0 ${INK}) drop-shadow(0 -3px 0 ${INK})}
.ism-hero [data-node-id="hero_motto"] h2::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(circle at 16px 26%,#fff 15px,transparent 16px),radial-gradient(circle at 16px 74%,#fff 15px,transparent 16px),radial-gradient(circle at calc(100% - 16px) 26%,#fff 15px,transparent 16px),radial-gradient(circle at calc(100% - 16px) 74%,#fff 15px,transparent 16px),linear-gradient(#fff,#fff) 50% 50%/calc(100% - 32px) 62% no-repeat}
[data-node-id="benefits_strip"]{gap:18px!important;counter-reset:mn}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:mn;position:relative;background:var(--color-surface);border:3px solid ${INK};border-radius:999px;padding:18px 26px 18px 84px;box-shadow:4px 4px 0 ${INK}}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:counter(mn);position:absolute;left:16px;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:50px;height:50px;border-radius:50% 46% 52% 44%;background:var(--color-pink,#FFB8C6);border:3px solid ${INK};font-weight:900;font-size:1.3rem}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2)::before{background:var(--color-accent-2);color:#fff}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3)::before{background:var(--color-yellow,#FFC93C)}
[data-node-id="benefits_strip"] h2{font-weight:900;font-size:1.05rem;margin:0 0 2px}
[data-node-id="benefits_strip"] p{margin:0;font-size:.9rem;color:var(--color-muted)}
.ism-catalog .ism-sec-head{text-align:center;margin-bottom:30px}
.ism-catalog h2{display:inline-block;font-weight:900;font-size:clamp(2.2rem,5vw,3.8rem);letter-spacing:-.05em;margin:0;text-decoration:underline wavy var(--color-accent) 4px;text-underline-offset:12px}
.ism-catalog .ism-sec-head p{margin:18px 0 0;font-weight:600;color:var(--color-muted)}
.ism-grid{gap:26px}
.ism-card{background:var(--color-surface);border:3px solid ${INK};border-radius:28px;box-shadow:6px 6px 0 ${INK};overflow:hidden;transition:transform .15s ease,box-shadow .15s ease}
.ism-card:hover{transform:translate(-3px,-3px) rotate(-.6deg);box-shadow:9px 9px 0 ${INK}}
.ism-card-media{aspect-ratio:1;border-bottom:3px solid ${INK};background:${PAWS("rgba(43,29,24,.08)")},var(--color-pink,#FFB8C6)}
.ism-card:nth-child(3n+2) .ism-card-media{background:${PAWS("rgba(43,29,24,.08)")},color-mix(in srgb,var(--color-accent-2) 45%,#fff)}
.ism-card:nth-child(3n) .ism-card-media{background:${PAWS("rgba(43,29,24,.08)")},var(--color-yellow,#FFC93C)}
.ism-card-body{padding:16px 18px 18px;gap:6px}
.ism-card-cat{align-self:flex-start;background:var(--color-bg);border:2px solid ${INK};border-radius:999px;padding:2px 10px;font-size:.64rem;font-weight:900;letter-spacing:.1em;color:${INK}}
.ism-card h3{font-weight:900;font-size:1.2rem;letter-spacing:-.02em;margin:0}
.ism-card p{color:var(--color-muted);margin:0;font-size:.9rem}
.ism-card-foot strong{font-weight:900;font-size:1.35rem;color:var(--color-accent)}
.ism-btn-sm{background:${INK};color:#fff;border-radius:999px;padding:8px 14px;font-weight:800}
.ism-btn-sm:hover{background:var(--color-accent)}
[data-node-id="catalog_aside"]{gap:24px!important;align-items:stretch}
[data-node-id="story_section"]{position:relative;overflow:hidden;background:${PAWS("rgba(255,255,255,.12)")},var(--color-accent-2);color:#fff;border:4px solid ${INK};border-radius:32px;box-shadow:8px 8px 0 ${INK};padding:clamp(28px,4vw,48px)}
[data-node-id="story_section"] h2{font-weight:900;font-size:clamp(2rem,4vw,3rem);letter-spacing:-.05em;margin:0 0 14px;color:#fff}
[data-node-id="story_section"] p{font-size:1.1rem;font-weight:500;line-height:1.6;color:rgba(255,255,255,.92)}
.ism-contact{position:relative;overflow:hidden;background:var(--color-accent);color:#fff;border:4px solid ${INK};border-radius:32px;box-shadow:8px 8px 0 ${INK};padding:clamp(28px,4vw,44px)}
.ism-contact::after{content:"";position:absolute;right:30px;bottom:20px;width:96px;height:96px;background:${paw("rgba(255,255,255,.22)").join(",")};transform:scale(2.4) rotate(-18deg);transform-origin:100% 100%;pointer-events:none}
.ism-contact h2{position:relative;font-weight:900;font-size:clamp(1.8rem,3.4vw,2.6rem);letter-spacing:-.04em;color:#fff}
.ism-contact p{position:relative;color:rgba(255,255,255,.92)}
.ism-contact .ism-btn{position:relative;background:var(--color-surface);color:${INK}}
.ism-faq{background:var(--color-surface);border:3px solid ${INK};border-radius:28px;box-shadow:6px 6px 0 ${INK};padding:clamp(24px,3vw,40px)}
.ism-faq h2{font-weight:900;font-size:clamp(1.9rem,3.4vw,2.6rem);letter-spacing:-.04em}
.ism-faq-item{border:0;border-top:2px dashed var(--color-border)}
.ism-faq-item summary{font-weight:800}
.ism-faq-item summary::after{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--color-yellow,#FFC93C);border:2px solid ${INK};color:${INK};font-weight:900}
.ism-footer{background:${INK};color:var(--color-bg);box-shadow:0 0 0 100vmax ${INK};clip-path:inset(0 -100vmax);padding:34px 0;margin-top:40px;border:0}
.ism-footer strong{color:var(--color-yellow,#FFC93C);font-weight:900;font-size:1.2rem}
.ism-footer p{color:color-mix(in srgb,var(--color-bg) 70%,transparent)}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;border-radius:28px;box-shadow:6px 6px 0 ${INK};padding:30px 22px!important;gap:30px}
 .ism-hero h1{font-size:clamp(3rem,20cqi,5rem)}
 .ism-hero [data-node-id="hero_motto"]::before{width:150px}
 .ism-hero [data-node-id="hero_motto"] h2{padding:16px 40px;font-size:1rem}
 [data-node-id="benefits_strip"]>.ism-text-block{border-radius:28px}
 .ism-grid{gap:16px 12px}
 .ism-card{border-radius:20px;box-shadow:4px 4px 0 ${INK}}
 .ism-card-body{padding:12px}
 .ism-card h3{font-size:1rem}
 .ism-card p{display:none}
 .ism-card-foot{flex-direction:column;align-items:flex-start;gap:8px}
 .ism-card-foot strong{font-size:1.1rem}
}
`;
