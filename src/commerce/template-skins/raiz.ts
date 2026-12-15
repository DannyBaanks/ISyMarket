// Raíz · artesanías
// Textil tejido a mano: grecas en zigzag, retícula de rombos, tapete con fleco y etiqueta cosida.
const ZIG = (c: string, s = 24) => `linear-gradient(135deg,${c} 25%,transparent 25%) -${s / 2}px 0/${s}px ${s}px repeat-x,linear-gradient(225deg,${c} 25%,transparent 25%) -${s / 2}px 0/${s}px ${s}px repeat-x`;
const DIAM = (c: string, s = 34) => `repeating-linear-gradient(45deg,transparent 0 ${s - 2}px,${c} ${s - 2}px ${s}px),repeating-linear-gradient(-45deg,transparent 0 ${s - 2}px,${c} ${s - 2}px ${s}px)`;
const T = "var(--color-accent)";
const I = "var(--color-accent-2)";
const M = "var(--color-mustard,#D9A23A)";
const RUG = [
  `linear-gradient(${T},${T}) 0 0/100% 14% no-repeat`,
  `linear-gradient(${T},${T}) 0 100%/100% 14% no-repeat`,
  `linear-gradient(${M},${M}) 0 16%/100% 5% no-repeat`,
  `linear-gradient(${M},${M}) 0 84%/100% 5% no-repeat`,
  `linear-gradient(90deg,transparent 18%,${M} 18% 21%,transparent 21% 79%,${M} 79% 82%,transparent 82%)`,
  DIAM("rgba(255,246,232,.55)", 26),
  `linear-gradient(${I},${I})`,
].join(",");
export const raiz = `
body{background:var(--color-bg)}
.ism-header{position:relative;padding:18px 0 28px}
.ism-header::after{content:"";position:absolute;left:0;right:0;bottom:0;height:12px;background:${ZIG(T)}}
.ism-brand{font-family:var(--font-display);font-weight:700;font-size:1.5rem;letter-spacing:-.02em}
.ism-logo-mark{background:${T};color:#FFF6E8;border-radius:2px;font-family:var(--font-display);box-shadow:3px 3px 0 var(--color-mustard,#D9A23A)}
.ism-nav a{font-weight:700}
.ism-nav a.ism-btn{background:${I};color:#FFF6E8;border-radius:2px}
.ism-btn{background:${T};color:#FFF6E8;border-radius:2px;padding:13px 24px;font-weight:800;letter-spacing:.02em;box-shadow:4px 4px 0 ${M};transition:transform .15s ease,box-shadow .15s ease}
.ism-btn:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 ${M}}
.ism-btn-ghost{background:transparent;color:var(--color-primary);border:2px solid var(--color-primary);box-shadow:none}
.ism-hero{position:relative;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:clamp(28px,5vw,64px);align-items:center;margin-top:26px;background:var(--color-surface);border:2px solid var(--color-primary);border-radius:4px;padding:clamp(48px,6vw,76px) clamp(28px,5vw,64px)!important;min-height:540px}
.ism-hero::before,.ism-hero::after{content:"";position:absolute;left:12px;right:12px;height:12px;background:${ZIG(M)}}
.ism-hero::before{top:12px}
.ism-hero::after{bottom:12px;transform:scaleY(-1)}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{color:${T};font-weight:800;letter-spacing:.24em;font-size:.72rem}
.ism-hero h1{font-family:var(--font-display);font-weight:600;font-size:clamp(3.2rem,16cqi,7rem);line-height:.9;letter-spacing:-.045em;margin:16px 0 20px;color:var(--color-primary)}
.ism-hero .ism-lead{font-size:1.12rem;color:var(--color-muted);max-width:36ch}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;background:transparent;border:0;box-shadow:none;padding:0}
.ism-hero [data-node-id="hero_motto"]::before{content:"";order:0;width:min(100%,320px);aspect-ratio:3/4;background:${RUG};border:6px solid #FFF6E8;outline:2px solid var(--color-primary);box-shadow:inset 0 0 0 3px ${M},14px 14px 0 -2px color-mix(in srgb,var(--color-primary) 18%,transparent)}
.ism-hero [data-node-id="hero_motto"]::after{content:"";order:1;width:min(100%,320px);height:22px;background:repeating-linear-gradient(90deg,${M} 0 3px,transparent 3px 8px);transform-origin:50% 0;animation:ismFringe 4s ease-in-out infinite alternate}
@keyframes ismFringe{from{transform:skewX(-6deg)}to{transform:skewX(6deg)}}
.ism-hero [data-node-id="hero_motto"] h2{order:2;margin:20px 0 0;padding:12px 22px;background:#FFF6E8;border:2px dashed ${T};outline:5px solid #FFF6E8;color:var(--color-primary);font-family:var(--font-display);font-style:italic;font-weight:500;font-size:clamp(1.15rem,1.8vw,1.45rem);text-align:center;transform:rotate(-2deg);box-shadow:0 10px 18px -12px rgba(58,33,24,.6)}
[data-node-id="benefits_strip"]{gap:22px!important;counter-reset:rz}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:rz;position:relative;background:var(--color-surface);border:2px solid var(--color-primary);border-radius:2px;padding:34px 22px 22px}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"";position:absolute;top:0;left:0;right:0;height:12px;background:${ZIG(T, 16)}}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2)::before{background:${ZIG(I, 16)}}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3)::before{background:${ZIG(M, 16)}}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:600;font-size:1.3rem;margin:0 0 6px}
[data-node-id="benefits_strip"] h2::before{content:"0" counter(rz) " · ";color:${T};font-family:var(--font-body);font-size:.8rem;font-weight:800;vertical-align:middle}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted)}
[data-node-id="editorial_pair"]{gap:28px!important;align-items:stretch}
[data-node-id="story_section"]{position:relative;background:transparent;border:2px solid var(--color-primary);border-radius:2px;padding:clamp(28px,4vw,48px)}
[data-node-id="story_section"]::after{content:"HECHO A MANO";position:absolute;top:18px;right:18px;display:grid;place-items:center;width:92px;height:92px;border:2px dashed ${T};border-radius:50%;color:${T};font-size:.62rem;font-weight:900;letter-spacing:.14em;text-align:center;line-height:1.2;padding:0 14px;transform:rotate(-14deg)}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-weight:600;font-size:clamp(2rem,3.8vw,3rem);letter-spacing:-.03em;margin:0 0 16px;max-width:calc(100% - 100px)}
[data-node-id="story_section"] p{font-size:1.1rem;line-height:1.65;color:var(--color-muted)}
.ism-feature{grid-template-columns:minmax(0,1fr);gap:18px;background:${DIAM("rgba(255,246,232,.12)", 30)},${I};color:#FFF6E8;border:2px solid var(--color-primary);border-radius:2px;padding:clamp(28px,4vw,44px);box-shadow:10px 10px 0 ${M}}
.ism-feature-media{aspect-ratio:16/10;border-radius:2px;border:4px solid #FFF6E8;background:color-mix(in srgb,${I} 70%,#000);overflow:hidden}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature .ism-eyebrow{color:${M};font-weight:800;letter-spacing:.2em;font-size:.72rem}
.ism-feature .ism-eyebrow::before{content:"Pieza del taller · "}
.ism-feature h2{font-family:var(--font-display);font-weight:600;font-size:clamp(1.9rem,3.4vw,2.8rem);margin:8px 0;color:#FFF6E8}
.ism-feature p{color:rgba(255,246,232,.82)}
.ism-feature strong{display:block;font-family:var(--font-display);font-size:1.7rem;color:${M};margin:4px 0 16px}
.ism-feature .ism-btn{background:${M};color:var(--color-primary);box-shadow:4px 4px 0 #FFF6E8}
.ism-catalog .ism-sec-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:20px;text-align:center;margin-bottom:10px}
.ism-catalog .ism-sec-head::before,.ism-catalog .ism-sec-head::after{content:"";height:12px;background:${ZIG(T, 16)}}
.ism-catalog h2{font-family:var(--font-display);font-weight:600;font-size:clamp(2.2rem,4.6vw,3.8rem);letter-spacing:-.04em;margin:0}
.ism-catalog .ism-sec-head p{grid-column:1/-1;grid-row:2;margin:0 0 20px;color:var(--color-muted)}
.ism-grid{gap:30px 24px}
.ism-card{background:var(--color-surface);border:2px solid var(--color-primary);border-radius:2px;box-shadow:none;overflow:visible;transition:transform .2s ease}
.ism-card:hover{transform:translateY(-4px)}
.ism-card-media{position:relative;aspect-ratio:4/5;margin:8px 8px 0;border-radius:1px;background:${DIAM("rgba(58,33,24,.10)", 30)},color-mix(in srgb,${T} 22%,var(--color-surface));overflow:hidden}
.ism-card:nth-child(3n+2) .ism-card-media{background:${DIAM("rgba(58,33,24,.10)", 30)},color-mix(in srgb,${I} 22%,var(--color-surface))}
.ism-card:nth-child(3n) .ism-card-media{background:${DIAM("rgba(58,33,24,.10)", 30)},color-mix(in srgb,${M} 32%,var(--color-surface))}
.ism-card-body{padding:14px 16px 18px;gap:4px}
.ism-card-cat{font-size:.64rem;font-weight:800;letter-spacing:.18em;color:${T}}
.ism-card h3{font-family:var(--font-display);font-weight:600;font-size:1.25rem;margin:0}
.ism-card p{color:var(--color-muted);margin:0;font-size:.9rem}
.ism-card-foot{margin-top:8px}
.ism-card-foot strong{position:relative;display:inline-block;background:${M};color:var(--color-primary);padding:5px 12px 5px 24px;font-size:1rem;font-weight:800;clip-path:polygon(12px 0,100% 0,100% 100%,12px 100%,0 50%)}
.ism-card-foot strong::before{content:"";position:absolute;left:11px;top:50%;width:6px;height:6px;margin-top:-3px;border-radius:50%;background:var(--color-surface)}
.ism-btn-sm{background:transparent;color:var(--color-primary);border:2px solid var(--color-primary);border-radius:2px;box-shadow:none;padding:6px 12px}
.ism-btn-sm:hover{background:var(--color-primary);color:#FFF6E8}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)!important;gap:28px!important;align-items:stretch}
.ism-faq{background:var(--color-surface);border:2px solid var(--color-primary);border-radius:2px;padding:clamp(24px,3vw,40px)}
.ism-faq h2,.ism-contact h2{font-family:var(--font-display);font-weight:600;font-size:clamp(1.8rem,3.2vw,2.5rem);letter-spacing:-.03em}
.ism-faq-item{border-top:2px dotted var(--color-border)}
.ism-faq-item summary{font-weight:700}
.ism-faq-item summary::after{color:${T};font-weight:900}
.ism-contact{position:relative;background:${T};color:#FFF6E8;border:2px solid var(--color-primary);border-radius:2px;padding:46px clamp(24px,3vw,36px) clamp(24px,3vw,36px)}
.ism-contact::before{content:"";position:absolute;top:10px;left:10px;right:10px;height:12px;background:${ZIG(M, 16)}}
.ism-contact h2{color:#FFF6E8}
.ism-contact p{color:rgba(255,246,232,.85)}
.ism-contact .ism-btn{background:#FFF6E8;color:var(--color-primary)}
.ism-footer{position:relative;border-top:0;padding-top:40px}
.ism-footer::before{content:"";position:absolute;top:0;left:0;right:0;height:12px;background:${ZIG(I)}}
.ism-footer strong{font-family:var(--font-display);font-weight:700}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:44px 20px!important;gap:34px}
 .ism-hero h1{font-size:clamp(3rem,20cqi,5rem)}
 .ism-hero [data-node-id="hero_motto"]::before,.ism-hero [data-node-id="hero_motto"]::after{width:min(100%,240px)}
 [data-node-id="story_section"]::after{width:74px;height:74px;font-size:.54rem;top:12px;right:12px}
 [data-node-id="story_section"] h2{max-width:calc(100% - 80px)}
 .ism-feature{box-shadow:6px 6px 0 ${M}}
 .ism-catalog .ism-sec-head{grid-template-columns:1fr;gap:10px}
 .ism-catalog .ism-sec-head::before,.ism-catalog .ism-sec-head::after{display:none}
 .ism-catalog .ism-sec-head p{grid-row:auto}
 .ism-grid{gap:16px 12px}
 .ism-card h3{font-size:1.02rem}
 .ism-card p{display:none}
 .ism-card-foot{flex-direction:column;align-items:flex-start;gap:8px}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
}
`;
