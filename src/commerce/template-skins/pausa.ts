// Pausa · bienestar
// Calma: luz difusa durazno y lavanda, un círculo que respira, formas orgánicas y tipografía ligera en cursiva.
const SAGE = "var(--color-accent)";
const PEACH = "var(--color-accent-2)";
const LAV = "var(--color-lavender,#CFC7E8)";
export const pausa = `
body{background:radial-gradient(60vmax 40vmax at 0 0,color-mix(in srgb,${PEACH} 45%,transparent),transparent 70%),radial-gradient(60vmax 44vmax at 100% 30%,color-mix(in srgb,${LAV} 40%,transparent),transparent 70%),var(--color-bg);background-attachment:fixed}
.ism-header{padding:20px 0}
.ism-brand{font-family:var(--font-display);font-style:italic;font-weight:300;font-size:1.6rem;letter-spacing:-.02em}
.ism-logo-mark{background:radial-gradient(circle at 35% 35%,#fff,${SAGE});color:var(--color-primary);border-radius:50%;font-family:var(--font-display);font-style:italic}
.ism-nav a{font-weight:500;color:var(--color-muted)}
.ism-nav a:hover{color:var(--color-primary)}
.ism-nav a.ism-btn{background:var(--color-primary);color:#fff;border-radius:999px;padding:10px 20px}
.ism-btn{background:var(--color-primary);color:#fff;border-radius:999px;padding:14px 28px;font-weight:600;letter-spacing:.01em;transition:background .3s ease,transform .3s ease}
.ism-btn:hover{background:${SAGE};transform:translateY(-1px)}
.ism-btn-ghost{background:rgba(255,255,255,.6);color:var(--color-primary);border:1px solid var(--color-border);backdrop-filter:blur(6px)}
.ism-hero{position:relative;background:transparent;border:0;box-shadow:none;border-radius:0;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:clamp(28px,5vw,72px);align-items:center;min-height:600px;padding:clamp(40px,6vw,80px) 0!important}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{display:inline-flex;align-items:center;gap:10px;font-weight:600;letter-spacing:.24em;font-size:.7rem;color:${SAGE}}
.ism-hero .ism-eyebrow::before{content:"";width:8px;height:8px;border-radius:50%;background:${SAGE};box-shadow:0 0 0 5px color-mix(in srgb,${SAGE} 22%,transparent)}
.ism-hero h1{font-family:var(--font-display);font-style:italic;font-weight:300;font-size:clamp(3.4rem,17cqi,7.4rem);line-height:.92;letter-spacing:-.05em;margin:20px 0 22px;color:var(--color-primary)}
.ism-hero .ism-lead{font-size:1.15rem;line-height:1.65;color:var(--color-muted);max-width:36ch}
.ism-hero [data-node-id="hero_motto"]{position:relative;background:transparent;border:0;box-shadow:none;display:grid;place-items:center;grid-template-areas:"a";padding:20px 0 44px}
.ism-hero [data-node-id="hero_motto"]::before{content:"";grid-area:a;width:min(100%,400px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.9) 0 22%,transparent 22.4%),radial-gradient(circle,transparent 0 33%,color-mix(in srgb,${SAGE} 30%,transparent) 33.3% 33.8%,transparent 34.2%),radial-gradient(circle,color-mix(in srgb,${PEACH} 70%,#fff) 0 46%,transparent 46.4%),radial-gradient(circle,transparent 0 58%,color-mix(in srgb,${SAGE} 26%,transparent) 58.3% 58.8%,transparent 59.2%),radial-gradient(circle,color-mix(in srgb,${LAV} 55%,transparent) 0 70%,transparent 70.5%);animation:ismBreathe 8s ease-in-out infinite}
@keyframes ismBreathe{0%,100%{transform:scale(.88)}50%{transform:scale(1)}}
.ism-hero [data-node-id="hero_motto"] h2{grid-area:a;position:relative;margin:0;max-width:12ch;text-align:center;font-family:var(--font-display);font-style:italic;font-weight:300;font-size:clamp(1.4rem,2.4vw,2rem);line-height:1.15;color:var(--color-primary)}
.ism-hero [data-node-id="hero_motto"]::after{content:"inhala · sostén · exhala";position:absolute;bottom:4px;left:0;right:0;text-align:center;font-size:.72rem;letter-spacing:.3em;color:var(--color-muted)}
[data-node-id="benefits_strip"]{gap:0!important;background:rgba(255,255,255,.7);border:1px solid var(--color-border);border-radius:999px;padding:14px 18px!important;backdrop-filter:blur(8px)}
[data-node-id="benefits_strip"]>.ism-text-block{position:relative;padding:8px 20px 8px 50px;background:transparent;border:0;border-radius:0;box-shadow:none}
[data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:1px solid var(--color-border)}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"";position:absolute;left:20px;top:14px;width:16px;height:16px;border-radius:50%;background:${SAGE};box-shadow:0 0 0 5px color-mix(in srgb,${SAGE} 18%,transparent)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(2)::before{background:${PEACH};box-shadow:0 0 0 5px color-mix(in srgb,${PEACH} 35%,transparent)}
[data-node-id="benefits_strip"]>.ism-text-block:nth-child(3)::before{background:${LAV};box-shadow:0 0 0 5px color-mix(in srgb,${LAV} 45%,transparent)}
[data-node-id="benefits_strip"] h2{font-size:1rem;font-weight:600;margin:0 0 2px}
[data-node-id="benefits_strip"] p{margin:0;font-size:.88rem;color:var(--color-muted)}
[data-node-id="editorial_pair"]{gap:28px!important;align-items:stretch}
[data-node-id="story_section"]{position:relative;isolation:isolate;overflow:hidden;background:rgba(255,255,255,.5);border:1px solid var(--color-border);border-radius:32px;padding:clamp(32px,5vw,60px)}
[data-node-id="story_section"]::before{content:"";position:absolute;z-index:-1;right:6%;top:8%;width:46%;aspect-ratio:1;background:${LAV};opacity:.55;border-radius:58% 42% 52% 48%/46% 56% 44% 54%;animation:ismBlob 14s ease-in-out infinite alternate}
@keyframes ismBlob{from{border-radius:58% 42% 52% 48%/46% 56% 44% 54%;transform:rotate(0)}to{border-radius:44% 56% 40% 60%/58% 42% 58% 42%;transform:rotate(20deg)}}
[data-node-id="story_section"] h2{font-family:var(--font-display);font-style:italic;font-weight:300;font-size:clamp(2.2rem,4.4vw,3.4rem);letter-spacing:-.04em;line-height:1;margin:0 0 18px}
[data-node-id="story_section"] p{font-size:1.1rem;line-height:1.7;color:var(--color-muted);max-width:40ch}
.ism-feature{grid-template-columns:minmax(0,1fr);gap:18px;background:var(--color-surface);border:1px solid var(--color-border);border-radius:32px;padding:clamp(24px,3vw,36px);box-shadow:0 30px 60px -40px rgba(46,66,57,.45)}
.ism-feature-media{aspect-ratio:16/10;border-radius:22px;background:radial-gradient(circle at 70% 30%,color-mix(in srgb,${PEACH} 70%,#fff),color-mix(in srgb,${SAGE} 40%,#fff));overflow:hidden}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature .ism-eyebrow{color:${SAGE};font-weight:600;letter-spacing:.2em;font-size:.7rem}
.ism-feature .ism-eyebrow::before{content:"Ritual de la semana · "}
.ism-feature h2{font-family:var(--font-display);font-style:italic;font-weight:300;font-size:clamp(1.9rem,3.4vw,2.7rem);letter-spacing:-.03em;margin:8px 0}
.ism-feature p{color:var(--color-muted)}
.ism-feature strong{display:block;font-family:var(--font-display);font-weight:400;font-size:1.6rem;margin:4px 0 16px}
.ism-catalog .ism-sec-head{display:block;text-align:center;margin-bottom:34px}
.ism-catalog h2{font-family:var(--font-display);font-style:italic;font-weight:300;font-size:clamp(2.4rem,5vw,4rem);letter-spacing:-.05em;margin:0}
.ism-catalog .ism-sec-head p{margin:10px 0 0;color:var(--color-muted)}
.ism-grid{gap:34px 26px}
.ism-card{background:transparent;border:0;box-shadow:none;border-radius:0;overflow:visible}
.ism-card-media{aspect-ratio:1;border-radius:46% 54% 48% 52%/52% 46% 54% 48%;background:radial-gradient(circle at 30% 30%,#fff,color-mix(in srgb,${SAGE} 35%,#fff));overflow:hidden;transition:border-radius .8s ease}
.ism-card:nth-child(3n+2) .ism-card-media{background:radial-gradient(circle at 30% 30%,#fff,color-mix(in srgb,${PEACH} 85%,#fff));border-radius:54% 46% 52% 48%/46% 54% 46% 54%}
.ism-card:nth-child(3n) .ism-card-media{background:radial-gradient(circle at 30% 30%,#fff,${LAV});border-radius:50% 50% 44% 56%/56% 44% 56% 44%}
.ism-card:hover .ism-card-media{border-radius:50%}
.ism-card-body{padding:18px 6px 0;gap:4px;align-items:center;text-align:center}
.ism-card-cat{font-size:.64rem;font-weight:600;letter-spacing:.2em;color:${SAGE}}
.ism-card h3{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:1.35rem;margin:0}
.ism-card p{color:var(--color-muted);margin:0;font-size:.9rem}
.ism-card-foot{justify-content:center;gap:14px;width:100%;margin-top:6px}
.ism-card-foot strong{font-weight:600;font-size:1.05rem}
.ism-btn-sm{background:rgba(255,255,255,.75);color:var(--color-primary);border:1px solid var(--color-border);border-radius:999px;padding:7px 16px}
.ism-btn-sm:hover{background:var(--color-primary);color:#fff}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important;gap:28px!important;align-items:stretch}
.ism-faq{background:rgba(255,255,255,.65);border:1px solid var(--color-border);border-radius:32px;padding:clamp(24px,3vw,40px)}
.ism-faq h2,.ism-contact h2{font-family:var(--font-display);font-style:italic;font-weight:300;font-size:clamp(1.9rem,3.4vw,2.6rem);letter-spacing:-.04em}
.ism-faq-item{border-top:1px solid var(--color-border)}
.ism-faq-item summary{font-weight:500}
.ism-faq-item summary::after{color:${SAGE};font-weight:300}
.ism-contact{position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(160deg,${SAGE},color-mix(in srgb,${SAGE} 60%,var(--color-primary)));color:#fff;border:0;border-radius:32px;padding:clamp(28px,4vw,44px)}
.ism-contact::before{content:"";position:absolute;z-index:-1;right:-70px;bottom:-70px;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,transparent 0 30%,rgba(255,255,255,.2) 30.5% 31.5%,transparent 32% 48%,rgba(255,255,255,.16) 48.5% 49.5%,transparent 50% 66%,rgba(255,255,255,.12) 66.5% 67.5%,transparent 68%);animation:ismBreathe 8s ease-in-out infinite}
.ism-contact h2{color:#fff}
.ism-contact p{color:rgba(255,255,255,.88)}
.ism-contact .ism-btn{background:#fff;color:var(--color-primary)}
.ism-footer{border-top:1px solid var(--color-border);padding-top:30px}
.ism-footer strong{font-family:var(--font-display);font-style:italic;font-weight:400;font-size:1.15rem}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:30px 0 10px!important;gap:24px;text-align:center}
 .ism-hero-copy{display:flex;flex-direction:column;align-items:center}
 .ism-hero h1{font-size:clamp(3.2rem,20cqi,5.4rem)}
 .ism-hero [data-node-id="hero_motto"]::before{width:min(100%,280px)}
 [data-node-id="benefits_strip"]{border-radius:28px;padding:10px 14px!important}
 [data-node-id="benefits_strip"]>.ism-text-block+.ism-text-block{border-left:0;border-top:1px solid var(--color-border)}
 [data-node-id="story_section"]{border-radius:26px}
 .ism-grid{gap:26px 14px}
 .ism-card h3{font-size:1.1rem}
 .ism-card p{display:none}
 .ism-card-foot{flex-direction:column;gap:8px}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
}
`;
