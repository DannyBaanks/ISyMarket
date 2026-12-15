// Habitar · muebles e interiorismo
// Plano de arquitecto: cuadrícula de dibujo, cotas, un plano de sala y piezas numeradas.
export const habitar = `
.ism-header{background:var(--color-bg);border:0;border-bottom:1px solid var(--color-primary);padding:14px 0}
.ism-brand{font-weight:300;letter-spacing:.4em;text-transform:uppercase;font-size:1.02rem}
.ism-logo-mark{background:transparent;color:var(--color-primary);border:1px solid var(--color-primary);border-radius:0;font-weight:400;letter-spacing:0}
.ism-nav a{font-size:.76rem;letter-spacing:.14em;text-transform:uppercase}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-nav a.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:0;padding:10px 18px;font-weight:500}
.ism-hero{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:center;gap:clamp(28px,5vw,80px);min-height:580px;padding:clamp(40px,5vw,72px);border:1px solid var(--color-primary);border-radius:0;background:linear-gradient(color-mix(in srgb,var(--color-border) 55%,transparent) 1px,transparent 1px) 0 0/40px 40px,linear-gradient(90deg,color-mix(in srgb,var(--color-border) 55%,transparent) 1px,transparent 1px) 0 0/40px 40px,var(--color-surface)}
.ism-hero::before{content:"A";position:absolute;top:0;left:0;width:40px;height:40px;display:grid;place-items:center;background:var(--color-primary);color:var(--color-bg);font-size:.8rem;font-weight:600}
.ism-hero::after{content:"Plano 01 · Esc 1:50";position:absolute;right:18px;bottom:12px;font-size:.64rem;letter-spacing:.22em;text-transform:uppercase;color:var(--color-muted)}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{font-size:.72rem;letter-spacing:.26em;color:var(--color-accent);font-weight:600}
.ism-hero h1{width:fit-content;max-width:100%;font-weight:200;font-size:clamp(3.4rem,21cqi,9rem);line-height:.88;letter-spacing:-.06em;margin:18px 0 0;color:var(--color-primary);overflow-wrap:normal}
.ism-hero h1::after{content:"";display:block;height:12px;margin-top:16px;background:linear-gradient(var(--color-accent),var(--color-accent)) 0 50%/100% 1px no-repeat,linear-gradient(var(--color-accent),var(--color-accent)) 0 0/1px 100% no-repeat,linear-gradient(var(--color-accent),var(--color-accent)) 100% 0/1px 100% no-repeat}
.ism-hero .ism-lead{font-family:var(--font-accent);font-style:italic;font-size:1.2rem;color:var(--color-muted);max-width:36ch;margin-top:18px}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:0;font-weight:500;letter-spacing:.12em;text-transform:uppercase;font-size:.76rem;padding:14px 26px}
.ism-btn:hover{background:var(--color-accent)}
.ism-btn-ghost{border:1px solid var(--color-primary);border-radius:0;color:var(--color-primary);letter-spacing:.12em;text-transform:uppercase;font-size:.76rem}
.ism-btn-ghost:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;gap:18px;padding:30px 0 0;background:transparent;border:0}
.ism-hero [data-node-id="hero_motto"]::before{content:"";box-sizing:border-box;width:min(100%,380px);aspect-ratio:5/4;border:6px solid var(--color-primary);background:radial-gradient(circle at 50% 44%,var(--color-accent) 0 30px,transparent 31px),radial-gradient(circle at 50% 44%,transparent 0 56px,var(--color-primary) 56px 57.5px,transparent 58.5px),radial-gradient(circle at 0 0,transparent 0 52px,var(--color-primary) 52px 53.5px,transparent 54.5px) 26px 0/56px 56px no-repeat,linear-gradient(var(--color-primary),var(--color-primary)) 26px 0/2px 54px no-repeat,linear-gradient(var(--color-olive,#7A7A55),var(--color-olive,#7A7A55)) 50% calc(100% - 16px)/48% 17% no-repeat,radial-gradient(circle,var(--color-olive,#7A7A55) 0 12px,transparent 13px) calc(100% - 12px) 12px/36px 36px no-repeat,linear-gradient(var(--color-muted),var(--color-muted)) 12px calc(100% - 12px)/14% 40% no-repeat,var(--color-bg)}
.ism-hero [data-node-id="hero_motto"]::after{content:"← 4.20 m →";position:absolute;top:0;left:0;right:0;text-align:center;font-size:.7rem;letter-spacing:.2em;color:var(--color-accent);font-weight:600}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-accent);font-style:italic;font-weight:400;font-size:clamp(1.3rem,2.2vw,1.8rem);letter-spacing:-.01em;text-align:center;margin:0}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:0!important;border:1px solid var(--color-primary)}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:hab;background:transparent;border:0;border-radius:0;padding:22px 26px}
[data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:1px solid var(--color-primary)}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:counter(hab,decimal-leading-zero) " —";display:block;font-size:.72rem;letter-spacing:.2em;color:var(--color-accent);font-weight:600;margin-bottom:10px}
[data-node-id="benefits_strip"] h2{font-weight:500;font-size:1.15rem;letter-spacing:-.01em;margin:0 0 4px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.92rem}
.ism-catalog .ism-sec-head{border-bottom:1px solid var(--color-primary);padding-bottom:16px;margin-bottom:26px}
.ism-catalog h2{font-weight:200;font-size:clamp(2.4rem,5vw,4.4rem);letter-spacing:-.05em;line-height:.95;margin:0}
.ism-catalog .ism-sec-head p{font-family:var(--font-accent);font-style:italic;color:var(--color-muted)}
.ism-grid{gap:clamp(18px,3vw,36px)}
.ism-card{counter-increment:pieza;background:transparent;border:0;border-radius:0}
.ism-card:hover{transform:none}
.ism-card-media{aspect-ratio:1;background:var(--color-surface);transition:background-color .3s ease}
.ism-card:hover .ism-card-media{background:#E4DACB}
.ism-card-body{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 14px;padding:28px 0 0}
.ism-card-body::before{content:"";position:absolute;left:0;right:0;top:9px;height:9px;background:linear-gradient(var(--color-muted),var(--color-muted)) 0 50%/100% 1px no-repeat,linear-gradient(var(--color-muted),var(--color-muted)) 0 0/1px 100% no-repeat,linear-gradient(var(--color-muted),var(--color-muted)) 100% 0/1px 100% no-repeat}
.ism-card-cat{grid-column:1/-1;font-size:.68rem;letter-spacing:.2em;color:var(--color-accent);font-weight:600}
.ism-card-cat::before{content:"Nº " counter(pieza,decimal-leading-zero) " · "}
.ism-card h3{font-weight:500;font-size:1.25rem;letter-spacing:-.02em;margin:0}
.ism-card p{grid-column:1/-1;margin:0;color:var(--color-muted);font-size:.88rem}
.ism-card .ism-var-list{grid-column:1/-1}
.ism-card-foot{display:contents}
.ism-card-foot strong{grid-row:2;grid-column:2;font-family:var(--font-accent);font-style:italic;font-weight:500;font-size:1.25rem;white-space:nowrap}
.ism-btn-sm{grid-column:1/-1;justify-self:start;margin-top:10px;background:transparent;color:var(--color-primary);border:1px solid var(--color-primary);border-radius:0;padding:6px 16px;font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;font-weight:600}
.ism-btn-sm:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-feature{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:clamp(28px,5vw,80px);align-items:center;background:var(--color-primary);color:var(--color-bg);border:0;border-radius:0;padding:clamp(48px,7vw,96px) 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-feature-media{aspect-ratio:4/3;background:var(--color-surface)}
.ism-feature .ism-eyebrow{color:#E7B795;letter-spacing:.26em;font-size:.72rem;font-weight:600}
.ism-feature h2{color:var(--color-bg);font-weight:200;font-size:clamp(2.4rem,4.6vw,4rem);letter-spacing:-.05em;line-height:.95;margin:14px 0}
.ism-feature p{color:var(--color-bg);opacity:.75;max-width:40ch}
.ism-feature strong{display:block;font-family:var(--font-accent);font-style:italic;font-weight:400;font-size:1.7rem;margin:16px 0 20px}
.ism-feature .ism-btn{background:var(--color-bg);color:var(--color-primary)}
.ism-feature .ism-btn:hover{background:var(--color-accent);color:#fff}
[data-node-id="story_section"]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,5vw,80px);align-items:start;background:transparent;border:0;border-top:1px solid var(--color-primary);border-radius:0;padding:28px 0 0}
[data-node-id="story_section"] h2{font-weight:200;font-size:clamp(2.4rem,5vw,4.4rem);letter-spacing:-.05em;line-height:.95;margin:0}
[data-node-id="story_section"] p{font-family:var(--font-accent);font-style:italic;font-size:1.3rem;line-height:1.55;margin:0;max-width:40ch}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:clamp(24px,5vw,72px)!important;align-items:start}
.ism-faq{background:transparent;border:0;border-top:1px solid var(--color-primary);border-radius:0;padding:22px 0 0}
.ism-faq h2,.ism-contact h2{font-weight:300;font-size:clamp(1.8rem,3vw,2.4rem);letter-spacing:-.04em}
.ism-faq-item summary::after{color:var(--color-accent)}
.ism-contact{position:relative;background:var(--color-surface);border:1px solid var(--color-primary);border-radius:0;padding:clamp(28px,3.5vw,40px)}
.ism-contact::before{content:"B";position:absolute;top:0;right:0;width:32px;height:32px;display:grid;place-items:center;background:var(--color-primary);color:var(--color-bg);font-size:.75rem;font-weight:600}
.ism-footer{border-top:1px solid var(--color-primary);padding:40px 0}
.ism-footer strong{font-weight:300;letter-spacing:.12em;text-transform:uppercase;font-size:.95rem}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-brand{letter-spacing:.26em}
 .ism-hero{min-height:0;padding:56px 22px 44px!important;gap:36px}
 .ism-hero h1{font-size:clamp(3rem,24cqi,6rem)}
 .ism-hero [data-node-id="hero_motto"]::before{width:min(100%,290px)}
 [data-node-id="benefits_strip"]>.ism-text-block{padding:18px 20px}
 [data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:0;border-top:1px solid var(--color-primary)}
 .ism-feature{grid-template-columns:minmax(0,1fr);padding:44px 0}
 [data-node-id="story_section"]{grid-template-columns:minmax(0,1fr)}
 .ism-card h3{font-size:1.05rem}
 .ism-card-body{grid-template-columns:minmax(0,1fr)}
 .ism-card-foot strong{grid-row:auto;grid-column:1;font-size:1.1rem}
 .ism-btn-sm{padding:6px 10px;letter-spacing:.1em}
}
`;
