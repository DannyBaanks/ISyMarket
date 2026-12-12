// Taller 14 · ferretería
// Señalética de obra: franjas de seguridad, placa atornillada con señal, inventario por clave y precios en etiqueta amarilla.
const HAZARD = `repeating-linear-gradient(-45deg,var(--color-accent) 0 16px,var(--color-primary) 16px 32px)`;
export const taller = `
.ism-header{background:var(--color-primary);border:0;padding:12px 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-brand{color:#fff;font-weight:900;text-transform:uppercase;letter-spacing:-.02em;font-size:1.2rem}
.ism-logo-mark{background:var(--color-accent);color:var(--color-primary);border-radius:2px;font-weight:900}
.ism-nav a{color:#E6E4DC;font-weight:700;text-transform:uppercase;font-size:.78rem;letter-spacing:.06em}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-nav a.ism-btn{background:var(--color-accent);color:var(--color-primary);border-radius:2px;font-weight:900}
.ism-hero{position:relative;overflow:hidden;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:clamp(28px,5vw,72px);min-height:540px;padding:clamp(56px,6vw,88px) clamp(28px,5vw,64px) clamp(40px,5vw,64px);background:linear-gradient(135deg,rgba(255,255,255,.55),transparent 55%),var(--color-bg);border:3px solid var(--color-primary);border-radius:2px}
.ism-hero::before{content:"";position:absolute;top:0;left:0;right:0;height:22px;background:${HAZARD};border-bottom:3px solid var(--color-primary)}
.ism-hero::after{content:"MOSTRADOR · LUN A SÁB · 8 A 19 H";position:absolute;left:0;bottom:0;padding:8px 16px;background:var(--color-primary);color:var(--color-accent);font-size:.68rem;font-weight:800;letter-spacing:.14em}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{display:inline-block;background:var(--color-primary);color:var(--color-accent);padding:6px 10px;font-size:.72rem;font-weight:900;letter-spacing:.16em}
.ism-hero h1{width:fit-content;max-width:100%;font-weight:900;text-transform:uppercase;font-size:clamp(3rem,20cqi,8.6rem);line-height:.84;letter-spacing:-.065em;margin:18px 0 0;color:var(--color-primary);overflow-wrap:normal}
.ism-hero .ism-lead{color:var(--color-muted);font-weight:600;margin-top:16px}
.ism-btn{background:var(--color-primary);color:var(--color-accent);border-radius:2px;font-weight:900;text-transform:uppercase;letter-spacing:.06em;font-size:.82rem;padding:14px 22px;box-shadow:4px 4px 0 var(--color-accent)}
.ism-btn:hover{transform:translate(2px,2px);box-shadow:2px 2px 0 var(--color-accent)}
.ism-btn-ghost{border:2px solid var(--color-primary);border-radius:2px;color:var(--color-primary);font-weight:900;text-transform:uppercase;letter-spacing:.06em;font-size:.82rem}
.ism-btn-ghost:hover{background:var(--color-accent)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;min-height:340px;padding:34px 28px;border:3px solid var(--color-primary);border-radius:4px;background:radial-gradient(circle at 18px 18px,#6E6F69 0 4px,#2A2B27 5px,transparent 6px),radial-gradient(circle at calc(100% - 18px) 18px,#6E6F69 0 4px,#2A2B27 5px,transparent 6px),radial-gradient(circle at 18px calc(100% - 18px),#6E6F69 0 4px,#2A2B27 5px,transparent 6px),radial-gradient(circle at calc(100% - 18px) calc(100% - 18px),#6E6F69 0 4px,#2A2B27 5px,transparent 6px),linear-gradient(160deg,#E9E9E4,#BDBEB7 55%,#D6D7D1)}
.ism-hero [data-node-id="hero_motto"]::before{content:"14";display:grid;place-items:center;width:150px;aspect-ratio:1;border-radius:50%;background:var(--color-accent);border:14px solid var(--color-primary);box-shadow:0 0 0 5px var(--color-accent),0 0 0 8px var(--color-primary);color:var(--color-primary);font-weight:900;font-size:4.2rem;letter-spacing:-.06em;line-height:1}
.ism-hero [data-node-id="hero_motto"] h2{margin:0;text-align:center;text-transform:uppercase;font-weight:900;font-size:clamp(1.3rem,2.2vw,1.8rem);letter-spacing:-.02em;line-height:1.05;color:var(--color-primary)}
[data-node-id="benefits_strip"]{gap:14px!important}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:tal;position:relative;background:var(--color-surface);border:2px solid var(--color-primary);border-left:12px solid var(--color-accent);border-radius:2px;padding:20px 22px 20px 70px}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:counter(tal,decimal-leading-zero);position:absolute;left:18px;top:18px;font-weight:900;font-size:1.7rem;letter-spacing:-.05em;color:var(--color-primary)}
[data-node-id="benefits_strip"] h2{text-transform:uppercase;font-weight:900;font-size:1rem;letter-spacing:.01em;margin:0 0 4px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.9rem}
.ism-catalog .ism-sec-head{display:flex;align-items:end;justify-content:space-between;gap:14px;flex-wrap:wrap;border-bottom:3px solid var(--color-primary);padding-bottom:14px;margin-bottom:22px}
.ism-catalog h2{text-transform:uppercase;font-weight:900;font-size:clamp(2.2rem,5vw,4rem);letter-spacing:-.05em;line-height:.9;margin:0;background:linear-gradient(transparent 58%,var(--color-accent) 58% 92%,transparent 92%);width:fit-content}
.ism-catalog .ism-sec-head p{margin:0;font-weight:700;color:var(--color-muted);font-size:.86rem}
.ism-grid{gap:14px}
.ism-card{counter-increment:clave;position:relative;background:var(--color-surface);border:2px solid var(--color-primary);border-radius:2px;transition:transform .2s ease,box-shadow .2s ease}
.ism-card:hover{transform:translate(-3px,-3px);box-shadow:6px 6px 0 var(--color-accent)}
.ism-card::before{content:"CLAVE T14-" counter(clave,decimal-leading-zero);display:block;padding:6px 10px;background:var(--color-primary);color:var(--color-accent);font-size:.66rem;font-weight:800;letter-spacing:.12em}
.ism-card-media{aspect-ratio:1;background:repeating-linear-gradient(0deg,transparent 0 19px,rgba(0,0,0,.05) 19px 20px),#DEDCD3;border-bottom:2px solid var(--color-primary)}
.ism-card-body{padding:12px 12px 14px;gap:4px}
.ism-card-cat{font-size:.66rem;font-weight:800;letter-spacing:.1em;color:var(--color-muted)}
.ism-card h3{text-transform:uppercase;font-weight:900;font-size:1rem;letter-spacing:-.01em;line-height:1.05;margin:0}
.ism-card p{color:var(--color-muted);font-size:.8rem;margin:0}
.ism-card-foot{padding-top:10px;gap:8px}
.ism-card-foot strong{background:var(--color-accent);color:var(--color-primary);font-weight:900;font-size:1rem;padding:4px 9px;border:2px solid var(--color-primary)}
.ism-btn-sm{background:var(--color-primary);color:#fff;border-radius:2px;font-weight:900;text-transform:uppercase;font-size:.72rem;letter-spacing:.06em;padding:7px 12px}
.ism-btn-sm:hover{background:var(--color-accent);color:var(--color-primary)}
[data-node-id="story_section"]{position:relative;background:var(--color-primary);color:#E6E4DC;border:0;border-radius:0;padding:clamp(66px,7vw,96px) 0 clamp(48px,6vw,80px);box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,5vw,72px);align-items:start}
[data-node-id="story_section"]::before{content:"";position:absolute;top:30px;left:0;width:min(100%,320px);height:14px;background:${HAZARD}}
[data-node-id="story_section"] h2{color:var(--color-accent);text-transform:uppercase;font-weight:900;font-size:clamp(2.2rem,4.6vw,3.8rem);letter-spacing:-.05em;line-height:.92;margin:0}
[data-node-id="story_section"] p{font-size:1.12rem;line-height:1.6;margin:0;max-width:44ch}
.ism-feature{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,4vw,56px);align-items:center;background:var(--color-accent);border:3px solid var(--color-primary);border-radius:2px;padding:clamp(20px,3vw,32px);box-shadow:8px 8px 0 var(--color-primary)}
.ism-feature-media{aspect-ratio:4/3;background:#EFEDE6;border:3px solid var(--color-primary);overflow:hidden}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature .ism-eyebrow{display:inline-block;background:var(--color-primary);color:var(--color-accent);padding:5px 9px;font-weight:900;letter-spacing:.14em;font-size:.7rem}
.ism-feature .ism-eyebrow::before{content:"Herramienta de la semana · "}
.ism-feature h2{color:var(--color-primary);text-transform:uppercase;font-weight:900;font-size:clamp(2rem,4vw,3.4rem);letter-spacing:-.05em;line-height:.92;margin:14px 0 10px}
.ism-feature p{color:var(--color-primary);opacity:.8}
.ism-feature strong{display:inline-block;background:var(--color-primary);color:#fff;font-weight:900;font-size:1.6rem;padding:6px 14px;margin:8px 0 18px}
.ism-feature .ism-btn{background:#fff;color:var(--color-primary);box-shadow:4px 4px 0 var(--color-primary)}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.4fr)!important;gap:20px!important;align-items:stretch}
.ism-contact{position:relative;background:var(--color-primary);color:#E6E4DC;border:0;border-radius:2px;padding:clamp(26px,3vw,38px);padding-top:44px}
.ism-contact::before{content:"";position:absolute;top:0;left:0;right:0;height:12px;background:${HAZARD}}
.ism-contact h2{color:var(--color-accent);text-transform:uppercase;font-weight:900;letter-spacing:-.04em;font-size:clamp(1.8rem,3vw,2.4rem)}
.ism-contact p{color:#E6E4DC;opacity:.8}
.ism-contact .ism-btn{background:var(--color-accent);color:var(--color-primary);box-shadow:4px 4px 0 #fff}
.ism-faq{background:var(--color-surface);border:2px solid var(--color-primary);border-radius:2px;padding:clamp(24px,3vw,34px)}
.ism-faq h2{text-transform:uppercase;font-weight:900;letter-spacing:-.04em;font-size:clamp(1.8rem,3vw,2.4rem)}
.ism-faq-item{border-top:2px solid var(--color-primary)}
.ism-faq-item summary{font-weight:800}
.ism-faq-item summary::after{display:grid;place-items:center;width:28px;height:28px;background:var(--color-accent);border:2px solid var(--color-primary);font-weight:900;font-size:1.1rem}
.ism-footer{position:relative;background:var(--color-primary);color:#BDBBB2;border:0;border-top:6px solid var(--color-accent);padding:36px 0 22px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-footer strong{color:#fff;text-transform:uppercase;font-weight:900;letter-spacing:.02em}
.ism-credits,.ism-credits a{color:#BDBBB2}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:58px 20px 64px!important;gap:30px}
 .ism-hero h1{font-size:clamp(3rem,22cqi,6rem)}
 .ism-hero [data-node-id="hero_motto"]{min-height:0;padding:30px 20px}
 .ism-hero [data-node-id="hero_motto"]::before{width:118px;font-size:3.2rem;border-width:11px}
 [data-node-id="benefits_strip"]>.ism-text-block{padding:16px 18px 16px 62px}
 .ism-card::before{font-size:.58rem;letter-spacing:.06em;padding:5px 8px}
 .ism-card h3{font-size:.92rem}
 .ism-card-foot strong{font-size:.9rem}
 [data-node-id="story_section"]{grid-template-columns:minmax(0,1fr);padding:56px 0 44px}
 .ism-feature{grid-template-columns:minmax(0,1fr);box-shadow:5px 5px 0 var(--color-primary)}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
}
`;
