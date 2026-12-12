// Materia · cosmética
// Laboratorio sensorial: una forma suave que respira, burbujas, cristal esmerilado y frascos en arco.
export const materia = `
.ism-header{background:color-mix(in srgb,var(--color-bg) 82%,transparent);backdrop-filter:blur(14px);border-bottom:1px solid var(--color-border);padding:14px 0}
.ism-brand{font-family:var(--font-display);font-weight:400;font-size:1.45rem;letter-spacing:-.02em}
.ism-logo-mark{background:radial-gradient(circle at 32% 28%,#fff,var(--color-blush,#F2C6C2) 55%,var(--color-accent));color:var(--color-primary);border-radius:50%;font-family:var(--font-display)}
.ism-nav a{font-size:.9rem;color:var(--color-muted)}
.ism-nav a:hover{color:var(--color-primary)}
.ism-nav a.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;padding:10px 20px;font-weight:600}
.ism-hero{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:center;gap:clamp(24px,4vw,64px);min-height:560px;padding:clamp(32px,5vw,72px);border:0;border-radius:40px;background:radial-gradient(circle at 12% 18%,#FFF8F4 0,transparent 42%),radial-gradient(circle at 88% 16%,var(--color-lilac,#DCCDEB) 0,transparent 42%),radial-gradient(circle at 68% 100%,var(--color-sage,#C9D6C0) 0,transparent 46%),linear-gradient(140deg,#F8DCD6,#F3D3CF 45%,#EBD8E6)}
.ism-hero .ism-eyebrow{display:inline-block;background:rgba(255,255,255,.55);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.85);border-radius:999px;padding:7px 14px;font-size:.7rem;letter-spacing:.2em;font-weight:700;color:var(--color-accent);margin:0}
.ism-hero h1{font-family:var(--font-display);font-weight:300;font-size:clamp(3.6rem,9vw,8rem);line-height:.9;letter-spacing:-.05em;margin:20px 0 0;color:var(--color-primary)}
.ism-hero .ism-lead{color:var(--color-muted);font-size:1.08rem;max-width:38ch;margin-top:18px}
.ism-btn{background:var(--color-primary);color:var(--color-bg);border-radius:999px;font-weight:600;padding:13px 26px}
.ism-btn:hover{background:var(--color-accent);transform:translateY(-1px)}
.ism-btn-ghost{background:rgba(255,255,255,.55);border:1px solid rgba(255,255,255,.9);color:var(--color-primary);border-radius:999px;font-weight:600}
.ism-btn-ghost:hover{background:#fff}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:grid;place-items:center;min-height:380px;background:transparent;border:0;padding:0}
.ism-hero [data-node-id="hero_motto"]::before{content:"";position:absolute;width:min(100%,360px);aspect-ratio:1;background:radial-gradient(circle at 32% 28%,rgba(255,255,255,.95),transparent 30%),radial-gradient(circle at 70% 75%,rgba(181,86,110,.45),transparent 55%),linear-gradient(150deg,#F7C9C4,#E7A2A9 55%,#C97F95);border-radius:62% 38% 46% 54%/52% 44% 56% 48%;box-shadow:inset -18px -24px 50px rgba(120,40,70,.25),0 40px 80px -40px rgba(120,40,70,.55);animation:ismBlob 14s ease-in-out infinite}
@keyframes ismBlob{33%{border-radius:40% 60% 58% 42%/45% 58% 42% 55%;transform:rotate(8deg)}66%{border-radius:55% 45% 38% 62%/60% 40% 60% 40%;transform:rotate(-6deg)}}
.ism-hero [data-node-id="hero_motto"]::after{content:"";position:absolute;width:74px;aspect-ratio:1;right:10%;top:6%;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,rgba(255,255,255,.25) 45%,rgba(201,214,192,.75));box-shadow:0 10px 30px -10px rgba(65,47,54,.4);animation:ismFloat 7s ease-in-out infinite}
@keyframes ismFloat{50%{transform:translateY(-14px)}}
.ism-hero [data-node-id="hero_motto"] h2{position:relative;z-index:1;margin:0;padding:14px 26px;border-radius:999px;background:rgba(255,255,255,.55);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.85);font-family:var(--font-display);font-style:italic;font-weight:400;font-size:clamp(1.2rem,2vw,1.6rem);color:var(--color-primary);text-align:center}
[data-node-id="benefits_strip"]{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:16px!important}
[data-node-id="benefits_strip"]>.ism-text-block{position:relative;background:var(--color-surface);border:1px solid var(--color-border);border-radius:28px;padding:22px 22px 22px 78px}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"";position:absolute;left:22px;top:22px;width:40px;height:40px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,var(--color-blush,#F2C6C2) 70%)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2)::before{background:radial-gradient(circle at 35% 30%,#fff,var(--color-sage,#C9D6C0) 70%)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3)::before{background:radial-gradient(circle at 35% 30%,#fff,var(--color-lilac,#DCCDEB) 70%)}
[data-node-id="benefits_strip"] h2{font-family:var(--font-display);font-weight:500;font-size:1.22rem;letter-spacing:-.01em;margin:0 0 4px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.92rem;line-height:1.5}
.ism-feature{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:clamp(24px,5vw,72px);align-items:center;background:transparent;border:0;border-radius:0;padding:0}
.ism-feature-media{overflow:hidden;justify-self:center;width:100%;max-width:420px;aspect-ratio:4/5;border-radius:999px 999px 32px 32px;background:linear-gradient(170deg,#FBE4DE,#EBC3C3);box-shadow:0 40px 70px -40px rgba(120,40,70,.5)}
.ism-feature-media img{width:100%;height:100%;object-fit:cover;mix-blend-mode:multiply}
.ism-feature .ism-eyebrow{color:var(--color-accent);letter-spacing:.22em;font-size:.72rem;font-weight:700}
.ism-feature h2{font-family:var(--font-display);font-weight:300;font-size:clamp(2.6rem,5vw,4.4rem);letter-spacing:-.04em;line-height:.95;margin:12px 0}
.ism-feature p{color:var(--color-muted);max-width:40ch}
.ism-feature strong{display:block;font-family:var(--font-display);font-size:1.6rem;font-weight:400;margin:14px 0 18px}
.ism-catalog .ism-sec-head{margin-bottom:22px}
.ism-catalog h2{font-family:var(--font-display);font-weight:300;font-size:clamp(2.4rem,5vw,4rem);letter-spacing:-.04em}
.ism-catalog h2::before{content:"";display:inline-block;width:.5em;height:.5em;border-radius:50%;background:linear-gradient(150deg,var(--color-blush,#F2C6C2),var(--color-accent));margin-right:.25em;vertical-align:.05em}
.ism-grid{gap:clamp(16px,2.4vw,28px)}
.ism-card{background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius-card,28px);padding:10px 10px 18px}
.ism-card:hover{transform:translateY(-6px);box-shadow:0 30px 50px -30px rgba(120,40,70,.45)}
.ism-card-media{aspect-ratio:4/5;border-radius:999px 999px 20px 20px;background:linear-gradient(170deg,#FBE4DE,#F0CFCB)}
.ism-card:nth-child(3n+2) .ism-card-media{background:linear-gradient(170deg,#EEF2E8,#D3DDCB)}
.ism-card:nth-child(3n) .ism-card-media{background:linear-gradient(170deg,#F2ECF7,#DCCDEB)}
.ism-prod-img{mix-blend-mode:multiply}
.ism-card-body{padding:16px 10px 0;gap:4px}
.ism-card-cat{font-size:.66rem;letter-spacing:.16em;color:var(--color-accent);font-weight:700}
.ism-card h3{font-family:var(--font-display);font-weight:500;font-size:1.35rem;letter-spacing:-.02em;margin:0}
.ism-card p{color:var(--color-muted);font-size:.88rem;margin:0}
.ism-card-foot{padding-top:14px}
.ism-card-foot strong{font-family:var(--font-display);font-size:1.2rem;font-weight:500}
.ism-btn-sm{background:var(--color-primary);color:var(--color-bg);border-radius:999px;padding:8px 18px;font-weight:600}
.ism-btn-sm:hover{background:var(--color-accent)}
[data-node-id="story_section"]{text-align:center;background:radial-gradient(circle at 50% 50%,#FBE4DE,transparent 62%);border:0;border-radius:0;padding:clamp(48px,7vw,96px) 0}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-weight:300;font-style:italic;font-size:clamp(2.4rem,5vw,4.2rem);letter-spacing:-.03em;line-height:1;max-width:18ch;margin:0 auto}
[data-node-id="story_section"] p{max-width:50ch;margin:18px auto 0;font-size:1.08rem;line-height:1.7;color:var(--color-muted)}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)!important;gap:clamp(24px,4vw,56px)!important;align-items:start}
.ism-contact{background:linear-gradient(150deg,#F8DCD6,#EBD8E6);border:0;border-radius:32px;padding:clamp(26px,3.5vw,40px)}
.ism-contact h2,.ism-faq h2{font-family:var(--font-display);font-weight:400;font-size:clamp(1.8rem,3vw,2.4rem);letter-spacing:-.03em}
.ism-faq{background:transparent;border:0;border-radius:0;padding:0}
.ism-faq-item{background:var(--color-surface);border:1px solid var(--color-border);border-radius:20px;padding:0 20px;margin-top:10px}
.ism-faq-item summary::after{color:var(--color-accent)}
.ism-footer{border-top:1px solid var(--color-border);padding:40px 0}
.ism-footer strong{font-family:var(--font-display);font-weight:400;font-size:1.3rem}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:30px 22px!important;border-radius:28px}
 .ism-hero [data-node-id="hero_motto"]{min-height:270px}
 .ism-hero [data-node-id="hero_motto"]::before{width:250px}
 [data-node-id="benefits_strip"]>.ism-text-block{padding:18px 18px 18px 72px}
 .ism-feature{grid-template-columns:minmax(0,1fr)}
 .ism-feature-media{max-width:300px}
 .ism-card{padding:8px 8px 14px}
 .ism-card-body{padding:12px 6px 0}
 .ism-card h3{font-size:1.08rem}
 .ism-card-foot{flex-direction:column;align-items:flex-start}
}
`;
