// Bruma / Café · café de especialidad
// Niebla de mañana, taza vista desde arriba, notas de cata y carta a dos columnas.
export const bruma = `
.ism-header{background:color-mix(in srgb,var(--color-bg) 88%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--color-border);padding:14px 0}
.ism-brand{font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.3rem;letter-spacing:-.01em}
.ism-logo-mark{background:var(--color-primary);color:var(--color-crema,#E9D3B0);border-radius:50%;font-family:var(--font-display);font-style:italic;font-weight:600}
.ism-nav a{font-size:.92rem;color:var(--color-muted)}
.ism-nav a:hover{color:var(--color-primary)}
.ism-nav a.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;padding:10px 20px;font-weight:600}
.ism-hero{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);align-items:center;gap:clamp(24px,5vw,72px);min-height:520px;padding:clamp(32px,5vw,64px);border:0;border-radius:32px;background:radial-gradient(ellipse 60% 70% at 18% 10%,rgba(255,255,255,.75),transparent 70%),radial-gradient(ellipse 50% 60% at 90% 100%,rgba(255,255,255,.5),transparent 70%),linear-gradient(160deg,#E7DCCB,#F2EADF 60%,#E9DFD0)}
.ism-hero .ism-eyebrow{color:var(--color-accent);letter-spacing:.22em;font-size:.72rem;font-weight:700}
.ism-hero .ism-eyebrow::before{content:"";display:inline-block;width:28px;height:1px;background:currentColor;vertical-align:middle;margin-right:10px}
.ism-hero h1{font-family:var(--font-display);font-weight:300;font-style:italic;color:var(--color-primary);font-size:clamp(3.2rem,8vw,7rem);line-height:.92;letter-spacing:-.045em;margin:16px 0 0;text-wrap:balance}
.ism-hero .ism-lead{font-size:1.08rem;color:var(--color-muted);max-width:40ch;margin-top:18px}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;font-weight:600;padding:12px 26px}
.ism-btn:hover{background:var(--color-accent);transform:translateY(-1px)}
.ism-btn-ghost{color:var(--color-primary);border-bottom:1px solid currentColor;border-radius:0;padding-inline:2px;font-weight:600}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;gap:22px;background:transparent;border:0;padding:0;text-align:center}
.ism-hero [data-node-id="hero_motto"]::before{content:"";width:min(100%,330px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,#F1DFC3 0 9%,#C99466 10% 12%,#EBD5B2 13% 17%,#A9693F 18% 21%,#7B4528 22% 52%,#5E321C 53% 55%,#FBF7F0 56% 64%,#E6DACA 65% 66%,#FBF7F0 67% 70%,transparent 71%);box-shadow:0 34px 60px -30px rgba(43,29,22,.55);animation:ismSteam 9s ease-in-out infinite}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-display);font-style:italic;font-weight:400;color:var(--color-primary);font-size:clamp(1.4rem,2.3vw,1.9rem);letter-spacing:-.02em;margin:0}
@keyframes ismSteam{50%{transform:rotate(8deg) scale(1.01)}}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:0!important;border-block:1px solid var(--color-border)}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:nota;background:transparent;border:0;border-radius:0;padding:26px clamp(16px,3vw,34px)}
[data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:1px solid var(--color-border)}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"0" counter(nota);display:block;font-family:var(--font-display);font-style:italic;color:var(--color-accent);font-size:1rem;margin-bottom:6px}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:500;font-size:1.5rem;letter-spacing:-.02em;margin:0 0 6px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.95rem}
[data-node-id="menu_intro"]{background:var(--color-primary);color:var(--color-bg);border:0;border-radius:0;padding:clamp(56px,8vw,110px) 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
[data-node-id="story_section"]{background:transparent;border:0;border-radius:0;padding:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:clamp(24px,5vw,80px);align-items:end}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-style:italic;font-weight:300;color:var(--color-crema,#E9D3B0);font-size:clamp(2.4rem,5.4vw,4.6rem);line-height:.95;letter-spacing:-.04em;margin:0}
[data-node-id="story_section"] p{margin:0;font-size:1.12rem;line-height:1.65;opacity:.85;max-width:46ch}
.ism-catalog .ism-sec-head{border-bottom:1px solid var(--color-primary);padding-bottom:14px;margin-bottom:6px}
.ism-catalog h2{font-family:var(--font-display);font-weight:400;font-size:clamp(2.2rem,4.4vw,3.6rem);letter-spacing:-.04em}
.ism-catalog .ism-sec-head p{color:var(--color-muted);font-style:italic;font-family:var(--font-display)}
.ism-grid{column-gap:clamp(24px,4vw,56px);row-gap:0}
.ism-card{display:grid;grid-template-columns:96px minmax(0,1fr);gap:18px;align-items:center;background:transparent;border:0;border-bottom:1px dashed var(--color-border);border-radius:0;padding:20px 0}
.ism-card:hover{transform:none}
.ism-card-media{aspect-ratio:1;border-radius:50%;background:var(--color-surface);box-shadow:0 0 0 1px var(--color-border)}
.ism-card-media .menu-index,.menu-index{display:grid;place-items:center;height:100%;font-family:var(--font-display);font-style:italic;font-size:1.8rem;color:var(--color-accent)}
.ism-card-body{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;column-gap:12px;row-gap:4px;padding:0}
.ism-card-cat{grid-column:1/-1;font-size:.68rem;letter-spacing:.16em;text-transform:uppercase;color:var(--color-accent);font-weight:700}
.ism-card h3{font-family:var(--font-display);font-weight:500;font-size:1.32rem;letter-spacing:-.02em;margin:0}
.ism-card p{grid-column:1/-1;margin:0;color:var(--color-muted);font-size:.9rem}
.ism-card .ism-var-list{grid-column:1/-1}
.ism-card-foot{display:contents}
.ism-card-foot strong{grid-row:2;grid-column:2;font-family:var(--font-display);font-style:italic;font-weight:500;font-size:1.25rem;color:var(--color-primary);white-space:nowrap}
.ism-btn-sm{grid-column:1/-1;justify-self:start;margin-top:8px;background:transparent;color:var(--color-primary);border:1px solid var(--color-primary);border-radius:999px;font-weight:600;padding:6px 16px}
.ism-btn-sm:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-card:hover .ism-prod-img{transform:rotate(-6deg) scale(1.06)}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)!important;gap:clamp(24px,5vw,72px)!important;align-items:start}
.ism-contact{background:var(--color-surface);border:1px solid var(--color-border);border-radius:24px;padding:clamp(24px,3vw,36px)}
.ism-contact h2,.ism-faq h2{font-family:var(--font-display);font-weight:400;font-size:clamp(1.8rem,3vw,2.4rem);letter-spacing:-.03em}
.ism-contact .ism-actions{margin-top:18px}
.ism-faq{background:transparent;border:0;border-radius:0;padding:0}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{font-weight:600}
.ism-faq-item summary::after{font-family:var(--font-display);color:var(--color-accent)}
.ism-footer{background:var(--color-primary);color:var(--color-bg);border:0;padding:44px 0 36px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-footer strong{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:1.4rem;color:var(--color-crema,#E9D3B0)}
.ism-footer .ism-muted{color:var(--color-bg);opacity:.65}
.ism-page{padding-bottom:0!important}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:30px 22px!important;border-radius:24px}
 .ism-hero [data-node-id="hero_motto"]::before{width:220px}
 [data-node-id="benefits_strip"]>.ism-text-block{padding:18px 4px}
 [data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:0;border-top:1px solid var(--color-border)}
 [data-node-id="story_section"]{grid-template-columns:minmax(0,1fr)}
 .ism-grid{grid-template-columns:minmax(0,1fr)!important}
 .ism-card{grid-template-columns:72px minmax(0,1fr);gap:14px}
}
`;
