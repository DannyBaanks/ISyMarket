// Azúcar de Nube · repostería
// Vitrina de pastelería: borde de encaje, chispas de colores, etiqueta de caja y precios en moño.
export const azucar = `
.ism-header{background:color-mix(in srgb,var(--color-bg) 90%,transparent);backdrop-filter:blur(10px);border:0;padding:14px 0}
.ism-brand{font-family:var(--font-display);font-weight:800;font-size:1.3rem;letter-spacing:-.02em;color:var(--color-primary)}
.ism-logo-mark{background:var(--color-accent);color:#fff;border-radius:50%;font-family:var(--font-display);font-weight:800;box-shadow:0 0 0 3px var(--color-bg),0 0 0 5px var(--color-accent)}
.ism-nav a{color:var(--color-primary);font-weight:600;font-size:.92rem}
.ism-nav a.ism-btn{background:var(--color-primary);color:#fff;border-radius:999px;padding:10px 20px;font-weight:700}
.ism-hero{grid-template-columns:minmax(0,1.4fr) minmax(0,.9fr);align-items:center;gap:28px;min-height:500px;padding:clamp(34px,5vw,68px) clamp(28px,5vw,68px) clamp(64px,8vw,96px);border:0;border-radius:40px 40px 0 0;background:linear-gradient(160deg,#FFD8E3,#FFC6D7 55%,#FFB6CB);-webkit-mask:linear-gradient(#000 0 0) top/100% calc(100% - 19px) no-repeat,radial-gradient(20px at 50% 0,#000 97%,transparent) bottom/40px 20px repeat-x;mask:linear-gradient(#000 0 0) top/100% calc(100% - 19px) no-repeat,radial-gradient(20px at 50% 0,#000 97%,transparent) bottom/40px 20px repeat-x}
.ism-hero::before{content:"";position:absolute;z-index:0;inset:0;pointer-events:none;background:radial-gradient(ellipse 7px 2.6px,#E0517F 92%,transparent) 14px 22px/97px 83px,radial-gradient(ellipse 2.6px 7px,#5DBB99 92%,transparent) 61px 9px/113px 91px,radial-gradient(ellipse 7px 2.6px,#F2B630 92%,transparent) 37px 58px/89px 107px,radial-gradient(ellipse 2.6px 7px,#8E7CE0 92%,transparent) 83px 71px/127px 79px,radial-gradient(ellipse 7px 2.6px,#fff 92%,transparent) 5px 44px/71px 103px;-webkit-mask:linear-gradient(100deg,transparent 35%,#000 70%);mask:linear-gradient(100deg,transparent 35%,#000 70%)}
.ism-hero .ism-eyebrow{display:inline-block;background:#fff;color:var(--color-accent);padding:7px 14px;border-radius:999px;letter-spacing:.16em;font-size:.7rem;font-weight:800}
.ism-hero h1{font-family:var(--font-display);font-weight:800;color:var(--color-primary);font-size:clamp(3rem,7.8vw,6.8rem);line-height:.9;letter-spacing:-.045em;margin:18px 0 0;text-shadow:4px 4px 0 #fff;text-wrap:balance}
.ism-hero .ism-lead{color:var(--color-primary);font-size:1.1rem;margin-top:18px;opacity:.85}
.ism-btn{background:var(--color-primary);color:#fff;border-radius:999px;font-weight:700;padding:13px 26px;box-shadow:0 6px 0 -2px var(--color-accent)}
.ism-btn:hover{transform:translateY(-2px);box-shadow:0 8px 0 -2px var(--color-accent)}
.ism-btn-ghost{background:#fff;color:var(--color-primary);border-radius:999px;font-weight:700;border:0}
.ism-hero [data-node-id="hero_motto"]{justify-self:center;width:clamp(190px,21vw,250px);aspect-ratio:1;display:grid;place-items:center;text-align:center;padding:30px;border:0;border-radius:50%;background:var(--color-mint,#C6EBDC);color:var(--color-primary);transform:rotate(8deg);box-shadow:none;outline:2px dashed var(--color-primary);outline-offset:-14px;filter:drop-shadow(0 14px 18px rgba(107,35,70,.22))}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-display);font-style:italic;font-weight:600;font-size:clamp(1.35rem,2.2vw,1.8rem);line-height:1.05;margin:0}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:14px!important;margin-top:-18px}
[data-node-id="benefits_strip"]>.ism-text-block{background:var(--color-surface);border:2px solid var(--color-border);border-radius:22px;padding:18px 20px;text-align:center}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2){background:var(--color-butter,#FFE7A3);border-color:transparent}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3){background:var(--color-mint,#C6EBDC);border-color:transparent}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:700;color:var(--color-primary);font-size:1.25rem;letter-spacing:-.01em;margin:0 0 4px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-text);opacity:.8;font-size:.93rem}
.ism-catalog .ism-sec-head{flex-direction:column;align-items:center;text-align:center;margin-bottom:10px}
.ism-catalog h2{font-family:var(--font-display);font-weight:800;color:var(--color-primary);font-size:clamp(2.3rem,5vw,4rem);letter-spacing:-.04em}
.ism-catalog h2::after{content:"";display:block;width:120px;height:12px;margin:8px auto 0;background:radial-gradient(6px at 50% 0,var(--color-accent) 97%,transparent) 0 0/12px 12px repeat-x}
.ism-grid{gap:22px}
.ism-card{background:var(--color-surface);border:0;border-radius:var(--radius-card);padding:10px;box-shadow:0 1px 0 var(--color-border),0 18px 40px -28px rgba(107,35,70,.45)}
.ism-card:hover{transform:translateY(-6px) rotate(-.6deg);box-shadow:0 1px 0 var(--color-border),0 28px 50px -26px rgba(107,35,70,.55)}
.ism-card-media{border-radius:20px;background:#FFE6EE;aspect-ratio:1}
.ism-card:nth-child(3n+2) .ism-card-media{background:#E3F5EC}
.ism-card:nth-child(3n) .ism-card-media{background:#FFF3D1}
.menu-index{display:grid;place-items:center;height:100%;font-family:var(--font-display);font-weight:800;font-size:2.4rem;color:var(--color-accent)}
.ism-card-body{padding:16px 10px 8px;gap:6px;text-align:center;align-items:center}
.ism-card-cat{font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;color:var(--color-accent);font-weight:800}
.ism-card h3{font-family:var(--font-display);font-weight:700;font-size:1.3rem;color:var(--color-primary);letter-spacing:-.02em;margin:0}
.ism-card p{color:var(--color-muted);font-size:.88rem;margin:0}
.ism-card-foot{justify-content:center;gap:10px;padding-top:12px}
.ism-card-foot strong{background:var(--color-butter,#FFE7A3);color:var(--color-primary);font-weight:800;padding:6px 14px;border-radius:999px}
.ism-btn-sm{background:var(--color-accent);color:#fff;border-radius:999px;font-weight:700;padding:7px 16px}
.ism-btn-sm:hover{background:var(--color-primary)}
.ism-feature{background:var(--color-mint,#C6EBDC);border:0;border-radius:40px;padding:clamp(24px,4vw,48px);gap:clamp(24px,4vw,56px);align-items:center;position:relative}
.ism-feature::after{content:"";position:absolute;inset:12px;border:2px dashed rgba(107,35,70,.35);border-radius:30px;pointer-events:none}
.ism-feature-media{border-radius:28px;overflow:hidden;background:#fff}
.ism-feature .ism-eyebrow{display:inline-block;background:var(--color-primary);color:#fff;padding:6px 12px;border-radius:999px;font-size:.7rem;letter-spacing:.14em;font-weight:800}
.ism-feature h2{font-family:var(--font-display);font-weight:800;color:var(--color-primary);font-size:clamp(2rem,4vw,3.2rem);letter-spacing:-.04em;line-height:.95;margin:14px 0 10px}
.ism-feature strong{display:inline-block;background:#fff;color:var(--color-primary);padding:6px 14px;border-radius:999px;font-weight:800;margin:10px 12px 0 0}
[data-node-id="story_section"]{background:transparent;border:0;text-align:center;padding:clamp(20px,4vw,40px) 0}
[data-node-id="story_section"]::before{content:"♥";display:block;color:var(--color-accent);font-size:1.6rem;margin-bottom:10px}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-style:italic;font-weight:600;color:var(--color-primary);font-size:clamp(2.2rem,5vw,4rem);letter-spacing:-.03em;margin:0 0 14px}
[data-node-id="story_section"] p{max-width:54ch;margin:0 auto;color:var(--color-text);font-size:1.08rem;line-height:1.6}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)!important;gap:22px!important;align-items:start}
.ism-contact{background:var(--color-primary);color:#fff;border:0;border-radius:32px;padding:clamp(26px,3vw,40px)}
.ism-contact h2{color:#fff}
.ism-contact p{color:#fff;opacity:.85}
.ism-contact .ism-btn{background:#fff;color:var(--color-primary);box-shadow:0 6px 0 -2px var(--color-accent)}
.ism-contact h2,.ism-faq h2{font-family:var(--font-display);font-weight:800;font-size:clamp(1.8rem,3vw,2.4rem);letter-spacing:-.03em}
.ism-faq{background:var(--color-surface);border:2px solid var(--color-border);border-radius:32px;padding:clamp(24px,3vw,36px)}
.ism-faq-item{border-top:2px dotted var(--color-border)}
.ism-faq-item summary{font-weight:700;color:var(--color-primary)}
.ism-faq-item summary::after{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#FFE6EE;color:var(--color-accent);font-size:1.2rem}
.ism-footer{position:relative;background:var(--color-primary);color:#fff;border:0;padding:48px 0 36px;margin-top:24px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(-24px -100vmax 0)}
.ism-footer::before{content:"";position:absolute;left:calc(50% - 50vw);width:100vw;bottom:100%;height:24px;background:radial-gradient(12px at 50% 100%,var(--color-primary) 97%,transparent) 0 0/24px 24px repeat-x}
.ism-footer strong{font-family:var(--font-display);font-weight:800;font-size:1.3rem}
.ism-footer .ism-muted{color:#fff;opacity:.7}
.ism-page{padding-bottom:0!important}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:30px 22px 64px!important;border-radius:28px 28px 0 0}
 .ism-hero h1{font-size:clamp(2.6rem,13vw,3.6rem)}
 .ism-hero [data-node-id="hero_motto"]{width:150px;padding:20px;justify-self:end}
 .ism-hero [data-node-id="hero_motto"] h2{font-size:1.1rem}
 [data-node-id="benefits_strip"]{margin-top:0}
 .ism-grid{gap:10px}
 .ism-card{padding:6px;border-radius:20px}
 .ism-card-media{border-radius:16px}
 .ism-card-body{padding:10px 4px 4px}
 .ism-card h3{font-size:1.08rem}
 .ism-card p{display:none}
 .ism-card-foot{flex-direction:column;align-items:stretch;gap:8px}
 .ism-card-foot strong{align-self:center}
}
`;
