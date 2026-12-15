// Circuito · electrónica
// Consola oscura: rejilla de puntos, un chip dibujado con sus pistas, luces de estado y fichas técnicas.
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace`;
export const circuito = `
body{background:var(--color-bg);color:var(--color-text)}
.ism-header{border-bottom:1px solid var(--color-border);padding:14px 0}
.ism-brand{color:var(--color-primary);font-weight:800;letter-spacing:-.02em;font-size:1.15rem}
.ism-logo-mark{background:transparent;color:var(--color-accent);border:1px solid var(--color-accent);border-radius:6px;box-shadow:0 0 14px color-mix(in srgb,var(--color-accent) 35%,transparent)}
.ism-brand::after{content:"";width:7px;height:7px;border-radius:50%;background:var(--color-accent);box-shadow:0 0 10px var(--color-accent);animation:ismLed 2.4s ease-in-out infinite}
@keyframes ismLed{0%,100%{opacity:1}50%{opacity:.35}}
.ism-nav a{color:var(--color-muted);font-family:${MONO};font-size:.78rem;letter-spacing:.04em}
.ism-nav a:hover{color:var(--color-primary)}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-nav a.ism-btn{background:var(--color-accent);color:var(--color-bg);border-radius:6px;font-family:${MONO};font-weight:700}
.ism-hero{position:relative;overflow:hidden;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:clamp(28px,5vw,72px);min-height:560px;padding:clamp(40px,5vw,72px);border:1px solid var(--color-border);border-radius:14px;background:radial-gradient(circle,color-mix(in srgb,var(--color-muted) 45%,transparent) 1px,transparent 1.5px) 0 0/22px 22px,radial-gradient(ellipse at 80% 40%,color-mix(in srgb,var(--color-accent-2,#4C8DFF) 22%,transparent),transparent 60%),var(--color-surface)}
.ism-hero::before{content:"● ● ●";position:absolute;top:0;left:0;right:0;height:34px;padding:0 16px;display:flex;align-items:center;font-size:.6rem;letter-spacing:.3em;color:var(--color-muted);border-bottom:1px solid var(--color-border);background:color-mix(in srgb,var(--color-bg) 70%,transparent)}
.ism-hero::after{content:"SYS OK · 5V · 60 Hz";position:absolute;right:18px;bottom:14px;font-family:${MONO};font-size:.66rem;letter-spacing:.14em;color:var(--color-accent)}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{font-family:${MONO};font-size:.76rem;letter-spacing:.1em;color:var(--color-accent);font-weight:500}
.ism-hero .ism-eyebrow::before{content:"> "}
.ism-hero .ism-eyebrow::after{content:"_";animation:ismCaret 1s steps(1) infinite}
@keyframes ismCaret{50%{opacity:0}}
.ism-hero h1{width:fit-content;max-width:100%;font-weight:800;font-size:clamp(3rem,19cqi,8.4rem);line-height:.9;letter-spacing:-.06em;margin:16px 0 0;background:linear-gradient(100deg,var(--color-primary) 30%,var(--color-accent) 70%,var(--color-accent-2,#4C8DFF));-webkit-background-clip:text;background-clip:text;color:transparent;overflow-wrap:normal}
.ism-hero .ism-lead{font-family:${MONO};font-size:.88rem;color:var(--color-muted);margin-top:16px}
.ism-btn{background:var(--color-accent);color:var(--color-bg);border-radius:8px;font-weight:700;padding:13px 22px;box-shadow:0 0 0 0 transparent;transition:box-shadow .25s ease}
.ism-btn:hover{box-shadow:0 0 24px color-mix(in srgb,var(--color-accent) 55%,transparent)}
.ism-btn-ghost{border:1px solid var(--color-border);border-radius:8px;color:var(--color-primary);font-weight:600}
.ism-btn-ghost:hover{border-color:var(--color-accent);color:var(--color-accent)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;gap:22px;background:transparent;border:0;padding:24px 0}
.ism-hero [data-node-id="hero_motto"]::before{content:"ISM-07";box-sizing:border-box;display:grid;place-items:center;width:min(100%,250px);aspect-ratio:1;border-radius:14px;font-family:${MONO};font-weight:700;font-size:1.05rem;letter-spacing:.2em;color:var(--color-accent);background:radial-gradient(circle at 16% 16%,var(--color-accent) 0 4px,transparent 5px),linear-gradient(145deg,#1B2735,#0D141C);border:1px solid #33465C;box-shadow:0 0 60px color-mix(in srgb,var(--color-accent) 22%,transparent);outline:10px dashed #5A6E84;outline-offset:3px;margin:20px 0 6px}
.ism-hero [data-node-id="hero_motto"]::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(var(--color-accent),var(--color-accent)) 0 30%/18% 2px no-repeat,linear-gradient(var(--color-accent),var(--color-accent)) 100% 58%/16% 2px no-repeat,linear-gradient(var(--color-accent-2,#4C8DFF),var(--color-accent-2,#4C8DFF)) 0 62%/14% 2px no-repeat,radial-gradient(circle,var(--color-accent) 0 4px,transparent 5px) 0 calc(30% + 1px)/10px 10px no-repeat;opacity:.85}
.ism-hero [data-node-id="hero_motto"] h2{font-family:${MONO};font-weight:500;font-size:.95rem;letter-spacing:.04em;color:var(--color-primary);margin:12px 0 0;padding:8px 14px;border:1px solid var(--color-border);border-radius:6px;background:var(--color-bg)}
[data-node-id="benefits_strip"]{gap:14px!important}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:spec;position:relative;background:var(--color-surface);border:1px solid var(--color-border);border-radius:10px;padding:20px 22px 20px 22px}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"[0" counter(spec) "]";display:block;font-family:${MONO};font-size:.72rem;color:var(--color-accent);margin-bottom:10px}
[data-node-id="benefits_strip"]>.ism-text-block::after{content:"";position:absolute;top:22px;right:20px;width:8px;height:8px;border-radius:50%;background:var(--color-accent);box-shadow:0 0 10px var(--color-accent)}
[data-node-id="benefits_strip"] h2{color:var(--color-primary);font-weight:700;font-size:1.08rem;letter-spacing:-.01em;margin:0 0 4px}
[data-node-id="benefits_strip"] p{color:var(--color-muted);margin:0;font-size:.9rem}
.ism-catalog .ism-sec-head{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:1px solid var(--color-border);padding-bottom:16px;margin-bottom:22px}
.ism-catalog h2{color:var(--color-primary);font-weight:800;font-size:clamp(2rem,4.4vw,3.4rem);letter-spacing:-.05em;line-height:1;margin:0}
.ism-catalog h2::before{content:"/";color:var(--color-accent);margin-right:.18em}
.ism-catalog .ism-sec-head p{font-family:${MONO};font-size:.8rem;color:var(--color-muted);margin:0}
.ism-grid{gap:18px}
.ism-card{counter-increment:sku;background:var(--color-surface);border:1px solid var(--color-border);border-radius:12px;transition:border-color .25s ease,box-shadow .25s ease,transform .25s ease}
.ism-card:hover{border-color:var(--color-accent);box-shadow:0 0 0 1px var(--color-accent),0 12px 40px -12px color-mix(in srgb,var(--color-accent) 45%,transparent);transform:translateY(-3px)}
.ism-card-media{position:relative;aspect-ratio:4/3;margin:10px 10px 0;border-radius:8px;background:#0F1720}
.ism-card-media::after{content:"SKU-" counter(sku,decimal-leading-zero);position:absolute;top:10px;left:10px;font-family:${MONO};font-size:.66rem;letter-spacing:.08em;color:var(--color-accent);background:color-mix(in srgb,var(--color-bg) 85%,transparent);border:1px solid var(--color-border);border-radius:4px;padding:3px 7px}
.ism-card-body{padding:16px 16px 18px;gap:6px}
.ism-card-cat{font-family:${MONO};font-size:.68rem;letter-spacing:.08em;color:var(--color-muted)}
.ism-card h3{color:var(--color-primary);font-weight:700;font-size:1.12rem;letter-spacing:-.02em;margin:0}
.ism-card p{color:var(--color-muted);font-size:.86rem;margin:0}
.ism-card-foot{border-top:1px dashed var(--color-border);padding-top:12px}
.ism-card-foot strong{font-family:${MONO};color:var(--color-accent);font-weight:700;font-size:1.05rem}
.ism-btn-sm{background:transparent;color:var(--color-primary);border:1px solid var(--color-border);border-radius:6px;font-family:${MONO};font-size:.74rem;font-weight:600}
.ism-btn-sm:hover{border-color:var(--color-accent);color:var(--color-accent)}
[data-node-id="catalog_aside"]{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)!important;gap:18px!important;align-items:stretch}
[data-node-id="story_section"]{position:relative;background:#070C11;border:1px solid var(--color-border);border-radius:12px;padding:58px clamp(22px,3vw,36px) 30px;font-family:${MONO}}
[data-node-id="story_section"]::before{content:"● ● ●   ~/configurador";position:absolute;top:0;left:0;right:0;height:34px;padding:0 16px;display:flex;align-items:center;font-size:.66rem;letter-spacing:.08em;color:var(--color-muted);border-bottom:1px solid var(--color-border)}
[data-node-id="story_section"] h2{font-family:${MONO};color:var(--color-accent);font-weight:600;font-size:clamp(1.15rem,2vw,1.5rem);letter-spacing:0;margin:0 0 12px}
[data-node-id="story_section"] h2::before{content:"$ ";color:var(--color-muted)}
[data-node-id="story_section"] p{color:var(--color-text);font-size:.92rem;line-height:1.7;margin:0;max-width:56ch}
[data-node-id="story_section"] p::after{content:"▋";color:var(--color-accent);margin-left:4px;animation:ismCaret 1s steps(1) infinite}
.ism-contact{background:linear-gradient(160deg,color-mix(in srgb,var(--color-accent) 16%,var(--color-surface)),var(--color-surface) 60%);border:1px solid color-mix(in srgb,var(--color-accent) 45%,var(--color-border));border-radius:12px;padding:clamp(24px,3vw,36px)}
.ism-contact h2,.ism-faq h2{color:var(--color-primary);font-weight:800;letter-spacing:-.04em;font-size:clamp(1.6rem,2.6vw,2.1rem)}
.ism-contact p{color:var(--color-muted);font-family:${MONO};font-size:.84rem}
.ism-faq{background:transparent;border:1px solid var(--color-border);border-radius:12px;padding:clamp(22px,3vw,32px)}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{color:var(--color-primary);font-weight:600;justify-content:flex-start;gap:8px}
.ism-faq-item summary::before{content:"›";color:var(--color-accent);font-family:${MONO}}
.ism-faq-item summary::after{margin-left:auto;color:var(--color-accent)}
.ism-faq-item p{color:var(--color-muted)}
.ism-footer{border-top:1px solid var(--color-border);padding:34px 0 12px;color:var(--color-muted)}
.ism-footer strong{color:var(--color-primary);font-weight:800;letter-spacing:-.02em}
.ism-footer p{font-family:${MONO};font-size:.76rem}
.ism-credits,.ism-credits a{color:var(--color-muted)}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:64px 22px 52px!important;gap:30px}
 .ism-hero h1{font-size:clamp(3rem,22cqi,6rem)}
 .ism-hero [data-node-id="hero_motto"]::before{width:min(100%,190px)}
 .ism-card-media{margin:8px 8px 0}
 .ism-card h3{font-size:1rem}
 .ism-card-foot strong{font-size:.95rem}
 [data-node-id="catalog_aside"]{grid-template-columns:minmax(0,1fr)!important}
}
`;
