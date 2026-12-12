// Cota · deporte y outdoor
// Mapa topográfico: curvas de nivel, una montaña con su cota, verde lima de señalización y perfiles de ruta.
const TOPO = (c: string) => `repeating-radial-gradient(ellipse 120% 90% at 72% 64%,transparent 0 26px,${c} 26px 27.5px)`;
export const cota = `
.ism-header{border:0;padding:16px 0}
.ism-brand{font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:-.03em;font-size:1.3rem;color:var(--color-primary)}
.ism-logo-mark{background:var(--color-primary);color:var(--color-accent);border-radius:50%;font-style:normal}
.ism-nav a{font-weight:700;font-size:.86rem}
.ism-nav a.ism-buy{color:var(--color-accent-ink,#4F6B0E)}
.ism-nav a.ism-btn{background:var(--color-accent);color:var(--color-primary);border-radius:999px;font-weight:900;padding:10px 18px}
.ism-hero{position:relative;overflow:hidden;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:clamp(24px,4vw,64px);min-height:580px;padding:clamp(44px,6vw,84px);border:0;border-radius:24px;background:${TOPO("rgba(196,229,106,.16)")},radial-gradient(ellipse at 20% 0%,#24413B,transparent 60%),var(--color-primary);color:#E9EFDC}
.ism-hero::after{content:"N 19.43° · O 99.13°  ·  ALT 2 450 M";position:absolute;left:clamp(44px,6vw,84px);bottom:22px;font-size:.66rem;font-weight:700;letter-spacing:.2em;color:var(--color-accent);opacity:.85}
.ism-hero-copy{container-type:inline-size}
.ism-hero .ism-eyebrow{color:var(--color-accent);font-weight:900;letter-spacing:.24em;font-size:.74rem}
.ism-hero .ism-eyebrow::before{content:"▲ "}
.ism-hero h1{width:fit-content;max-width:100%;font-weight:900;font-style:italic;text-transform:uppercase;font-size:clamp(3.6rem,32cqi,13rem);line-height:.8;letter-spacing:-.07em;margin:16px 0 0;color:#F3F6EA;text-shadow:6px 6px 0 rgba(196,229,106,.22);overflow-wrap:normal}
.ism-hero .ism-lead{color:#B8C4B4;margin-top:18px;font-family:var(--font-accent);font-style:italic;font-size:1.15rem}
.ism-btn{background:var(--color-accent);color:var(--color-primary);border-radius:999px;font-weight:900;text-transform:uppercase;letter-spacing:.06em;font-size:.82rem;padding:14px 24px}
.ism-btn:hover{background:#D7F28A}
.ism-btn-ghost{border:2px solid currentColor;border-radius:999px;color:inherit;font-weight:800;text-transform:uppercase;letter-spacing:.06em;font-size:.82rem}
.ism-hero .ism-btn-ghost{color:#E9EFDC}
.ism-hero .ism-btn-ghost:hover{background:#E9EFDC;color:var(--color-primary)}
.ism-hero [data-node-id="hero_motto"]{position:relative;display:flex;flex-direction:column;align-items:center;gap:18px;background:transparent;border:0;padding:40px 0 0}
.ism-hero [data-node-id="hero_motto"]::before{content:"";width:min(100%,420px);aspect-ratio:7/5;background:linear-gradient(180deg,#F3F6EA 0 22%,var(--color-accent) 22% 40%,#5F8A3A 40% 70%,#2E4F34 70%);clip-path:polygon(0 100%,18% 58%,28% 66%,46% 18%,52% 26%,58% 6%,72% 44%,80% 36%,100% 100%);filter:drop-shadow(0 18px 30px rgba(0,0,0,.35))}
.ism-hero [data-node-id="hero_motto"]::after{content:"▲ 2 450 m";position:absolute;top:0;left:calc(50% + 24px);padding:6px 12px;border-radius:999px;background:var(--color-accent);color:var(--color-primary);font-weight:900;font-size:.78rem;letter-spacing:.06em;animation:ismBob 3s ease-in-out infinite}
@keyframes ismBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
.ism-hero [data-node-id="hero_motto"] h2{margin:0;color:#F3F6EA;font-family:var(--font-accent);font-style:italic;font-weight:500;font-size:clamp(1.3rem,2.2vw,1.8rem);letter-spacing:-.01em;text-align:center}
[data-node-id="benefits_strip"]{gap:14px!important}
[data-node-id="benefits_strip"]>.ism-text-block{counter-increment:cota;background:var(--color-surface);border:0;border-top:6px solid var(--color-accent);border-radius:14px;padding:20px 22px;box-shadow:0 10px 30px -18px rgba(20,37,34,.35)}
[data-node-id="benefits_strip"]>.ism-text-block::before{content:"▲ 0" counter(cota);display:block;font-weight:900;font-size:.72rem;letter-spacing:.16em;color:var(--color-accent-ink,#4F6B0E);margin-bottom:8px}
[data-node-id="benefits_strip"] h2{font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:-.02em;font-size:1.1rem;margin:0 0 4px}
[data-node-id="benefits_strip"] p{margin:0;color:var(--color-muted);font-size:.9rem}
.ism-feature{position:relative;overflow:hidden;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:clamp(24px,4vw,60px);align-items:center;background:linear-gradient(115deg,var(--color-accent) 0 46%,var(--color-surface) 46%);border:0;border-radius:24px;padding:clamp(22px,3vw,40px)}
.ism-feature-media{aspect-ratio:4/3;border-radius:16px;overflow:hidden;background:#E3E9D6;box-shadow:0 24px 50px -24px rgba(20,37,34,.55);transform:rotate(-2deg)}
.ism-feature-media img{width:100%;height:100%;object-fit:cover}
.ism-feature .ism-eyebrow{color:var(--color-accent-ink,#4F6B0E);font-weight:900;letter-spacing:.2em;font-size:.72rem}
.ism-feature .ism-eyebrow::before{content:"Equipo del mes · "}
.ism-feature h2{font-weight:900;font-style:italic;text-transform:uppercase;font-size:clamp(2.2rem,4.4vw,3.8rem);letter-spacing:-.06em;line-height:.88;margin:12px 0}
.ism-feature p{color:var(--color-muted)}
.ism-feature strong{display:block;font-weight:900;font-size:1.8rem;letter-spacing:-.03em;margin:10px 0 18px}
.ism-catalog .ism-sec-head{display:flex;align-items:end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:22px}
.ism-catalog h2{font-weight:900;font-style:italic;text-transform:uppercase;font-size:clamp(2.4rem,5.4vw,4.6rem);letter-spacing:-.06em;line-height:.88;margin:0}
.ism-catalog .ism-sec-head p{margin:0;color:var(--color-muted);font-family:var(--font-accent);font-style:italic}
.ism-grid{gap:20px}
.ism-card{counter-increment:ruta;background:var(--color-surface);border:0;border-radius:18px;box-shadow:0 14px 34px -22px rgba(20,37,34,.45);transition:transform .25s ease}
.ism-card:hover{transform:translateY(-6px) rotate(-.6deg)}
.ism-card-media{position:relative;aspect-ratio:1;margin:8px 8px 0;border-radius:12px;background:${TOPO("rgba(20,37,34,.09)")},#E6EBDA}
.ism-card-media::after{content:"Ruta " counter(ruta,decimal-leading-zero);position:absolute;top:10px;left:10px;padding:4px 10px;border-radius:999px;background:var(--color-primary);color:var(--color-accent);font-size:.66rem;font-weight:900;letter-spacing:.1em;text-transform:uppercase}
.ism-card-body{position:relative;padding:34px 16px 18px;gap:5px}
.ism-card-body::before{content:"";position:absolute;top:10px;left:16px;right:16px;height:16px;background:linear-gradient(var(--color-accent),#9CC24A);clip-path:polygon(0 100%,0 70%,12% 52%,22% 64%,36% 20%,48% 44%,60% 8%,74% 50%,86% 34%,100% 60%,100% 100%)}
.ism-card-cat{font-size:.68rem;font-weight:900;letter-spacing:.14em;color:var(--color-accent-ink,#4F6B0E)}
.ism-card h3{font-weight:900;font-style:italic;text-transform:uppercase;font-size:1.15rem;letter-spacing:-.03em;line-height:1;margin:0}
.ism-card p{color:var(--color-muted);font-size:.86rem;margin:0}
.ism-card-foot strong{font-weight:900;font-size:1.15rem;letter-spacing:-.02em}
.ism-btn-sm{background:var(--color-primary);color:var(--color-accent);border-radius:999px;font-weight:900;text-transform:uppercase;font-size:.72rem;letter-spacing:.06em;padding:7px 14px}
.ism-btn-sm:hover{background:var(--color-accent);color:var(--color-primary)}
[data-node-id="story_section"]{position:relative;overflow:hidden;background:${TOPO("rgba(196,229,106,.14)")},var(--color-primary);color:#DCE5D2;border:0;border-radius:24px;padding:clamp(44px,6vw,84px);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(24px,5vw,72px);align-items:end}
[data-node-id="story_section"] h2{color:var(--color-accent);font-weight:900;font-style:italic;text-transform:uppercase;font-size:clamp(2.6rem,6vw,5rem);letter-spacing:-.06em;line-height:.84;margin:0}
[data-node-id="story_section"] p{font-family:var(--font-accent);font-style:italic;font-size:1.3rem;line-height:1.5;margin:0;max-width:38ch}
[data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)!important;gap:20px!important;align-items:stretch}
.ism-contact{background:var(--color-accent);color:var(--color-primary);border:0;border-radius:24px;padding:clamp(26px,3vw,40px)}
.ism-contact h2,.ism-faq h2{font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:-.05em;font-size:clamp(1.9rem,3.2vw,2.6rem)}
.ism-contact .ism-btn{background:var(--color-primary);color:var(--color-accent)}
.ism-faq{background:var(--color-surface);border:0;border-radius:24px;padding:clamp(26px,3vw,40px)}
.ism-faq-item summary{font-weight:800}
.ism-faq-item summary::after{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--color-primary);color:var(--color-accent);font-size:1.1rem;font-weight:900}
.ism-footer{border-top:2px solid var(--color-primary);padding:34px 0 14px}
.ism-footer strong{font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:-.02em}
.ism-footer strong::after{content:"  ·  N 19.43° O 99.13°";font-style:normal;font-weight:700;font-size:.7rem;letter-spacing:.16em;color:var(--color-muted)}
@media (max-width:720px){
 .ism-nav a.ism-buy,.ism-nav a[href="#contacto"]{display:none}
 .ism-hero{min-height:0;padding:44px 22px 56px!important;gap:24px;border-radius:18px}
 .ism-hero h1{font-size:clamp(3.4rem,34cqi,8rem)}
 .ism-hero::after{left:22px;letter-spacing:.12em}
 .ism-hero [data-node-id="hero_motto"]::before{width:min(100%,300px)}
 .ism-feature{grid-template-columns:minmax(0,1fr);background:linear-gradient(170deg,var(--color-accent) 0 38%,var(--color-surface) 38%)}
 .ism-card-media{margin:6px 6px 0}
 .ism-card-body{padding:30px 12px 14px}
 .ism-card-body::before{left:12px;right:12px}
 .ism-card h3{font-size:1rem}
 [data-node-id="story_section"]{grid-template-columns:minmax(0,1fr);padding:40px 24px}
 [data-node-id="info_pair"]{grid-template-columns:minmax(0,1fr)!important}
 .ism-footer strong::after{display:block;content:"N 19.43° O 99.13°";margin-top:4px}
}
`;
