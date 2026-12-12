// Áurea · joyería de autor
// Vitrina de terciopelo oscuro, título con brillo de oro, anillo con piedra y piezas numeradas.
export const aurea = `
.ism-page{padding-top:0!important;padding-bottom:0!important}
.ism-header{background:var(--color-primary);color:#F4EAD6;border:0;padding:16px 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-brand{font-family:var(--font-display);font-weight:400;font-size:1.3rem;letter-spacing:.3em;text-transform:uppercase;color:#F4EAD6}
.ism-logo-mark{background:transparent;color:var(--color-gold-light,#E8CF8F);border:1px solid var(--color-gold-light,#E8CF8F);border-radius:50%;font-family:var(--font-display);font-weight:400;letter-spacing:0}
.ism-nav a{color:#F4EAD6;opacity:.78;font-size:.78rem;letter-spacing:.14em;text-transform:uppercase}
.ism-nav a:hover{opacity:1}
.ism-nav a.ism-buy{color:var(--color-gold-light,#E8CF8F)}
.ism-nav a.ism-btn{opacity:1;background:linear-gradient(135deg,#F3DCA0,#A9822F);color:var(--color-primary);border-radius:0;padding:10px 20px;font-weight:700}
.ism-hero{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:center;gap:clamp(24px,5vw,72px);min-height:600px;margin-top:calc(-1*clamp(40px,6vw,84px));padding:clamp(48px,6vw,96px) 0;border:0;border-radius:0;color:#F4EAD6;background:radial-gradient(ellipse 42% 62% at 74% 48%,rgba(232,207,143,.2),transparent 70%),var(--color-primary);box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
.ism-hero .ism-eyebrow{color:var(--color-gold-light,#E8CF8F);letter-spacing:.34em;font-size:.72rem;font-weight:600}
.ism-hero h1{font-family:var(--font-display);font-weight:300;font-size:clamp(4rem,11vw,9.5rem);line-height:.9;letter-spacing:-.045em;margin:22px 0 0;padding-bottom:.06em;background:linear-gradient(100deg,#B8913F 0%,#F6E2A8 28%,#C79B45 50%,#F3DCA0 72%,#9C762B 100%) 0 0/200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:ismShine 9s ease-in-out infinite}
@keyframes ismShine{50%{background-position:100% 0}}
.ism-hero .ism-lead{color:#F4EAD6;opacity:.72;max-width:38ch;font-size:1.05rem;margin-top:20px}
.ism-btn{background:linear-gradient(135deg,#F3DCA0,#A9822F);color:var(--color-primary);border-radius:0;font-weight:700;letter-spacing:.1em;text-transform:uppercase;font-size:.78rem;padding:14px 28px}
.ism-btn:hover{filter:brightness(1.08);transform:translateY(-1px)}
.ism-btn-ghost{color:#F4EAD6;border:1px solid rgba(244,234,214,.4);border-radius:0;letter-spacing:.1em;text-transform:uppercase;font-size:.78rem;font-weight:600}
.ism-btn-ghost:hover{border-color:var(--color-gold-light,#E8CF8F);color:var(--color-gold-light,#E8CF8F)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;gap:30px;padding:66px 0 0;background:transparent;border:0;text-align:center}
.ism-hero [data-node-id="hero_motto"]::before{content:"";width:min(100%,250px);aspect-ratio:1;border-radius:50%;background:conic-gradient(from 210deg,#8A6A2A,#F6E2A8,#B8913F,#FFF2C8,#9C762B,#E8CF8F,#8A6A2A);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 20px),#000 calc(100% - 19px));mask:radial-gradient(farthest-side,transparent calc(100% - 20px),#000 calc(100% - 19px));filter:drop-shadow(0 30px 40px rgba(0,0,0,.5))}
.ism-hero [data-node-id="hero_motto"]::after{content:"";position:absolute;top:0;left:50%;width:92px;height:80px;margin-left:-46px;clip-path:polygon(22% 0,78% 0,100% 32%,50% 100%,0 32%);background:linear-gradient(118deg,#FFFFFF 0 18%,#D5E6F0 18% 36%,#F7FBFF 36% 52%,#B9D0DE 52% 70%,#EEF6FB 70%);animation:ismGlint 5s ease-in-out infinite}
@keyframes ismGlint{50%{filter:brightness(1.25) drop-shadow(0 0 14px rgba(255,255,255,.7))}}
.ism-hero [data-node-id="hero_motto"] h2{font-family:var(--font-display);font-style:italic;font-weight:300;color:#F4EAD6;font-size:clamp(1.4rem,2.3vw,1.9rem);letter-spacing:-.01em;margin:0}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:clamp(20px,4vw,56px)!important;text-align:center}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:aurea;background:transparent;border:0;border-radius:0;padding:0}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:counter(aurea,upper-roman);display:block;font-family:var(--font-display);font-size:1rem;color:var(--color-accent);letter-spacing:.2em;margin-bottom:10px}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:400;font-size:1.4rem;letter-spacing:-.01em;margin:0 0 6px}
[data-node-id="benefits_strip"] p{margin:0 auto;max-width:28ch;color:var(--color-muted);font-size:.93rem}
.ism-feature{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:0;align-items:stretch;background:var(--color-surface);border:1px solid var(--color-border);border-radius:0;padding:0;box-shadow:0 40px 80px -50px rgba(28,24,19,.55)}
.ism-feature-media{background:radial-gradient(ellipse 60% 55% at 50% 42%,#FFFDF6,#EADFCB 70%,#D9CBB1);padding:clamp(24px,4vw,56px);display:grid;place-items:center}
.ism-feature-media img{mix-blend-mode:multiply;max-height:420px;object-fit:contain}
.ism-feature-body{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:14px;padding:clamp(28px,5vw,72px);border-left:1px solid var(--color-border)}
.ism-feature .ism-eyebrow{color:var(--color-accent);letter-spacing:.3em;font-size:.7rem;font-weight:700;margin:0}
.ism-feature h2{font-family:var(--font-display);font-weight:300;font-size:clamp(2.2rem,4vw,3.6rem);line-height:1;letter-spacing:-.03em;margin:0}
.ism-feature p{color:var(--color-muted);margin:0}
.ism-feature strong{font-family:var(--font-display);font-weight:400;font-size:1.6rem;color:var(--color-accent)}
.ism-catalog .ism-sec-head{flex-direction:column;align-items:center;text-align:center;margin-bottom:30px}
.ism-catalog h2{font-family:var(--font-display);font-weight:300;font-size:clamp(2.4rem,5vw,4rem);letter-spacing:-.03em;margin:0}
.ism-catalog h2::after{content:"◆";display:block;font-size:.6rem;color:var(--color-accent);margin-top:14px}
.ism-catalog .ism-sec-head p{color:var(--color-muted)}
.ism-grid{gap:clamp(18px,3vw,40px)}
.ism-card{counter-increment:pieza;background:transparent;border:0;border-radius:0;text-align:center}
.ism-card:hover{transform:none}
.ism-card-media{position:relative;aspect-ratio:4/5;background:radial-gradient(ellipse 70% 60% at 50% 45%,#FFFDF6,#EDE3D1 75%);outline:1px solid var(--color-border);outline-offset:-12px;transition:outline-color .3s ease}
.ism-card:hover .ism-card-media{outline-color:var(--color-accent)}
.ism-card-media::before{content:"Nº " counter(pieza,decimal-leading-zero);position:absolute;top:24px;left:26px;z-index:2;font-family:var(--font-display);font-style:italic;font-size:.85rem;color:var(--color-accent)}
.ism-prod-img{mix-blend-mode:multiply}
.ism-card-body{padding:18px 6px 0;align-items:center;gap:6px}
.ism-card-cat{font-size:.66rem;letter-spacing:.3em;color:var(--color-muted)}
.ism-card h3{font-family:var(--font-display);font-weight:400;font-size:1.4rem;letter-spacing:-.01em;margin:0}
.ism-card p{color:var(--color-muted);font-size:.88rem;margin:0}
.ism-card-foot{flex-direction:column;justify-content:center;gap:4px;padding-top:6px}
.ism-card-foot strong{font-family:var(--font-display);font-size:1.15rem;font-weight:500;letter-spacing:.04em}
.ism-btn-sm{background:transparent;color:var(--color-primary);border-radius:0;padding:4px 6px;letter-spacing:.22em;text-transform:uppercase;font-size:.7rem;font-weight:700;text-decoration:underline;text-decoration-color:var(--color-accent);text-underline-offset:6px}
.ism-btn-sm:hover{color:var(--color-accent)}
[data-node-id="story_section"]{text-align:center;background:var(--color-primary);color:#F4EAD6;border:0;border-radius:0;padding:clamp(64px,9vw,120px) 0;box-shadow:0 0 0 100vmax var(--color-primary);clip-path:inset(0 -100vmax)}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-weight:300;font-style:italic;font-size:clamp(2.4rem,5.5vw,4.6rem);letter-spacing:-.03em;line-height:1;margin:0 auto;max-width:16ch;color:var(--color-gold-light,#E8CF8F)}
[data-node-id="story_section"] p{color:#F4EAD6;max-width:52ch;margin:22px auto 0;font-size:1.08rem;line-height:1.7;opacity:.8}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)!important;gap:clamp(24px,5vw,72px)!important;align-items:start}
.ism-contact{background:var(--color-surface);border:1px solid var(--color-border);border-radius:0;padding:clamp(28px,3.5vw,44px);outline:1px solid var(--color-border);outline-offset:-10px}
.ism-contact h2,.ism-faq h2{font-family:var(--font-display);font-weight:300;font-size:clamp(1.9rem,3vw,2.6rem);letter-spacing:-.02em}
.ism-faq{background:transparent;border:0;border-radius:0;padding:0}
.ism-faq-item summary::after{color:var(--color-accent);font-family:var(--font-display)}
.ism-footer{text-align:center;border-top:1px solid var(--color-border);padding:44px 0 40px}
.ism-footer strong{font-family:var(--font-display);font-weight:400;font-size:1.15rem;letter-spacing:.06em}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-brand{letter-spacing:.2em;font-size:1.05rem}
 .ism-hero{min-height:0;padding:44px 0 56px!important;text-align:center;gap:40px}
 .ism-hero .ism-actions{justify-content:center}
 .ism-hero .ism-lead{margin-inline:auto}
 .ism-hero [data-node-id="hero_motto"]::before{width:180px}
 [data-node-id="benefits_strip"]{gap:28px!important}
 .ism-feature{grid-template-columns:minmax(0,1fr)}
 .ism-feature-body{border-left:0;border-top:1px solid var(--color-border)}
 .ism-card h3{font-size:1.12rem}
 .ism-card-media::before{top:18px;left:18px;font-size:.75rem}
 .ism-btn-sm{letter-spacing:.14em}
}
`;
