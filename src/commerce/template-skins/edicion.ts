// Edición / 08 · moda editorial
// Portada de revista: número gigante en contorno, cita destacada, letra capital y looks numerados.
export const edicion = `
.ism-header{background:var(--color-bg);border:0;border-bottom:1px solid var(--color-primary);padding:12px 0}
.ism-brand{font-family:var(--font-display);font-weight:700;font-style:italic;font-size:1.4rem;letter-spacing:-.03em}
.ism-logo-mark{background:var(--color-accent);color:#fff;border-radius:0;font-family:var(--font-display);font-style:italic}
.ism-nav a{font-size:.76rem;letter-spacing:.16em;text-transform:uppercase;font-weight:600}
.ism-nav a.ism-buy{color:var(--color-accent)}
.ism-nav a.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:0;padding:10px 18px}
.ism-hero{grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:end;gap:clamp(24px,4vw,56px);min-height:540px;padding:clamp(28px,4vw,48px) 0;background:transparent;border:0;border-bottom:1px solid var(--color-primary);border-radius:0}
.ism-hero::before{content:"08";position:absolute;z-index:0;right:-1%;top:-4%;font-family:var(--font-display);font-weight:800;font-size:clamp(14rem,32vw,28rem);line-height:.8;letter-spacing:-.06em;color:transparent;-webkit-text-stroke:1.5px var(--color-primary);opacity:.16;pointer-events:none}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{display:flex;gap:14px;align-items:center;font-size:.72rem;letter-spacing:.24em;font-weight:700;color:var(--color-accent);margin:0}
.ism-hero .ism-eyebrow::after{content:"";flex:1;height:1px;background:var(--color-primary)}
.ism-hero h1{font-family:var(--font-display);font-weight:800;font-size:clamp(3rem,18cqi,10rem);line-height:.84;letter-spacing:-.06em;margin:22px 0 0;color:var(--color-primary);overflow-wrap:normal}
.ism-hero .ism-lead{font-family:var(--font-display);font-style:italic;font-size:1.2rem;color:var(--color-primary);max-width:34ch;margin-top:22px}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:0;font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:.74rem;padding:14px 26px}
.ism-btn:hover{background:var(--color-accent)}
.ism-btn-ghost{border-radius:0;color:var(--color-primary);border:1px solid var(--color-primary);letter-spacing:.14em;text-transform:uppercase;font-size:.74rem;font-weight:700}
.ism-btn-ghost:hover{background:var(--color-primary);color:var(--color-bg)}
.ism-hero [data-node-id="hero_motto"]{position:relative;z-index:1;align-self:end;background:transparent;border:0;border-left:3px solid var(--color-accent);border-radius:0;padding:4px 0 4px 22px}
.ism-hero [data-node-id="hero_motto"]::before{content:"“";display:block;height:.5em;font-family:var(--font-display);font-size:7rem;line-height:.75;color:var(--color-accent)}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(1.8rem,3.2vw,2.8rem);line-height:1.05;letter-spacing:-.03em;margin:0}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:0!important;background:var(--color-primary);color:var(--color-bg);padding:18px 0;margin-top:-20px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
[data-node-id="benefits_strip"]>.ism-text-block{background:transparent;border:0;border-radius:0;padding:2px 20px;text-align:center}
[data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:1px solid rgba(244,241,236,.25)}
[data-node-id="benefits_strip"] h2{color:var(--color-bg);font-family:var(--font-body);font-size:.76rem;letter-spacing:.22em;text-transform:uppercase;font-weight:700;margin:0 0 4px}
[data-node-id="benefits_strip"] h2::before{content:"● ";color:var(--color-accent)}
[data-node-id="benefits_strip"] p{margin:0;font-size:.86rem;opacity:.7}
[data-node-id="editorial_pair"]{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)!important;gap:clamp(28px,5vw,72px)!important;align-items:start}
[data-node-id="story_section"]{position:sticky;top:96px;background:transparent;border:0;border-top:3px solid var(--color-primary);border-radius:0;padding:24px 0 0}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-weight:700;font-size:clamp(2.2rem,4vw,3.4rem);line-height:.95;letter-spacing:-.04em;margin:0 0 22px}
[data-node-id="story_section"] p{font-size:1.05rem;line-height:1.75;margin:0}
[data-node-id="story_section"] p::first-letter{float:left;font-family:var(--font-display);font-weight:800;font-size:4.6rem;line-height:.8;padding:6px 10px 0 0;color:var(--color-accent)}
.ism-feature{grid-template-columns:minmax(0,1fr);gap:0;background:transparent;border:0;border-radius:0;padding:0}
.ism-feature-media{position:relative;aspect-ratio:4/5;background:var(--color-surface)}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature-media::after{content:"Portada";position:absolute;top:18px;left:18px;background:var(--color-accent);color:#fff;font-size:.7rem;letter-spacing:.2em;text-transform:uppercase;font-weight:700;padding:6px 10px}
.ism-feature-body{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 20px;align-items:end;padding:18px 0 0;border-top:1px solid var(--color-primary);margin-top:14px}
.ism-feature .ism-eyebrow{grid-column:1/-1;font-size:.7rem;letter-spacing:.24em;color:var(--color-accent);font-weight:700;margin:0}
.ism-feature h2{grid-row:2;font-family:var(--font-display);font-weight:700;font-size:clamp(1.8rem,3vw,2.6rem);letter-spacing:-.03em;margin:0}
.ism-feature p{grid-row:3;margin:0;color:var(--color-muted)}
.ism-feature strong{grid-column:2;grid-row:2;justify-self:end;font-family:var(--font-display);font-size:1.5rem;font-weight:600}
.ism-feature .ism-btn{grid-column:2;grid-row:3;justify-self:end}
.ism-catalog .ism-sec-head{border-top:3px solid var(--color-primary);padding-top:14px;margin-bottom:22px}
.ism-catalog h2{font-family:var(--font-display);font-weight:800;font-size:clamp(2.6rem,6vw,5rem);letter-spacing:-.05em;line-height:.9;margin:0}
.ism-catalog .ism-sec-head p{font-family:var(--font-display);font-style:italic;color:var(--color-muted)}
.ism-grid{gap:clamp(18px,3vw,40px);align-items:start}
.ism-card{counter-increment:look;background:transparent;border:0;border-radius:0}
.ism-card:nth-child(3n+2){margin-top:clamp(0px,6vw,90px)}
.ism-card:hover{transform:none}
.ism-card-media{position:relative;aspect-ratio:3/4;background:var(--color-surface)}
.ism-prod-img{filter:grayscale(1) contrast(1.05);transition:filter .5s ease,transform .6s cubic-bezier(.2,.8,.2,1)}
.ism-card:hover .ism-prod-img{filter:none}
.ism-card-media::after{content:counter(look,decimal-leading-zero);position:absolute;left:14px;bottom:8px;font-family:var(--font-display);font-weight:800;font-size:3.4rem;line-height:1;letter-spacing:-.04em;color:var(--color-accent)}
.ism-card-body{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 14px;padding:12px 0 0;margin-top:12px;border-top:1px solid var(--color-primary)}
.ism-card-cat{grid-column:1/-1;font-size:.66rem;letter-spacing:.24em;color:var(--color-accent);font-weight:700}
.ism-card h3{font-family:var(--font-display);font-weight:600;font-size:1.25rem;letter-spacing:-.02em;margin:0}
.ism-card p{grid-column:1/-1;margin:0;color:var(--color-muted);font-size:.86rem}
.ism-card .ism-var-list{grid-column:1/-1}
.ism-card-foot{display:contents}
.ism-card-foot strong{grid-row:2;grid-column:2;font-weight:700;font-size:.95rem;white-space:nowrap}
.ism-btn-sm{grid-column:1/-1;justify-self:start;margin-top:6px;background:transparent;color:var(--color-primary);border-radius:0;padding:0 2px;font-size:.72rem;letter-spacing:.2em;text-transform:uppercase;font-weight:700;text-decoration:underline;text-decoration-color:var(--color-accent);text-underline-offset:5px}
.ism-btn-sm:hover{color:var(--color-accent)}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:clamp(24px,5vw,72px)!important;align-items:start}
.ism-faq{background:transparent;border:0;border-top:3px solid var(--color-primary);border-radius:0;padding:14px 0 0}
.ism-faq h2,.ism-contact h2{font-family:var(--font-display);font-weight:800;letter-spacing:-.04em;font-size:clamp(1.9rem,3vw,2.6rem)}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary::after{color:var(--color-accent)}
.ism-contact{background:var(--color-primary);color:var(--color-bg);border:0;border-radius:0;padding:clamp(28px,3.5vw,44px)}
.ism-contact h2{color:var(--color-bg)}
.ism-contact p{color:var(--color-bg);opacity:.75}
.ism-contact .ism-btn{background:var(--color-accent);color:#fff}
.ism-contact .ism-btn:hover{background:var(--color-bg);color:var(--color-primary)}
.ism-footer{background:var(--color-primary);color:var(--color-bg);border:0;padding:48px 0 40px;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-footer strong{font-family:var(--font-display);font-style:italic;font-weight:700;font-size:clamp(1.3rem,3vw,2.1rem);letter-spacing:-.03em}
.ism-footer .ism-muted{color:var(--color-bg);opacity:.6}
.ism-page{padding-bottom:0!important}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:28px 0 36px!important;gap:30px}
 .ism-hero::before{font-size:12rem;top:auto;bottom:-2%;right:-6%}
 .ism-hero h1{font-size:clamp(3rem,22cqi,6rem)}
 [data-node-id="benefits_strip"]{margin-top:0;padding:8px 0}
 [data-node-id="benefits_strip"]>.ism-text-block{padding:12px 0}
 [data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:0;border-top:1px solid rgba(244,241,236,.25)}
 [data-node-id="story_section"]{position:static}
 .ism-feature-body{grid-template-columns:minmax(0,1fr)}
 .ism-feature h2,.ism-feature p,.ism-feature strong,.ism-feature .ism-btn{grid-column:1;grid-row:auto;justify-self:start}
 .ism-card:nth-child(3n+2){margin-top:0}
 .ism-card:nth-child(2n){margin-top:40px}
 .ism-card-media::after{font-size:2.3rem}
 .ism-card-body{grid-template-columns:minmax(0,1fr)}
 .ism-card h3{font-size:1.05rem}
 .ism-card-foot strong{grid-row:auto;grid-column:1}
}
`;
