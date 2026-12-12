// Punto & Línea · papelería
// Hoja punteada, figuras de colores, notas adhesivas, cinta washi, tarjetas de índice y un sobre con estampilla.
const DOTS = `radial-gradient(circle,color-mix(in srgb,var(--color-primary) 16%,transparent) 1.2px,transparent 1.8px) 0 0/22px 22px`;
const TAPE = `content:"";position:absolute;top:-11px;left:50%;width:84px;height:22px;transform:translateX(-50%) rotate(-3deg);background:repeating-linear-gradient(45deg,rgba(255,255,255,.35) 0 6px,transparent 6px 12px),color-mix(in srgb,var(--color-pink,#F2A7C3) 80%,transparent);box-shadow:0 1px 2px rgba(0,0,0,.12)`;
const RULED = `repeating-linear-gradient(transparent 0 27px,color-mix(in srgb,var(--color-blue,#3A5BD9) 18%,transparent) 27px 28px)`;
export const punto = `
body{background:${DOTS},var(--color-bg)}
.ism-header{border:0;padding:16px 0}
.ism-brand{font-weight:900;letter-spacing:-.04em;font-size:1.25rem;color:var(--color-primary)}
.ism-logo-mark{background:var(--color-accent);border-radius:50%;color:#fff;font-weight:900}
.ism-nav a{font-weight:700}
.ism-nav a.ism-buy{color:var(--color-blue,#3A5BD9)}
.ism-nav a.ism-btn{background:var(--color-blue,#3A5BD9);color:#fff;border:2px solid var(--color-primary);border-radius:999px;font-weight:800;box-shadow:3px 3px 0 var(--color-primary)}
.ism-hero{position:relative;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:clamp(24px,4vw,64px);min-height:560px;padding:clamp(40px,5vw,72px);background:${DOTS},var(--color-surface);border:2px solid var(--color-primary);border-radius:8px;box-shadow:10px 10px 0 var(--color-primary)}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{display:inline-block;background:var(--color-yellow,#F7C844);color:var(--color-primary);padding:5px 10px;font-weight:900;letter-spacing:.14em;font-size:.72rem;transform:rotate(-2deg)}
.ism-hero h1{width:fit-content;max-width:100%;font-weight:900;font-size:clamp(3rem,17cqi,7.4rem);line-height:.92;letter-spacing:-.065em;margin:20px 0 0;color:var(--color-primary);text-decoration:underline wavy var(--color-accent) 5px;text-underline-offset:14px;text-decoration-skip-ink:none;overflow-wrap:normal}
.ism-hero .ism-lead{font-family:var(--font-accent);font-style:italic;font-size:1.2rem;color:var(--color-muted);margin-top:26px}
.ism-btn{background:var(--color-accent);color:#fff;border:2px solid var(--color-primary);border-radius:999px;font-weight:900;padding:13px 24px;box-shadow:4px 4px 0 var(--color-primary);transition:transform .15s ease,box-shadow .15s ease}
.ism-btn:hover{transform:translate(2px,2px);box-shadow:2px 2px 0 var(--color-primary)}
.ism-btn-ghost{background:var(--color-surface);border:2px solid var(--color-primary);border-radius:999px;color:var(--color-primary);font-weight:800}
.ism-btn-ghost:hover{background:var(--color-yellow,#F7C844)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;background:transparent;border:0;padding:0}
.ism-hero [data-node-id="hero_motto"]::before{content:"";width:min(100%,420px);aspect-ratio:1;background:radial-gradient(circle at 34% 36%,var(--color-yellow,#F7C844) 0 24%,transparent 24.4%),radial-gradient(circle at 50% 100%,var(--color-pink,#F2A7C3) 0 50%,transparent 51%) 88% 12%/26% 13% no-repeat,linear-gradient(var(--color-blue,#3A5BD9),var(--color-blue,#3A5BD9)) 70% 66%/28% 28% no-repeat,linear-gradient(to top right,var(--color-accent) 50%,transparent 50.5%) 12% 88%/30% 26% no-repeat,linear-gradient(-32deg,transparent 49.3%,var(--color-primary) 49.3% 50.7%,transparent 50.7%),radial-gradient(circle,var(--color-primary) 0 5px,transparent 6px) 86% 86%/24px 24px no-repeat,radial-gradient(circle,var(--color-primary) 0 5px,transparent 6px) 92% 80%/24px 24px no-repeat,radial-gradient(circle,var(--color-primary) 0 5px,transparent 6px) 80% 92%/24px 24px no-repeat;animation:ismDraw 12s ease-in-out infinite alternate}
@keyframes ismDraw{from{transform:rotate(-2deg)}to{transform:rotate(2deg)}}
.ism-hero [data-node-id="hero_motto"] h2{position:relative;margin:-40px 0 0;max-width:260px;padding:22px 20px 24px;background:var(--color-yellow,#F7C844);color:var(--color-primary);font-family:var(--font-accent);font-style:italic;font-weight:500;font-size:clamp(1.2rem,2vw,1.55rem);line-height:1.15;text-align:center;transform:rotate(-4deg);box-shadow:0 14px 18px -10px rgba(34,32,74,.45)}
.ism-hero [data-node-id="hero_motto"] h2::before{${TAPE}}
[data-node-id="benefits_strip"]{gap:22px!important;padding:12px 4px}
[data-node-id="benefits_strip"]>.ism-text-block{position:relative;border:0;border-radius:2px;padding:26px 22px 22px;box-shadow:0 12px 16px -10px rgba(34,32,74,.35)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(1){background:var(--color-yellow,#F7C844);transform:rotate(-1.5deg)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2){background:var(--color-pink,#F2A7C3);transform:rotate(1deg)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3){background:#BFD0FF;transform:rotate(-.6deg)}
[data-node-id="benefits_strip"]>.ism-text-block::before{${TAPE};background:repeating-linear-gradient(45deg,rgba(255,255,255,.4) 0 6px,transparent 6px 12px),rgba(255,255,255,.6)}
[data-node-id="benefits_strip"] h2{font-weight:900;font-size:1.12rem;letter-spacing:-.03em;margin:0 0 4px;color:var(--color-primary)}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-primary);opacity:.8;font-size:.92rem}
.ism-catalog .ism-sec-head{display:flex;align-items:end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:26px}
.ism-catalog h2{font-weight:900;font-size:clamp(2.4rem,5.4vw,4.6rem);letter-spacing:-.06em;line-height:.9;margin:0}
.ism-catalog h2::after{content:".";color:var(--color-accent)}
.ism-catalog .ism-sec-head p{margin:0;font-family:var(--font-accent);font-style:italic;color:var(--color-muted)}
.ism-grid{gap:26px}
.ism-card{position:relative;overflow:visible;background:var(--color-surface);border:2px solid var(--color-primary);border-radius:6px;box-shadow:6px 6px 0 var(--color-primary);transition:transform .2s ease,box-shadow .2s ease}
.ism-card:nth-child(3n+2){transform:rotate(.8deg)}
.ism-card:nth-child(3n){transform:rotate(-.6deg)}
.ism-card:hover{transform:translate(-2px,-4px) rotate(0);box-shadow:8px 10px 0 var(--color-primary)}
.ism-card::before{${TAPE};z-index:2}
.ism-card:nth-child(3n+2)::before{background:repeating-linear-gradient(45deg,rgba(255,255,255,.35) 0 6px,transparent 6px 12px),color-mix(in srgb,var(--color-yellow,#F7C844) 85%,transparent)}
.ism-card:nth-child(3n)::before{background:repeating-linear-gradient(45deg,rgba(255,255,255,.35) 0 6px,transparent 6px 12px),color-mix(in srgb,#8FA6F0 85%,transparent)}
.ism-card-media{aspect-ratio:1;border-radius:4px 4px 0 0;border-bottom:2px solid var(--color-primary);background:#FDF1C9}
.ism-card:nth-child(3n+2) .ism-card-media{background:#FBDDE8}
.ism-card:nth-child(3n) .ism-card-media{background:#DCE4FF}
.ism-card-body{padding:12px 16px 16px;background:${RULED},var(--color-surface);background-position:0 2px;gap:4px;border-radius:0 0 6px 6px}
.ism-card-cat{font-size:.68rem;font-weight:800;letter-spacing:.12em;color:var(--color-accent)}
.ism-card h3{font-weight:900;font-size:1.15rem;letter-spacing:-.03em;margin:0;line-height:1.1}
.ism-card p{color:var(--color-muted);font-size:.86rem;margin:0}
.ism-card-foot strong{font-family:var(--font-accent);font-style:italic;font-weight:600;font-size:1.3rem}
.ism-btn-sm{background:var(--color-primary);color:#fff;border-radius:999px;font-weight:800;padding:7px 16px}
.ism-btn-sm:hover{background:var(--color-accent)}
.ism-feature{position:relative;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:clamp(24px,4vw,60px);align-items:center;background:linear-gradient(90deg,transparent 54px,color-mix(in srgb,var(--color-accent) 55%,transparent) 54px 56px,transparent 56px),radial-gradient(circle,var(--color-bg) 0 8px,color-mix(in srgb,var(--color-primary) 25%,transparent) 9px,transparent 10px) 18px 40px/20px 120px repeat-y,${RULED},var(--color-surface);border:2px solid var(--color-primary);border-radius:6px;padding:clamp(28px,4vw,48px) clamp(24px,4vw,48px) clamp(28px,4vw,48px) 84px;box-shadow:10px 10px 0 var(--color-blue,#3A5BD9)}
.ism-feature-media{aspect-ratio:4/3;border:2px solid var(--color-primary);border-radius:4px;background:#DCE4FF;overflow:hidden;transform:rotate(-2deg)}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature .ism-eyebrow{color:var(--color-accent);font-weight:900;letter-spacing:.16em;font-size:.72rem}
.ism-feature .ism-eyebrow::before{content:"La favorita · "}
.ism-feature h2{font-weight:900;font-size:clamp(2.2rem,4.4vw,3.6rem);letter-spacing:-.06em;line-height:.95;margin:10px 0;width:fit-content;background:linear-gradient(transparent 60%,color-mix(in srgb,var(--color-yellow,#F7C844) 80%,transparent) 60% 92%,transparent 92%)}
.ism-feature p{color:var(--color-muted)}
.ism-feature strong{display:block;font-family:var(--font-accent);font-style:italic;font-weight:600;font-size:1.8rem;margin:8px 0 18px}
[data-node-id="story_section"]{text-align:center;background:transparent;border:0;border-radius:0;padding:clamp(40px,6vw,80px) 0}
[data-node-id="story_section"] h2{font-weight:900;font-size:clamp(2.6rem,6.4vw,5.4rem);letter-spacing:-.065em;line-height:.95;margin:0 auto 26px;max-width:13ch;text-decoration:underline wavy var(--color-blue,#3A5BD9) 5px;text-underline-offset:16px;text-decoration-skip-ink:none}
[data-node-id="story_section"] p{font-family:var(--font-accent);font-style:italic;font-size:1.3rem;line-height:1.5;color:var(--color-muted);max-width:44ch;margin:0 auto}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:26px!important;align-items:stretch}
.ism-faq{background:var(--color-surface);border:2px solid var(--color-primary);border-radius:6px;box-shadow:6px 6px 0 var(--color-primary);padding:clamp(24px,3vw,36px)}
.ism-faq h2,.ism-contact h2{font-weight:900;letter-spacing:-.05em;font-size:clamp(1.9rem,3.2vw,2.6rem)}
.ism-faq-item{border-top:2px dashed color-mix(in srgb,var(--color-primary) 35%,transparent)}
.ism-faq-item summary{font-weight:800}
.ism-faq-item summary::after{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--color-yellow,#F7C844);border:2px solid var(--color-primary);font-weight:900;font-size:1.1rem}
.ism-contact{position:relative;background:linear-gradient(to bottom right,transparent 49.6%,color-mix(in srgb,var(--color-primary) 12%,transparent) 49.6% 50.4%,transparent 50.4%) 0 0/50% 60px no-repeat,linear-gradient(to bottom left,transparent 49.6%,color-mix(in srgb,var(--color-primary) 12%,transparent) 49.6% 50.4%,transparent 50.4%) 100% 0/50% 60px no-repeat,#FFF6DF;border:2px solid var(--color-primary);border-radius:6px;padding:78px clamp(24px,3vw,36px) clamp(24px,3vw,36px);box-shadow:6px 6px 0 var(--color-accent)}
.ism-contact::after{content:"P&L";position:absolute;top:14px;right:16px;width:54px;height:62px;display:grid;place-items:center;background:var(--color-accent);color:#fff;font-weight:900;font-size:.8rem;letter-spacing:-.02em;outline:3px dashed var(--color-surface);outline-offset:-6px;transform:rotate(6deg)}
.ism-contact .ism-btn{background:var(--color-blue,#3A5BD9)}
.ism-footer{position:relative;border:0;padding:40px 0 16px}
.ism-footer::before{content:"";position:absolute;top:0;left:0;right:0;height:14px;background:linear-gradient(90deg,var(--color-primary) 1px,transparent 1px) 0 0/50px 14px repeat-x,linear-gradient(90deg,var(--color-primary) 1px,transparent 1px) 0 0/10px 7px repeat-x;border-top:2px solid var(--color-primary)}
.ism-footer strong{font-weight:900;letter-spacing:-.03em;font-size:1.05rem}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:40px 22px 48px!important;gap:30px;box-shadow:6px 6px 0 var(--color-primary)}
 .ism-hero h1{font-size:clamp(3rem,19cqi,5.6rem);text-underline-offset:10px}
 .ism-hero [data-node-id="hero_motto"]::before{width:min(100%,290px)}
 [data-node-id="benefits_strip"]{gap:26px!important}
 .ism-grid{gap:18px}
 .ism-card{box-shadow:4px 4px 0 var(--color-primary)}
 .ism-card::before{width:60px;height:18px;top:-9px}
 .ism-card h3{font-size:1rem}
 .ism-card-body{padding:10px 12px 14px}
 .ism-feature{grid-template-columns:minmax(0,1fr);padding:28px 22px 30px 64px;box-shadow:6px 6px 0 var(--color-blue,#3A5BD9);background-position:-14px 0,0 40px,0 0,0 0}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
}
`;
