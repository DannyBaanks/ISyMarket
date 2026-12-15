// Herbario · florería
// Pliego de herbario: flor dibujada sujeta con cinta, etiqueta de ejemplar, arcos de invernadero y etiqueta de florista.
const PETAL = "var(--color-accent)";
const LEAF = "var(--color-leaf,#6E9466)";
const STEM = "var(--color-primary)";
const TAPE = "rgba(255,251,240,.78)";
const dot = (rx: number, ry: number, x: number, y: number, c: string) => `radial-gradient(${rx}% ${ry}% at ${x}% ${y}%,${c} 0 96%,transparent)`;
const bar = (c: string, px: string, py: string, w: string, h: string) => `linear-gradient(${c},${c}) ${px} ${py}/${w} ${h} no-repeat`;
const FLOWER = [
  bar(TAPE, "50%", "66%", "16%", "4.5%"),
  bar(TAPE, "50%", "88%", "18%", "4.5%"),
  bar(TAPE, "77%", "80%", "12%", "4%"),
  dot(3, 3, 50, 30, "#8A5A1C"),
  dot(7, 7, 50, 30, "var(--color-accent-2,#E9B949)"),
  ...([[63, 30], [56.5, 41.3], [43.5, 41.3], [37, 30], [43.5, 18.7], [56.5, 18.7]] as [number, number][]).map(([x, y]) => dot(10, 10, x, y, PETAL)),
  dot(4, 3, 74, 56.5, LEAF),
  dot(6, 7.5, 74, 50, "color-mix(in srgb,var(--color-accent) 55%,#fff)"),
  dot(11, 4.2, 39, 62, LEAF),
  dot(11, 4.2, 61, 72, LEAF),
  dot(7, 3, 81, 76, LEAF),
  bar(STEM, "50%", "83%", "1.4%", "52%"),
  bar(STEM, "74.3%", "89%", "1.2%", "36%"),
].join(",");
const SPRIG = [
  `radial-gradient(circle at 96% 50%,var(--color-accent) 0 6px,transparent 7px)`,
  ...[[20, 34], [34, 66], [50, 34], [66, 66], [80, 34]].map(([x, y]) => `radial-gradient(9px 4px at ${x}% ${y}%,${LEAF} 0 96%,transparent)`),
  bar(STEM, "0", "50%", "96%", "1.5px"),
].join(",");
export const herbario = `
body{background:radial-gradient(70vmax 50vmax at 100% 0,color-mix(in srgb,var(--color-accent) 7%,transparent),transparent 70%),var(--color-bg)}
.ism-header{border-bottom:1px solid var(--color-border);padding:18px 0}
.ism-brand{font-family:var(--font-display);font-style:italic;font-weight:600;font-size:1.45rem;letter-spacing:-.02em}
.ism-logo-mark{background:var(--color-accent);color:#fff;border-radius:50% 50% 50% 4px;font-family:var(--font-display);font-style:italic}
.ism-nav a{font-weight:600}
.ism-nav a.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;padding:10px 20px}
.ism-hero{position:relative;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:clamp(28px,5vw,72px);align-items:center;min-height:580px;padding:clamp(36px,5vw,64px) 0!important}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{display:inline-flex;align-items:center;gap:10px;color:var(--color-accent);font-weight:700;letter-spacing:.2em;font-size:.72rem}
.ism-hero .ism-eyebrow::before{content:"";width:28px;height:1px;background:currentColor}
.ism-hero h1{font-family:var(--font-display);font-weight:400;font-size:clamp(3.4rem,20cqi,8.2rem);line-height:.88;letter-spacing:-.05em;margin:18px 0 0;color:var(--color-primary)}
.ism-hero h1::first-letter{font-style:italic;color:var(--color-accent)}
.ism-hero .ism-lead{font-family:var(--font-display);font-style:italic;font-size:1.25rem;color:var(--color-muted);margin-top:22px}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;padding:13px 26px;font-weight:700;transition:background .2s ease,transform .2s ease}
.ism-btn:hover{background:var(--color-accent);transform:translateY(-2px)}
.ism-btn-ghost{background:transparent;color:var(--color-primary);border:1px solid var(--color-primary);border-radius:999px}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:0;background:var(--color-surface);border:1px solid var(--color-border);border-radius:2px;padding:clamp(18px,2.4vw,28px);box-shadow:0 30px 50px -30px rgba(38,59,44,.45);transform:rotate(1.2deg)}
.ism-hero [data-node-id="hero_motto"]::before{content:"";width:min(100%,380px);aspect-ratio:1;margin:0 auto;background:${FLOWER};transform-origin:50% 92%;animation:ismSway 7s ease-in-out infinite alternate}
@keyframes ismSway{from{transform:rotate(-1.5deg)}to{transform:rotate(1.5deg)}}
.ism-hero [data-node-id="hero_motto"] h2{align-self:flex-end;margin:-4px 0 0;max-width:250px;padding:12px 16px;border:1px solid var(--color-primary);background:var(--color-bg);color:var(--color-primary);font-family:var(--font-display);font-style:italic;font-weight:500;font-size:clamp(1.05rem,1.6vw,1.3rem);line-height:1.2}
.ism-hero [data-node-id="hero_motto"] h2::before{content:"Ejemplar N.º 09 · Temporada";display:block;margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid var(--color-border);font-family:var(--font-body);font-style:normal;font-size:.62rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--color-accent)}
[data-node-id="benefits_strip"]{gap:20px!important;counter-reset:hb}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:hb;background:var(--color-surface);border:1px solid var(--color-border);border-radius:140px 140px 10px 10px;padding:44px 26px 26px;text-align:center}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:counter(hb,upper-roman);display:block;margin-bottom:6px;font-family:var(--font-display);font-style:italic;font-size:1.6rem;color:var(--color-accent)}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:500;font-size:1.3rem;margin:0 0 6px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.92rem}
.ism-catalog .ism-sec-head{display:flex;align-items:end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:28px;padding-bottom:18px;border-bottom:1px solid var(--color-border)}
.ism-catalog h2{font-family:var(--font-display);font-weight:400;font-size:clamp(2.3rem,5vw,4.2rem);letter-spacing:-.04em;line-height:.95;margin:0}
.ism-catalog .ism-sec-head p{margin:0;font-family:var(--font-display);font-style:italic;color:var(--color-muted)}
.ism-grid{gap:28px;counter-reset:ej}
.ism-card{counter-increment:ej;background:transparent;border:0;border-radius:0;box-shadow:none;overflow:visible}
.ism-card-media{position:relative;aspect-ratio:4/5;border-radius:999px 999px 6px 6px;background:color-mix(in srgb,var(--color-accent) 14%,var(--color-surface));overflow:hidden;transition:border-radius .4s ease}
.ism-card:nth-child(3n+2) .ism-card-media{background:color-mix(in srgb,var(--color-accent-2,#E9B949) 24%,var(--color-surface))}
.ism-card:nth-child(3n) .ism-card-media{background:color-mix(in srgb,var(--color-leaf,#6E9466) 24%,var(--color-surface))}
.ism-card:hover .ism-card-media{border-radius:40px 40px 6px 6px}
.ism-card-media::after{content:"N.º " counter(ej,decimal-leading-zero);position:absolute;left:50%;top:16px;transform:translateX(-50%);background:var(--color-surface);border:1px solid var(--color-primary);padding:3px 10px;font-size:.66rem;font-weight:700;letter-spacing:.14em;color:var(--color-primary)}
.ism-card-body{padding:16px 4px 0;gap:4px;text-align:center;align-items:center}
.ism-card-cat{font-size:.66rem;letter-spacing:.18em;color:var(--color-accent);font-weight:700}
.ism-card h3{font-family:var(--font-display);font-weight:500;font-size:1.35rem;margin:0}
.ism-card p{color:var(--color-muted);font-size:.86rem;margin:0}
.ism-card-foot{justify-content:center;gap:16px;width:100%}
.ism-card-foot strong{font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.25rem;color:var(--color-accent)}
.ism-btn-sm{background:transparent;color:var(--color-primary);border:1px solid var(--color-primary);border-radius:999px;padding:7px 16px}
.ism-btn-sm:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-feature{position:relative;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:clamp(24px,4vw,64px);align-items:center;background:var(--color-primary);color:var(--color-bg);border:0;border-radius:0;padding:clamp(40px,6vw,80px) 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-feature-media{aspect-ratio:4/5;max-width:420px;width:100%;justify-self:center;border-radius:999px 999px 8px 8px;background:color-mix(in srgb,var(--color-bg) 14%,var(--color-primary));border:1px solid color-mix(in srgb,var(--color-bg) 30%,transparent);overflow:hidden}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature .ism-eyebrow{color:var(--color-accent-2,#E9B949);letter-spacing:.2em;font-weight:700;font-size:.72rem}
.ism-feature .ism-eyebrow::before{content:"Ramo de la semana · "}
.ism-feature h2{font-family:var(--font-display);font-weight:400;font-size:clamp(2.4rem,5vw,4.4rem);line-height:.95;letter-spacing:-.04em;margin:12px 0;color:var(--color-bg)}
.ism-feature p{color:color-mix(in srgb,var(--color-bg) 75%,transparent)}
.ism-feature strong{display:block;font-family:var(--font-display);font-style:italic;font-weight:400;font-size:2rem;margin:6px 0 20px;color:var(--color-bg)}
.ism-feature .ism-btn{background:var(--color-accent-2,#E9B949);color:var(--color-primary)}
.ism-feature .ism-btn:hover{background:var(--color-bg)}
[data-node-id="story_section"]{text-align:center;background:transparent;border:0;border-radius:0;padding:clamp(36px,6vw,72px) 0}
[data-node-id="story_section"]::before{content:"";display:block;width:220px;height:36px;margin:0 auto 26px;background:${SPRIG}}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(2.4rem,5.6vw,4.6rem);letter-spacing:-.04em;line-height:1;margin:0 auto 22px;max-width:14ch}
[data-node-id="story_section"] p{font-size:1.15rem;line-height:1.65;color:var(--color-muted);max-width:46ch;margin:0 auto}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:28px!important;align-items:stretch}
.ism-faq{background:var(--color-surface);border:1px solid var(--color-border);border-radius:20px;padding:clamp(24px,3vw,40px)}
.ism-faq h2,.ism-contact h2{font-family:var(--font-display);font-weight:400;font-size:clamp(1.9rem,3.2vw,2.6rem);letter-spacing:-.03em}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{font-weight:600}
.ism-faq-item summary::after{color:var(--color-accent);font-family:var(--font-display)}
.ism-contact{position:relative;background:radial-gradient(circle at 34px 34px,var(--color-bg) 0 9px,color-mix(in srgb,#fff 60%,transparent) 9px 11px,transparent 12px),var(--color-accent);color:#FFF6F2;border:0;border-radius:10px 40px 10px 10px;padding:76px clamp(24px,3vw,36px) clamp(24px,3vw,36px)}
.ism-contact::before{content:"";position:absolute;top:34px;left:44px;width:80px;height:1.5px;background:color-mix(in srgb,#fff 70%,transparent);transform-origin:0 50%;transform:rotate(-20deg)}
.ism-contact h2{color:#fff}
.ism-contact p{color:color-mix(in srgb,#fff 85%,transparent)}
.ism-contact .ism-btn{background:var(--color-bg);color:var(--color-primary)}
.ism-contact .ism-btn:hover{background:var(--color-accent-2,#E9B949)}
.ism-footer{border-top:1px solid var(--color-border);padding-top:32px}
.ism-footer strong{font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.15rem}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:28px 0 12px!important;gap:30px}
 .ism-hero h1{font-size:clamp(3.4rem,24cqi,6rem)}
 .ism-hero [data-node-id="hero_motto"]{transform:none}
 [data-node-id="benefits_strip"]>.ism-text-block{border-radius:120px 120px 10px 10px}
 .ism-grid{gap:24px 14px}
 .ism-card h3{font-size:1.1rem}
 .ism-card-foot{flex-direction:column;gap:8px}
 .ism-feature{grid-template-columns:minmax(0,1fr);padding:40px 4px}
 .ism-feature-media{max-width:280px}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
}
`;
