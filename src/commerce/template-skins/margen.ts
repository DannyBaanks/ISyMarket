// Margen · librería
// Libro abierto con cinta de lectura, estante de lomos, portadas como tarjetas y ficha de préstamo.
const L = (c: string, x: number, y: number, w: number, h: number) => {
  const W = 300, H = 212;
  const px = w >= W ? 0 : (x / (W - w)) * 100;
  const py = h >= H ? 0 : (y / (H - h)) * 100;
  return `linear-gradient(${c},${c}) ${px.toFixed(2)}% ${py.toFixed(2)}%/${((w / W) * 100).toFixed(2)}% ${((h / H) * 100).toFixed(2)}% no-repeat`;
};
const SPINES: [number, number, number, string][] = [
  [0, 34, 186, "#2E4A7D"], [36, 26, 156, "#B23A2B"], [64, 40, 198, "#1E2132"], [106, 30, 168, "#C9A24A"], [138, 22, 148, "#6B7F5E"],
  [162, 38, 192, "#7A3B4F"], [202, 28, 174, "#2E4A7D"], [232, 34, 158, "#BFAF8C"], [268, 30, 184, "#B23A2B"],
];
const SHELF = [
  L("#8B6B47", 0, 200, 300, 12),
  ...SPINES.filter((_, i) => i % 2 === 0).flatMap(([x, w, h]) => [L("rgba(251,247,236,.85)", x + 5, 200 - h + 22, w - 10, 3), L("rgba(251,247,236,.85)", x + 5, 200 - h + 30, w - 10, 1.5)]),
  ...SPINES.filter((_, i) => i % 2 === 1).map(([x, w, h]) => L("rgba(201,162,74,.9)", x + 4, 200 - h + 16, w - 8, 14)),
  ...SPINES.map(([x, w, h, c]) => L(c, x, 200 - h, w, h)),
].join(",");
export const margen = `
body{background:var(--color-bg)}
.ism-header{border-bottom:3px double var(--color-primary);padding:18px 0}
.ism-brand{font-family:var(--font-display);font-weight:600;font-size:1.5rem;letter-spacing:-.01em}
.ism-logo-mark{background:var(--color-primary);color:var(--color-bg);border-radius:2px;font-family:var(--font-display);font-style:italic}
.ism-nav a{font-family:var(--font-display);font-style:italic;font-size:1.05rem}
.ism-nav a.ism-btn{background:var(--color-accent);color:#fff;font-family:var(--font-body);font-style:normal;border-radius:2px;padding:10px 18px}
.ism-hero{position:relative;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0;align-items:stretch;margin-top:30px;background:var(--color-surface);border-radius:3px;box-shadow:0 1px 0 var(--color-border),0 3px 0 -1px var(--color-surface),0 4px 0 -1px var(--color-border),0 6px 0 -2px var(--color-surface),0 7px 0 -2px var(--color-border),0 34px 50px -30px rgba(30,33,50,.5);padding:0!important;min-height:560px;isolation:isolate}
.ism-hero::before{content:"";position:absolute;inset:0 calc(50% - 40px);background:linear-gradient(90deg,transparent,rgba(30,33,50,.12) 45%,rgba(30,33,50,.22) 50%,rgba(30,33,50,.12) 55%,transparent);pointer-events:none;z-index:1}
.ism-hero::after{content:"";position:absolute;top:-10px;left:calc(50% + 22px);width:22px;height:150px;background:var(--color-accent);clip-path:polygon(0 0,100% 0,100% 100%,50% 86%,0 100%);z-index:2;box-shadow:inset -4px 0 0 rgba(0,0,0,.12)}
.ism-hero-copy{position:relative;container-type:inline-size;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:clamp(36px,5vw,64px) clamp(28px,4vw,56px) 64px}
.ism-hero-copy::after{content:"— 11 —";position:absolute;bottom:22px;left:0;right:0;text-align:center;font-family:var(--font-display);font-style:italic;font-size:.85rem;color:var(--color-muted)}
.ism-hero .ism-eyebrow{font-family:var(--font-display);font-style:italic;font-size:1rem;letter-spacing:0;text-transform:none;color:var(--color-accent)}
.ism-hero .ism-eyebrow::before{content:"Cap. I · "}
.ism-hero h1{font-family:var(--font-display);font-weight:500;font-size:clamp(3rem,15cqi,6.4rem);line-height:.92;letter-spacing:-.035em;margin:14px 0 22px;color:var(--color-primary)}
.ism-hero .ism-lead{font-family:var(--font-display);font-size:1.15rem;line-height:1.6;color:var(--color-primary);text-align:justify;hyphens:auto}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:2px;padding:12px 22px;font-weight:700;transition:background .2s ease}
.ism-btn:hover{background:var(--color-accent)}
.ism-btn-ghost{background:transparent;color:var(--color-primary);border:1px solid var(--color-primary)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;justify-content:center;gap:28px;padding:clamp(36px,5vw,64px) clamp(28px,4vw,56px) 64px}
.ism-hero [data-node-id="hero_motto"]::before{content:"";width:100%;max-width:380px;aspect-ratio:300/212;margin:0 auto;background:${SHELF}}
.ism-hero [data-node-id="hero_motto"]::after{content:"— 12 —";position:absolute;bottom:22px;left:0;right:0;text-align:center;font-family:var(--font-display);font-style:italic;font-size:.85rem;color:var(--color-muted)}
.ism-hero [data-node-id="hero_motto"] h2{position:relative;margin:0 auto;max-width:18ch;text-align:center;font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(1.5rem,2.6vw,2.2rem);line-height:1.15;color:var(--color-primary)}
.ism-hero [data-node-id="hero_motto"] h2::before{content:"“";display:block;height:.55em;font-size:2.6em;line-height:1;color:var(--color-accent)}
[data-node-id="benefits_strip"]{gap:clamp(18px,3vw,40px)!important;counter-reset:cap}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:cap;border-top:2px solid var(--color-primary);padding:16px 0 0;background:transparent}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"CAPÍTULO " counter(cap,upper-roman);display:block;font-size:.66rem;font-weight:700;letter-spacing:.2em;color:var(--color-accent);margin-bottom:8px}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:500;font-size:1.35rem;margin:0 0 6px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted)}
.ism-catalog .ism-sec-head{display:flex;align-items:baseline;gap:18px;margin-bottom:30px}
.ism-catalog h2{flex:none;font-family:var(--font-display);font-weight:500;font-size:clamp(2.2rem,4.6vw,3.8rem);letter-spacing:-.03em;margin:0}
.ism-catalog h2::before{content:"§ ";color:var(--color-accent);font-style:italic}
.ism-catalog .ism-sec-head p{flex:1;display:flex;align-items:baseline;gap:10px;margin:0;font-family:var(--font-display);font-style:italic;color:var(--color-muted)}
.ism-catalog .ism-sec-head p::before{content:"";flex:1;min-width:30px;border-bottom:2px dotted var(--color-border)}
.ism-grid{gap:34px 28px}
.ism-card{background:transparent;border:0;box-shadow:none;border-radius:0;overflow:visible}
.ism-card-media{position:relative;aspect-ratio:2/3;border-radius:2px 6px 6px 2px;background:var(--color-accent-2);box-shadow:inset 10px 0 0 rgba(0,0,0,.16),inset 12px 0 0 rgba(255,255,255,.12),0 18px 26px -18px rgba(30,33,50,.6);overflow:hidden;transition:transform .3s ease}
.ism-card:nth-child(4n+2) .ism-card-media{background:var(--color-accent)}
.ism-card:nth-child(4n+3) .ism-card-media{background:var(--color-primary)}
.ism-card:nth-child(4n) .ism-card-media{background:var(--color-gold,#C9A24A)}
.ism-card-media::after{content:"";position:absolute;inset:8% 12% auto 18%;height:20%;border-top:1px solid rgba(255,255,255,.55);border-bottom:1px solid rgba(255,255,255,.55);pointer-events:none}
.ism-card-media img{mix-blend-mode:multiply}
.ism-card:hover .ism-card-media{transform:translateY(-6px) rotate(-1deg)}
.ism-card-body{padding:16px 2px 0;gap:4px}
.ism-card-cat{font-size:.66rem;letter-spacing:.18em;color:var(--color-accent);font-weight:700}
.ism-card h3{font-family:var(--font-display);font-weight:500;font-size:1.3rem;line-height:1.15;margin:0}
.ism-card p{font-family:var(--font-display);font-style:italic;color:var(--color-muted);margin:0}
.ism-card-foot{border-top:1px solid var(--color-border);padding-top:10px;margin-top:8px}
.ism-card-foot strong{font-family:var(--font-display);font-weight:600;font-size:1.2rem}
.ism-btn-sm{background:transparent;color:var(--color-accent);border:0;padding:0;font-weight:700;text-decoration:underline;text-underline-offset:4px}
[data-node-id="story_section"]{position:relative;max-width:760px;margin-inline:auto;background:var(--color-surface);border:1px solid var(--color-border);border-radius:2px;padding:clamp(36px,6vw,72px) clamp(28px,6vw,80px) 70px;box-shadow:6px 6px 0 -1px var(--color-surface),6px 6px 0 0 var(--color-border)}
[data-node-id="story_section"]::after{content:"— 37 —";position:absolute;bottom:24px;left:0;right:0;text-align:center;font-family:var(--font-display);font-style:italic;font-size:.85rem;color:var(--color-muted)}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-weight:500;font-style:italic;font-size:clamp(2rem,4vw,3rem);text-align:center;margin:0 0 24px}
[data-node-id="story_section"] p{font-family:var(--font-display);font-size:1.15rem;line-height:1.7;text-align:justify;hyphens:auto;color:var(--color-primary)}
[data-node-id="story_section"] p::first-letter{float:left;font-size:3.8em;line-height:.8;padding:6px 10px 0 0;color:var(--color-accent);font-weight:600}
.ism-feature{grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:clamp(28px,5vw,72px);align-items:center;background:transparent;border:0;border-top:3px double var(--color-primary);border-bottom:3px double var(--color-primary);border-radius:0;padding:clamp(36px,5vw,64px) 0}
.ism-feature-media{position:relative;justify-self:center;width:100%;max-width:330px;aspect-ratio:2/3;background:var(--color-accent);border-radius:2px 8px 8px 2px;box-shadow:inset 12px 0 0 rgba(0,0,0,.18),22px 26px 0 -8px var(--color-gold,#C9A24A);transform:rotate(-4deg);overflow:visible}
.ism-feature-media img{width:100%;height:100%;object-fit:cover;mix-blend-mode:multiply;border-radius:inherit}
.ism-feature-media::after{content:"Nos encantó";position:absolute;top:-18px;right:-22px;display:grid;place-items:center;width:96px;height:96px;border-radius:50%;background:var(--color-gold,#C9A24A);color:var(--color-primary);font-family:var(--font-display);font-style:italic;font-weight:600;text-align:center;line-height:1.05;transform:rotate(14deg);box-shadow:0 0 0 4px var(--color-bg),0 0 0 5px var(--color-gold,#C9A24A)}
.ism-feature .ism-eyebrow{font-family:var(--font-display);font-style:italic;text-transform:none;letter-spacing:0;font-size:1rem;color:var(--color-accent)}
.ism-feature .ism-eyebrow::before{content:"Recomendación del librero · "}
.ism-feature h2{font-family:var(--font-display);font-weight:500;font-size:clamp(2.2rem,4.6vw,3.8rem);line-height:1;letter-spacing:-.03em;margin:12px 0}
.ism-feature strong{display:block;font-family:var(--font-display);font-size:1.6rem;margin:8px 0 18px}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)!important;gap:32px!important;align-items:start}
.ism-contact{position:relative;background:linear-gradient(90deg,transparent 44px,rgba(178,58,43,.45) 44px 46px,transparent 46px),repeating-linear-gradient(180deg,transparent 0 31px,rgba(46,74,125,.22) 31px 32px),#FFFDF6;border:1px solid var(--color-border);border-radius:2px;padding:64px 28px 28px 66px;box-shadow:0 18px 30px -22px rgba(30,33,50,.5);transform:rotate(-1deg)}
.ism-contact::before{content:"FICHA DE PRÉSTAMO";position:absolute;top:20px;left:66px;right:28px;padding-bottom:8px;border-bottom:2px solid var(--color-primary);font-size:.68rem;font-weight:700;letter-spacing:.22em;color:var(--color-primary)}
.ism-contact h2{font-family:var(--font-display);font-weight:500;font-size:clamp(1.7rem,3vw,2.3rem);line-height:32px;margin:0 0 0}
.ism-contact p{line-height:32px;margin:0 0 32px}
.ism-faq h2{font-family:var(--font-display);font-weight:500;font-size:clamp(1.9rem,3.4vw,2.6rem)}
.ism-faq-item{border-top:1px dotted var(--color-primary)}
.ism-faq-item summary{font-family:var(--font-display);font-size:1.15rem}
.ism-faq-item summary::after{color:var(--color-accent)}
.ism-footer{border-top:3px double var(--color-primary);padding-top:30px;text-align:center}
.ism-footer::before{content:"Fin";display:block;margin-bottom:14px;font-family:var(--font-display);font-style:italic;font-size:1.6rem;color:var(--color-accent)}
.ism-footer strong{font-family:var(--font-display);font-weight:600}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{grid-template-columns:minmax(0,1fr);min-height:0;margin-top:18px}
 .ism-hero::before{display:none}
 .ism-hero::after{left:auto;right:24px;height:110px}
 .ism-hero-copy{padding:34px 24px 56px}
 .ism-hero [data-node-id="hero_motto"]{border-top:1px dashed var(--color-border);padding:32px 24px 56px}
 .ism-catalog .ism-sec-head{flex-direction:column;align-items:flex-start;gap:6px}
 .ism-catalog .ism-sec-head p::before{display:none}
 .ism-grid{gap:26px 16px}
 .ism-card h3{font-size:1.05rem}
 .ism-card-foot{flex-direction:column;align-items:flex-start;gap:6px}
 [data-node-id="story_section"]{box-shadow:none;padding:36px 22px 64px}
 .ism-feature{grid-template-columns:minmax(0,1fr)}
 .ism-feature-media{max-width:220px;transform:rotate(-3deg)}
 .ism-feature-media::after{right:-10px;width:80px;height:80px;font-size:.85rem}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
 .ism-contact{transform:none;padding-left:56px}
 .ism-contact::before{left:56px}
}
`;
