// Fuego & Mesa · restaurante
// Brasa encendida: título que se calienta, parrilla, horario a la vista y carta numerada.
export const fuego = `
.ism-page{counter-reset:plato}
.ism-header{background:color-mix(in srgb,var(--color-bg) 90%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--color-border);padding:14px 0}
.ism-brand{font-weight:900;text-transform:uppercase;letter-spacing:.04em;font-size:1.05rem}
.ism-logo-mark{background:var(--color-accent);color:var(--color-bg);border-radius:4px;font-weight:900}
.ism-nav a{color:var(--color-muted);font-weight:600;font-size:.9rem}
.ism-nav a:hover{color:var(--color-text)}
.ism-nav a.ism-buy{color:var(--color-ember,#F2A541)}
.ism-nav a.ism-btn{background:var(--color-accent);color:#fff;border-radius:4px;padding:10px 20px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;font-size:.8rem}
.ism-hero{grid-template-columns:minmax(0,1.5fr) minmax(0,.8fr);align-items:end;min-height:560px;padding:clamp(32px,5vw,72px);border:0;border-radius:0;background:radial-gradient(ellipse 70% 55% at 72% 112%,#F2A541 0,#E4572E 22%,#7E2512 46%,transparent 72%),radial-gradient(ellipse 40% 30% at 30% 120%,rgba(228,87,46,.45),transparent 70%),#140E0B;box-shadow:0 0 0 100vmax #140E0B;clip-path:inset(0 -100vmax)}
.ism-hero::before{content:"";position:absolute;z-index:0;inset:auto 0 0 42%;height:62%;pointer-events:none;background:repeating-linear-gradient(180deg,transparent 0 26px,rgba(20,14,11,.9) 26px 32px);-webkit-mask:linear-gradient(180deg,transparent,#000 40%);mask:linear-gradient(180deg,transparent,#000 40%)}
.ism-hero::after{content:"";position:absolute;z-index:0;inset:0;pointer-events:none;background:radial-gradient(circle,rgba(242,165,65,.9) 0 1px,transparent 1.6px) 0 0/37px 41px,radial-gradient(circle,rgba(228,87,46,.8) 0 1.2px,transparent 1.8px) 13px 19px/53px 47px;-webkit-mask:linear-gradient(0deg,#000,transparent 70%);mask:linear-gradient(0deg,#000,transparent 70%);animation:ismEmbers 7s linear infinite}
@keyframes ismEmbers{to{background-position:0 -82px,13px -75px}}
.ism-hero .ism-eyebrow{color:var(--color-ember,#F2A541);letter-spacing:.3em;font-size:.74rem;font-weight:800}
.ism-hero h1{font-weight:900;text-transform:uppercase;font-size:clamp(3.4rem,10vw,9rem);line-height:.82;letter-spacing:-.06em;margin:18px 0 0;background:linear-gradient(180deg,#FFF6E8 30%,#F2A541 70%,#E4572E);-webkit-background-clip:text;background-clip:text;color:transparent;text-wrap:balance}
.ism-hero .ism-lead{color:var(--color-muted);font-size:1.08rem;margin-top:20px;max-width:40ch}
.ism-btn{background:var(--color-accent);color:#fff;border-radius:4px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;font-size:.85rem;padding:14px 26px}
.ism-btn:hover{background:var(--color-ember,#F2A541);color:#17110E;transform:translateY(-2px)}
.ism-btn-ghost{color:var(--color-text);border:1px solid rgba(246,231,208,.4);border-radius:4px;font-weight:700}
.ism-btn-ghost:hover{border-color:var(--color-text)}
.ism-hero [data-node-id="hero_motto"]{background:transparent;border:0;padding:0 0 10px;align-self:end;justify-self:end;transform:rotate(-6deg)}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-accent);font-style:italic;font-weight:500;color:var(--color-ember,#F2A541);font-size:clamp(1.8rem,3.4vw,2.9rem);line-height:1;margin:0;padding-bottom:10px;background:radial-gradient(60% 4px at 50% 100%,var(--color-accent) 98%,transparent) bottom/100% 6px no-repeat}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:0!important;margin-top:calc(clamp(40px,6vw,84px) * -1);border-bottom:1px solid var(--color-border)}
[data-node-id="benefits_strip"]>.ism-text-block{background:transparent;border:0;border-top:3px solid var(--color-accent);border-radius:0;padding:22px 24px 24px 0}
[data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{padding-left:24px;border-left:1px solid var(--color-border)}
[data-node-id="benefits_strip"] h2{font-size:.78rem;font-weight:800;letter-spacing:.24em;text-transform:uppercase;color:var(--color-ember,#F2A541);margin:0 0 8px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-text);font-size:1.02rem}
[data-node-id="menu_intro"]{background:transparent;border:0;padding:0}
[data-node-id="story_section"]{background:transparent;border:0;border-radius:0;padding:clamp(20px,4vw,48px) 0;text-align:center}
[data-node-id="story_section"]::before{content:"✦";display:block;color:var(--color-accent);font-size:1.3rem;margin-bottom:18px}
[data-node-id="story_section"] h2{font-family:var(--font-accent);font-style:italic;font-weight:400;font-size:clamp(2.2rem,5.2vw,4.4rem);line-height:1;letter-spacing:-.03em;max-width:16ch;margin:0 auto 18px;text-wrap:balance}
[data-node-id="story_section"] p{max-width:52ch;margin:0 auto;color:var(--color-muted);font-size:1.08rem}
.ism-catalog{max-width:940px;margin-inline:auto;width:100%}
.ism-catalog .ism-sec-head{justify-content:center;text-align:center;flex-direction:column;align-items:center;margin-bottom:18px}
.ism-catalog h2{font-weight:900;text-transform:uppercase;font-size:clamp(2.6rem,6vw,5rem);letter-spacing:-.05em;line-height:.9}
.ism-catalog .ism-sec-head p{color:var(--color-muted)}
.ism-grid{grid-template-columns:minmax(0,1fr)!important;gap:0}
.ism-card{counter-increment:plato;display:grid;grid-template-columns:64px 88px minmax(0,1fr);gap:22px;align-items:center;background:transparent;border:0;border-top:1px solid var(--color-border);border-radius:0;padding:22px 0}
.ism-card:last-child{border-bottom:1px solid var(--color-border)}
.ism-card::before{content:counter(plato,decimal-leading-zero);font-weight:900;font-size:2.6rem;letter-spacing:-.06em;color:transparent;-webkit-text-stroke:1.5px var(--color-accent)}
.ism-card:hover{background:linear-gradient(90deg,rgba(228,87,46,.08),transparent)}
.ism-card-media{aspect-ratio:1;border-radius:50%;background:#2A1E18;box-shadow:0 0 0 1px var(--color-border)}
.menu-index{display:grid;place-items:center;height:100%;font-weight:900;color:var(--color-ember,#F2A541)}
.ism-card-body{display:grid;grid-template-columns:minmax(0,auto) minmax(24px,1fr) auto;align-items:baseline;column-gap:12px;row-gap:4px;padding:0}
.ism-card-cat{grid-column:1/-1;font-size:.68rem;letter-spacing:.22em;text-transform:uppercase;color:var(--color-ember,#F2A541);font-weight:800}
.ism-card h3{grid-column:1;font-weight:800;text-transform:uppercase;letter-spacing:.01em;font-size:1.2rem;margin:0}
.ism-card-body::after{content:"";grid-row:2;grid-column:2;align-self:end;margin-bottom:6px;border-bottom:2px dotted var(--color-border)}
.ism-card p{grid-column:1/-1;grid-row:3;margin:0;color:var(--color-muted);font-size:.92rem}
.ism-card .ism-var-list{grid-column:1/-1}
.ism-card-foot{display:contents}
.ism-card-foot strong{grid-row:2;grid-column:3;font-weight:800;font-size:1.25rem;color:var(--color-ember,#F2A541);white-space:nowrap}
.ism-btn-sm{grid-column:1/-1;justify-self:start;margin-top:8px;background:transparent;color:var(--color-text);border:1px solid var(--color-border);border-radius:4px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;font-size:.72rem;padding:6px 14px}
.ism-btn-sm:hover{background:var(--color-accent);border-color:var(--color-accent);color:#fff}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)!important;gap:clamp(24px,5vw,72px)!important;align-items:start}
.ism-contact{background:var(--color-surface);border:1px solid var(--color-border);border-radius:4px;padding:clamp(24px,3vw,36px);border-top:3px solid var(--color-accent)}
.ism-contact h2,.ism-faq h2{font-weight:900;text-transform:uppercase;letter-spacing:-.03em;font-size:clamp(1.6rem,3vw,2.2rem)}
.ism-faq{background:transparent;border:0;border-radius:0;padding:0}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{font-weight:700}
.ism-faq-item summary::after{color:var(--color-accent)}
.ism-footer{background:#0F0A08;border:0;border-top:1px solid var(--color-border);padding:40px 0 34px;box-shadow:0 0 0 100vmax #0F0A08;clip-path:inset(0 -100vmax)}
.ism-footer strong{font-weight:900;text-transform:uppercase;letter-spacing:.04em}
.ism-page{padding-top:0!important;padding-bottom:0!important}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:44px 4px 40px!important}
 .ism-hero::before{inset:auto 0 0 0;height:40%}
 .ism-hero [data-node-id="hero_motto"]{justify-self:start}
 [data-node-id="benefits_strip"]{margin-top:0}
 [data-node-id="benefits_strip"]>.ism-text-block,[data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{padding:16px 0;border-left:0}
 .ism-card{grid-template-columns:40px 64px minmax(0,1fr);gap:12px}
 .ism-card::before{font-size:1.6rem}
 .ism-card-body{grid-template-columns:minmax(0,1fr)}
 .ism-card-body::after{display:none}
 .ism-card h3{font-size:1.02rem;overflow-wrap:break-word}
 .ism-card p{grid-row:auto}
 .ism-card-foot strong{grid-row:auto;grid-column:1;font-size:1.1rem}
}
`;
