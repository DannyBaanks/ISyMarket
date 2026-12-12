// Territorio · mercado local
// Puesto de mercado: papel kraft, mosaico de temporada, pizarra de gis y cajas de productor.
export const territorio = `
body{background-image:radial-gradient(rgba(94,90,69,.07) 1px,transparent 1.4px);background-size:7px 7px}
.ism-header{background:var(--color-bg);border:0;border-bottom:3px double var(--color-primary);padding:14px 0}
.ism-brand{font-weight:900;text-transform:uppercase;letter-spacing:.02em;font-size:1.15rem}
.ism-logo-mark{background:var(--color-accent);color:var(--color-bg);border-radius:50%;font-weight:900;transform:rotate(-8deg)}
.ism-nav a{font-weight:700;font-size:.9rem;color:var(--color-primary)}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-nav a.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:6px;padding:10px 18px;font-weight:800;text-transform:uppercase;font-size:.8rem;letter-spacing:.06em}
.ism-hero{grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);align-items:stretch;gap:0;min-height:480px;padding:0;border:3px solid var(--color-primary);border-radius:10px;background:var(--color-surface);box-shadow:8px 8px 0 var(--color-primary)}
.ism-hero-copy{container-type:inline-size;padding:clamp(30px,5vw,60px);display:flex;flex-direction:column;justify-content:center}
.ism-hero .ism-eyebrow{align-self:start;color:var(--color-accent);border:2px solid currentColor;border-radius:4px;padding:5px 10px;letter-spacing:.16em;font-size:.7rem;font-weight:900;transform:rotate(-2deg)}
.ism-hero h1{font-weight:900;text-transform:uppercase;color:var(--color-primary);font-size:clamp(2.4rem,13.5cqi,6.2rem);line-height:.86;letter-spacing:-.055em;margin:20px 0 0;overflow-wrap:normal}
.ism-hero .ism-lead{font-family:var(--font-accent);font-style:italic;font-size:1.25rem;color:var(--color-muted);margin-top:16px}
.ism-btn{background:var(--color-accent);color:#fff;border-radius:6px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;font-size:.85rem;padding:13px 22px;box-shadow:3px 3px 0 var(--color-primary)}
.ism-btn:hover{transform:translate(-1px,-1px);box-shadow:5px 5px 0 var(--color-primary)}
.ism-btn-ghost{color:var(--color-primary);border:2px solid var(--color-primary);border-radius:6px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;font-size:.85rem}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:grid;place-items:center;border:0;border-left:3px solid var(--color-primary);border-radius:0;padding:40px;background:repeating-conic-gradient(var(--color-accent) 0 25%,var(--color-mustard,#E3AA2E) 0 50%) 0 0/88px 88px;overflow:hidden}
.ism-hero [data-node-id="hero_motto"]::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 25% 25%,var(--color-leaf,#4F7A3A) 0 18px,transparent 19px) 0 0/88px 88px,radial-gradient(circle at 75% 75%,#8A3B5B 0 18px,transparent 19px) 0 0/88px 88px,linear-gradient(90deg,var(--color-surface) 3px,transparent 3px) 0 0/44px 44px,linear-gradient(var(--color-surface) 3px,transparent 3px) 0 0/44px 44px}
.ism-hero [data-node-id="hero_motto"] h2{position:relative;z-index:1;max-width:12ch;text-align:center;background:var(--color-primary);color:#F6F1E4;font-family:var(--font-accent);font-style:italic;font-weight:500;font-size:clamp(1.6rem,2.8vw,2.3rem);line-height:1.05;margin:0;padding:22px 26px;border:6px solid #8B6A3E;border-radius:6px;transform:rotate(-3deg);box-shadow:0 14px 26px -10px rgba(0,0,0,.5)}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:18px!important}
[data-node-id="benefits_strip"]>.ism-text-block{background:transparent;border:2px dashed var(--color-primary);border-radius:8px;padding:18px 20px}
[data-node-id="benefits_strip"] h2{display:inline-block;font-weight:900;text-transform:uppercase;font-size:.9rem;letter-spacing:.06em;background:var(--color-mustard,#E3AA2E);color:var(--color-primary);padding:3px 8px;margin:0 0 10px;transform:rotate(-1.5deg)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2) h2{background:var(--color-leaf,#4F7A3A);color:#fff}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3) h2{background:var(--color-accent);color:#fff}
[data-node-id="benefits_strip"] p{margin:0;font-size:.95rem;color:var(--color-text)}
.ism-catalog .ism-sec-head{border-bottom:3px solid var(--color-primary);padding-bottom:12px;margin-bottom:8px}
.ism-catalog h2{font-weight:900;text-transform:uppercase;font-size:clamp(2rem,4.4vw,3.6rem);letter-spacing:-.045em;line-height:.9}
.ism-catalog .ism-sec-head p{font-family:var(--font-accent);font-style:italic;font-size:1.1rem;color:var(--color-muted)}
.ism-grid{gap:18px}
.ism-card{background:var(--color-surface);border:2px solid var(--color-primary);border-radius:8px;padding:0;overflow:hidden}
.ism-card:hover{transform:translateY(-4px) rotate(-.5deg);box-shadow:6px 6px 0 var(--color-primary)}
.ism-card-media{aspect-ratio:1;border-bottom:2px solid var(--color-primary);background:repeating-linear-gradient(90deg,#E9D8B4 0 18px,#E2CFA6 18px 20px)}
.menu-index{display:grid;place-items:center;height:100%;font-weight:900;font-size:2.6rem;color:var(--color-primary)}
.ism-card-body{padding:14px 14px 14px;gap:6px}
.ism-card-cat{align-self:start;color:var(--color-accent);border:1.5px solid currentColor;border-radius:3px;padding:2px 7px;font-size:.64rem;font-weight:900;letter-spacing:.12em;text-transform:uppercase}
.ism-card h3{font-weight:900;text-transform:uppercase;letter-spacing:-.01em;font-size:1.05rem;margin:2px 0 0}
.ism-card p{color:var(--color-muted);font-size:.86rem;margin:0}
.ism-card-foot{padding-top:12px;gap:8px}
.ism-card-foot strong{background:var(--color-primary);color:#F6F1E4;font-family:var(--font-accent);font-style:italic;font-weight:600;font-size:1.1rem;padding:5px 12px;border-radius:4px;transform:rotate(-2deg)}
.ism-btn-sm{background:var(--color-accent);color:#fff;border-radius:6px;font-weight:800;padding:7px 14px;box-shadow:2px 2px 0 var(--color-primary)}
.ism-btn-sm:hover{background:var(--color-primary)}
[data-node-id="catalog_aside"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:22px!important;align-items:stretch}
[data-node-id="story_section"]{position:relative;background:#26332A;background-image:radial-gradient(ellipse at 30% 20%,rgba(255,255,255,.08),transparent 60%);color:#F6F1E4;border:10px solid #8B6A3E;border-radius:8px;padding:clamp(26px,4vw,44px);box-shadow:inset 0 0 40px rgba(0,0,0,.35)}
[data-node-id="story_section"] h2{font-family:var(--font-accent);font-style:italic;font-weight:500;color:#F6F1E4;font-size:clamp(2rem,3.8vw,3rem);letter-spacing:-.02em;margin:0 0 12px;text-decoration:underline wavy var(--color-mustard,#E3AA2E) 2px;text-underline-offset:10px}
[data-node-id="story_section"] p{font-size:1.05rem;line-height:1.6;opacity:.9;margin:0;max-width:48ch}
.ism-contact{background:var(--color-mustard,#E3AA2E);color:var(--color-primary);border:2px solid var(--color-primary);border-radius:8px;padding:clamp(24px,3vw,36px)}
.ism-contact h2{font-weight:900;text-transform:uppercase;letter-spacing:-.03em;font-size:clamp(1.8rem,3vw,2.4rem)}
.ism-contact .ism-btn{background:var(--color-primary);color:#F6F1E4}
.ism-faq{background:transparent;border:0;border-top:3px solid var(--color-primary);border-radius:0;padding:22px 0 0}
.ism-faq h2{font-weight:900;text-transform:uppercase;letter-spacing:-.03em;font-size:clamp(1.8rem,3vw,2.4rem)}
.ism-faq-item{border-top:2px dashed var(--color-border)}
.ism-faq-item summary{font-weight:800}
.ism-faq-item summary::after{display:grid;place-items:center;width:30px;height:30px;border-radius:4px;background:var(--color-primary);color:var(--color-bg);font-size:1.1rem}
.ism-footer{background:var(--color-primary);color:#F6F1E4;border:0;padding:38px 0 32px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-footer strong{font-weight:900;text-transform:uppercase;letter-spacing:.02em}
.ism-footer .ism-muted{color:#F6F1E4;opacity:.7}
.ism-page{padding-bottom:0!important}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{box-shadow:5px 5px 0 var(--color-primary)}
 .ism-hero-copy{padding:26px 20px}
 .ism-hero [data-node-id="hero_motto"]{border-left:0;border-top:3px solid var(--color-primary);min-height:200px;padding:26px}
 .ism-grid{gap:10px}
 .ism-card-body{padding:10px}
 .ism-card p{display:none}
 .ism-card-foot{flex-direction:column;align-items:stretch}
 .ism-card-foot strong{align-self:start}
}
`;
