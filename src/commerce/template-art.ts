// Trusted, versioned presentation profiles. No merchant string is interpolated as CSS.
// Layout/content remains in DocumentIR; these styles are the decorative component skin.
import type { DocumentIR } from "./document";
import { templateArtCssV2 } from "./template-art-v2";

const common = `
.ism-page{overflow-wrap:anywhere}
.ism-header{min-height:66px}
.ism-nav{gap:18px}
.ism-nav .ism-btn,.ism-btn,.ism-btn-sm{color:var(--art-button-ink);background:var(--color-accent);border-radius:var(--radius-card);min-height:44px}
.ism-btn-ghost{min-height:44px;border-radius:var(--radius-card)}
.ism-logo-mark{color:var(--art-button-ink);border-radius:var(--radius-card)}
.ism-hero{position:relative;isolation:isolate;overflow:hidden;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);min-height:360px;padding:clamp(24px,5vw,72px);gap:32px}
.ism-hero-copy{position:relative;z-index:1}
.ism-hero h1{font-size:clamp(2.6rem,6vw,5.6rem);line-height:.98;letter-spacing:-.055em}
.ism-hero .ism-lead{margin-top:20px}
#hero_motto,[data-node-id="hero_motto"]{position:relative;z-index:1;background:transparent;border:0;padding:12px 0;align-self:end}
[data-node-id="hero_motto"] h2{font-size:clamp(1.7rem,3vw,3.6rem);font-weight:400;max-width:13ch}
.ism-hero:not(:has(.ism-hero-media))::after{content:"";position:absolute;z-index:-1;inset:0 0 0 45%;opacity:.65;pointer-events:none;background:radial-gradient(circle at 60% 55%,var(--color-accent) 0 20%,transparent 20.3%),repeating-linear-gradient(45deg,transparent 0 22px,var(--color-border) 23px 24px)}
.ism-card{min-width:0}
.ism-card-foot{flex-wrap:wrap}
.ism-card-media{aspect-ratio:1.25}
.ism-feature-media{min-width:0}
.ism-feature-media img{width:100%;max-height:360px;object-fit:contain}
.ism-feature-body strong{display:inline-block;margin-right:14px;vertical-align:middle}
.ism-text-block,.ism-contact,.ism-faq{min-width:0}
.ism-card h3{font-size:1.15rem;overflow-wrap:anywhere}
a:focus-visible,summary:focus-visible{outline:3px solid var(--color-text);outline-offset:3px}
@media(max-width:720px){
 .ism-hero{grid-template-columns:minmax(0,1fr)!important;min-height:300px!important;padding:24px!important;gap:12px}
 .ism-hero h1{font-size:clamp(2rem,10vw,3.4rem)}
 .ism-hero:not(:has(.ism-hero-media))::after{inset:45% 0 0 35%;opacity:.3}
 .ism-nav{gap:10px;flex-wrap:wrap}
 .ism-grid{gap:10px}
 .ism-card-body{padding:12px}
 .ism-card-foot{align-items:flex-start}
 .ism-card h3{font-size:1rem}
 .ism-feature{grid-template-columns:minmax(0,1fr)!important;padding:16px}
 .ism-text-block,.ism-contact,.ism-faq{padding:18px}
 [data-node-id="editorial_pair"],[data-node-id="catalog_aside"]{grid-template-columns:minmax(0,1fr)!important}
}
`;

const rows = `.ism-grid{grid-template-columns:1fr;gap:0}.ism-card{display:grid;grid-template-columns:minmax(92px,22%) 1fr;border-width:0 0 1px;border-radius:0;background:transparent}.ism-card-media{aspect-ratio:1;align-self:center}.ism-card-body{padding:20px}.ism-card-foot{flex-wrap:wrap}@media(max-width:720px){.ism-card-body{padding:12px}.ism-card-media{min-width:0}}`;
const editorial = `.ism-header{border-bottom:3px double var(--color-border)}.ism-card{border:0;background:transparent}.ism-card-body{padding:14px 0}.ism-card-media{aspect-ratio:3/4}.ism-text-block,.ism-faq{border-width:1px 0;border-radius:0;background:transparent}`;
const compact = `.ism-hero{min-height:260px;padding:32px}.ism-hero h1{font-size:clamp(2rem,4vw,3.8rem)}.ism-card-media{aspect-ratio:1}.ism-grid{gap:12px}.ism-card-body{padding:12px}`;

// Keyed explicitly by template_id so reordering or adding templates never misaligns skins.
const templateSkins: Record<string, { profile: string; composition: string }> = {
  tpl_01_streetwear: {
    profile: `.ism-hero{border:0;border-top:8px solid var(--color-accent);border-bottom:8px solid var(--color-accent);min-height:420px}.ism-hero h1{text-transform:uppercase;font-weight:900}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-linear-gradient(120deg,var(--color-accent) 0 12px,transparent 12px 32px);transform:skew(-12deg);opacity:.45}.ism-card{border-radius:0}.ism-feature{border-left:8px solid var(--color-accent)}`,
    composition: `.ism-hero{grid-template-columns:1.5fr .65fr;align-items:end}.ism-hero h1{font-size:clamp(3rem,9vw,7.4rem)}.ism-hero .ism-eyebrow{letter-spacing:.24em}[data-node-id="hero_motto"]{border-top:2px solid var(--color-accent);align-self:end}.ism-card:first-child{border-top:6px solid var(--color-accent)}`,
  },
  tpl_02_panaderia_artesanal: {
    profile: editorial + `.ism-hero{border:0;border-radius:0;background:var(--color-bg);min-height:400px}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(ellipse at 58% 58%,#D7A66D 0 22%,#A86C3C 23% 30%,transparent 31%),repeating-linear-gradient(0deg,transparent 0 35px,var(--color-border) 36px 37px)}.ism-hero h1{font-weight:400}.ism-feature{border-radius:0}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;align-items:center}.ism-hero h1{font-size:clamp(3rem,7vw,6.4rem);font-style:italic}.ism-hero-copy{border-left:1px solid var(--color-border);padding-left:24px}[data-node-id="hero_motto"]{align-self:center;padding-top:140px}.ism-card-media{aspect-ratio:4/3}.ism-feature{padding:16px}`,
  },
  tpl_03_cafe_especialidad: {
    profile: rows + `.ism-hero{border:0;min-height:380px}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(circle at 58% 52%,#4F3629 0 13%,#B99467 14% 18%,#F1E8D8 19% 27%,transparent 28%),radial-gradient(circle at 58% 52%,transparent 0 34%,var(--color-accent) 35% 36%,transparent 37%)}.ism-hero h1{font-weight:400}.ism-catalog .ism-sec-head{border-bottom:3px double var(--color-border)}`,
    composition: `.ism-hero{grid-template-columns:1fr;align-items:center;text-align:center;min-height:440px}.ism-hero-copy{max-width:600px;margin:auto}.ism-hero .ism-actions{justify-content:center}.ism-hero .ism-lead{margin-inline:auto}.ism-hero:not(:has(.ism-hero-media))::after{inset:0;opacity:.17}.ism-hero [data-node-id="hero_motto"]{text-align:center;justify-self:center}.ism-hero [data-node-id="hero_motto"] h2{max-width:none}.ism-catalog .ism-card-body{gap:4px}`,
  },
  tpl_04_abarrotes: {
    profile: compact + `.ism-hero{border:0;background:#E2EDD5}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-conic-gradient(from 0deg,#B9D5A4 0 25%,transparent 0 50%) 50%/80px 80px}.ism-header{border-bottom:4px solid var(--color-accent)}.ism-card{box-shadow:0 2px 0 var(--color-border)}`,
    composition: `.ism-hero{grid-template-columns:1.5fr 1fr;min-height:220px}.ism-hero h1{letter-spacing:-.04em}.ism-card-foot strong{font-size:1.22rem}.ism-card-media{aspect-ratio:4/3}.ism-sec-head h2{border-left:5px solid var(--color-accent);padding-left:12px}`,
  },
  tpl_05_joyeria: {
    profile: editorial + `.ism-header{justify-content:center}.ism-hero{min-height:440px;border:0;background:var(--color-bg)}.ism-hero h1{font-weight:400;letter-spacing:-.07em}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(ellipse at 58% 55%,transparent 0 18%,#B6975B 18.5% 21%,transparent 21.5% 31%,#C4A771 31.5% 32%,transparent 32.5%)}.ism-feature{padding:48px;border:0;background:var(--color-surface)}`,
    composition: `.ism-hero{grid-template-columns:1fr;min-height:480px;text-align:center}.ism-hero h1{font-size:clamp(3.5rem,9vw,7.5rem);letter-spacing:-.08em}.ism-hero-copy{margin:auto}.ism-hero .ism-actions{justify-content:center}.ism-hero .ism-lead{margin-inline:auto}.ism-hero:not(:has(.ism-hero-media))::after{inset:0;opacity:.22}.ism-hero [data-node-id="hero_motto"]{justify-self:center}.ism-hero [data-node-id="hero_motto"] h2{max-width:none;font-size:1.6rem;letter-spacing:.04em}.ism-feature-body{padding:24px}`,
  },
  tpl_06_restaurante: {
    profile: rows + `.ism-hero{min-height:340px;border:0;background:#47221A}.ism-hero h1{font-weight:900;text-transform:uppercase}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-radial-gradient(circle at 58% 58%,#EAA45D 0 2px,transparent 3px 22px);opacity:.45}.ism-catalog h2{text-transform:uppercase}.ism-header{border-bottom:3px solid var(--color-accent)}`,
    composition: `.ism-hero{grid-template-columns:1.35fr .65fr;align-items:end}.ism-hero h1{font-size:clamp(3rem,8vw,7rem);letter-spacing:-.04em}.ism-hero [data-node-id="hero_motto"] h2{font-style:italic}.ism-catalog .ism-card-foot strong{font-size:1.2rem}`,
  },
  tpl_07_electronica: {
    profile: compact + `.ism-hero{background:linear-gradient(120deg,#182634,#102442);border:1px solid #35516C}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-linear-gradient(0deg,transparent 0 30px,#2D5172 31px 32px),repeating-linear-gradient(90deg,transparent 0 30px,#2D5172 31px 32px),radial-gradient(circle,#3973CE,transparent 60%)}.ism-eyebrow,.ism-card-cat{font-family:monospace}.ism-card{border-top:3px solid #355E99}`,
    composition: `.ism-header{border-bottom:1px solid #426581}.ism-hero{grid-template-columns:1.4fr 1fr}.ism-hero-copy{border-left:3px solid #6c9fe8;padding-left:20px}.ism-hero h1{letter-spacing:-.035em}.ism-card-foot strong{font-family:monospace}.ism-card-media{aspect-ratio:16/10}`,
  },
  tpl_08_moda_editorial: {
    profile: editorial + `.ism-hero{min-height:460px;border:0;background:var(--color-bg);grid-template-columns:1fr 1fr}.ism-hero:not(:has(.ism-hero-media))::after{background:linear-gradient(148deg,#B9AAA0 0 37%,#DED5CD 37% 64%,#70645C 64% 66%,transparent 66%)}.ism-hero h1{font-weight:400}.ism-card:nth-child(even){margin-top:40px}@media(max-width:720px){.ism-card:nth-child(even){margin-top:0}}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;min-height:520px;align-items:start}.ism-hero-copy{padding-top:54px}.ism-hero h1{font-size:clamp(3rem,8vw,6.8rem);font-style:italic}.ism-hero [data-node-id="hero_motto"]{align-self:end;text-align:right;background:color-mix(in srgb,var(--color-bg) 88%,transparent);padding:14px 18px}.ism-hero [data-node-id="hero_motto"] h2{margin-left:auto}.ism-grid{gap:40px}`,
  },
  tpl_09_floreria: {
    profile: `.ism-hero{border:0;border-radius:140px 16px 16px 16px;min-height:390px}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(ellipse at 65% 30%,#9DB98D 0 13%,transparent 14%),radial-gradient(ellipse at 40% 60%,#76916B 0 15%,transparent 16%),radial-gradient(ellipse at 74% 75%,#B7C8A2 0 19%,transparent 20%)}.ism-card{border:0}.ism-card-media{aspect-ratio:4/5}.ism-hero h1{font-weight:400}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;min-height:420px}.ism-hero-copy{align-self:center}.ism-hero [data-node-id="hero_motto"]{align-self:end}.ism-card-media{border-radius:50% 50% 16px 16px}.ism-card-body{text-align:center}.ism-card-foot{justify-content:center}`,
  },
  tpl_10_cosmetica: {
    profile: `.ism-hero{border:0;background:#EAD4C9;min-height:430px}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(ellipse at 50% 75%,#BC8D86 0 24%,transparent 24.5%),radial-gradient(ellipse at 70% 30%,#F8EAE4 0 22%,transparent 22.5%),linear-gradient(120deg,transparent,#D5A29C)}.ism-feature{border:0;border-radius:60px 8px 60px 8px}.ism-card-media{aspect-ratio:4/5}.ism-hero h1{font-weight:400}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;align-items:center}.ism-hero h1{font-size:clamp(3rem,8vw,7rem)}.ism-hero [data-node-id="hero_motto"]{align-self:center;padding:52px 8px 8px}.ism-card-media{border-radius:90px 90px 12px 12px}.ism-feature-body{padding:24px}`,
  },
  tpl_11_libreria: {
    profile: rows + editorial + `.ism-hero{min-height:300px;border-width:3px 0;border-style:double;background:transparent}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-linear-gradient(90deg,#BDAE91 0 17px,#E1D0AE 17px 32px,#394975 32px 41px,transparent 41px 47px);inset:12% 4% 12% 65%}.ism-card{display:grid;grid-template-columns:100px 1fr}.ism-card-media{aspect-ratio:3/4}`,
    composition: `.ism-hero{grid-template-columns:1fr .55fr;align-items:center}.ism-hero h1{font-weight:400;font-style:italic}.ism-hero [data-node-id="hero_motto"]{align-self:center;padding:16px;background:var(--color-bg)}.ism-card h3{font-size:1.35rem}.ism-card-foot{border-top:1px solid var(--color-border)}`,
  },
  tpl_12_papeleria: {
    profile: `.ism-hero{border:0;min-height:350px;background:#E8DFFF}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-conic-gradient(#BDACEA 0 25%,transparent 0 50%) 0 0/110px 110px}.ism-hero h1{font-weight:900}.ism-card:nth-child(2n){border:2px solid var(--color-border)}.ism-card-media{aspect-ratio:1}.ism-feature{border:0;background:#E8DFFF}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;align-items:end}.ism-hero h1{font-size:clamp(2.7rem,7vw,6rem);line-height:1.03}.ism-hero [data-node-id="hero_motto"]{background:var(--color-bg);padding:22px;transform:rotate(-3deg);border:2px solid var(--color-primary)}.ism-card:nth-child(3n+1){border-top:5px solid var(--color-accent)}`,
  },
  tpl_13_mascotas: {
    profile: compact + `.ism-hero{border:0;border-radius:70px 12px 70px 12px;background:#F8DCAB}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(circle at 60% 60%,#D49B66 0 18%,transparent 19%),radial-gradient(circle at 40% 25%,#D49B66 0 7%,transparent 8%),radial-gradient(circle at 65% 20%,#D49B66 0 7%,transparent 8%),radial-gradient(circle at 82% 33%,#D49B66 0 7%,transparent 8%)}.ism-card{border:0}.ism-btn{border-radius:999px}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;align-items:center}.ism-hero h1{font-size:clamp(2.7rem,6vw,5.2rem)}.ism-hero [data-node-id="hero_motto"]{align-self:center}.ism-card-media{border-radius:30px 30px 0 0}.ism-card-foot{justify-content:space-between}`,
  },
  tpl_14_ferreteria: {
    profile: rows + compact + `.ism-header{border-bottom:6px solid var(--color-accent)}.ism-hero{border-radius:0;border:2px solid var(--color-text);background:#E2E0D4}.ism-hero h1{text-transform:uppercase}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-linear-gradient(135deg,#C8A953 0 16px,#383830 16px 32px);opacity:.45}.ism-card{grid-template-columns:90px 1fr}.ism-card-cat,.ism-card-foot strong{font-family:monospace}`,
    composition: `.ism-hero{grid-template-columns:1.3fr .7fr;min-height:230px}.ism-hero-copy{border-left:8px solid var(--color-accent);padding-left:16px}.ism-hero [data-node-id="hero_motto"]{background:var(--color-bg);padding:16px;border:1px solid var(--color-primary)}.ism-card-body{display:grid;grid-template-columns:1fr auto;align-items:center}.ism-card-body p,.ism-card-cat,.ism-var-list{grid-column:1/-1}.ism-card-foot{grid-column:2;grid-row:2;align-self:start}`,
  },
  tpl_15_muebles_interiorismo: {
    profile: editorial + `.ism-hero{min-height:470px;background:#E1D9CB;border:0}.ism-hero:not(:has(.ism-hero-media))::after{background:linear-gradient(0deg,#B3A38C 0 17%,transparent 17%),linear-gradient(90deg,transparent 0 23%,#A08C72 23% 25%,transparent 25% 75%,#A08C72 75% 77%,transparent 77%),radial-gradient(ellipse at 60% 44%,#F6EAD9 0 28%,transparent 29%)}.ism-card-media{aspect-ratio:4/3}.ism-hero h1{font-weight:400}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;min-height:520px}.ism-hero h1{font-size:clamp(3.4rem,8vw,7rem);font-weight:400}.ism-hero-copy{align-self:end}.ism-hero [data-node-id="hero_motto"]{align-self:start;padding-top:35px}.ism-grid{gap:32px}.ism-feature{border:0;border-top:1px solid var(--color-border);padding:30px 0}`,
  },
  tpl_16_artesanias: {
    profile: editorial + `.ism-hero{border:0;min-height:400px;background:#F3D4AC}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-conic-gradient(from 45deg,#B86241 0 25%,#E3B56F 0 50%,#487268 0 75%,transparent 0) 0 0/90px 90px;opacity:.5}.ism-hero h1{font-weight:400}.ism-feature{border-left:6px solid var(--color-accent)}`,
    composition: `.ism-hero{grid-template-columns:1fr 1fr;align-items:center}.ism-hero h1{font-size:clamp(3.5rem,8vw,7rem);font-weight:400}.ism-hero [data-node-id="hero_motto"]{background:var(--color-bg);padding:20px;border:1px solid var(--color-border);align-self:center}.ism-card-media{aspect-ratio:1}.ism-feature{border-radius:0}`,
  },
  tpl_17_reposteria: {
    profile: `.ism-hero{border:0;border-radius:40px;min-height:400px;background:#F8D6E3}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(circle at 48% 60%,#C86B91 0 12%,transparent 13%),radial-gradient(circle at 75% 32%,#FFF3F7 0 18%,transparent 19%),radial-gradient(circle at 80% 78%,#EAA0B7 0 16%,transparent 17%)}.ism-card{border:0}.ism-card-media{aspect-ratio:1}.ism-feature{border-radius:45px}`,
    composition: `.ism-hero{grid-template-columns:1fr;min-height:380px;text-align:center}.ism-hero-copy{margin:auto}.ism-hero h1{font-size:clamp(3rem,7vw,6rem)}.ism-hero .ism-actions{justify-content:center}.ism-hero .ism-lead{margin-inline:auto}.ism-hero:not(:has(.ism-hero-media))::after{inset:0;opacity:.25}.ism-hero [data-node-id="hero_motto"]{justify-self:center}.ism-hero [data-node-id="hero_motto"] h2{max-width:none}.ism-card-body{text-align:center}.ism-card-foot{justify-content:center}`,
  },
  tpl_18_deporte_outdoor: {
    profile: `.ism-hero{border:0;min-height:440px;background:#21372D}.ism-hero h1{font-weight:900;text-transform:uppercase}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-radial-gradient(ellipse at 82% 95%,transparent 0 19px,#8EA773 20px 22px,transparent 23px 38px);opacity:.65}.ism-feature{border-top:4px solid var(--color-accent)}.ism-card-media{aspect-ratio:5/4}`,
    composition: `.ism-hero{grid-template-columns:1.3fr .7fr;align-items:end;min-height:480px}.ism-hero h1{font-size:clamp(3rem,10vw,8rem)}.ism-hero [data-node-id="hero_motto"]{border-top:3px solid var(--color-accent)}.ism-card:first-child{border-top:5px solid var(--color-accent)}`,
  },
  tpl_19_bienestar: {
    profile: editorial + `.ism-hero{border:0;min-height:450px;background:#DDE9DF;border-radius:160px 160px 12px 12px}.ism-hero:not(:has(.ism-hero-media))::after{background:radial-gradient(ellipse at 60% 70%,#A8C2AA 0 24%,transparent 25%),radial-gradient(ellipse at 60% 70%,transparent 0 37%,#92B198 38% 39%,transparent 40%)}.ism-hero h1{font-weight:400}.ism-card-media{aspect-ratio:5/4}`,
    composition: `.ism-hero{grid-template-columns:1fr;min-height:460px;text-align:center}.ism-hero-copy{margin:auto}.ism-hero h1{font-size:clamp(3.4rem,8vw,7rem);font-weight:400}.ism-hero .ism-actions{justify-content:center}.ism-hero .ism-lead{margin-inline:auto}.ism-hero:not(:has(.ism-hero-media))::after{inset:0;opacity:.17}.ism-hero [data-node-id="hero_motto"]{justify-self:center}.ism-hero [data-node-id="hero_motto"] h2{max-width:none}.ism-card-body{text-align:center}.ism-card-foot{justify-content:center}`,
  },
  tpl_20_mercado_local: {
    profile: compact + `.ism-hero{border:0;background:#F4D79A;border-bottom:8px solid var(--color-accent)}.ism-hero:not(:has(.ism-hero-media))::after{background:repeating-linear-gradient(90deg,#D18F44 0 22px,transparent 22px 44px),repeating-linear-gradient(0deg,#E5B76D 0 22px,transparent 22px 44px);opacity:.4}.ism-header{border-bottom:3px solid var(--color-accent)}.ism-card{border-radius:6px}`,
    composition: `.ism-hero{grid-template-columns:1.5fr 1fr;align-items:center;min-height:260px}.ism-hero h1{font-size:clamp(2.8rem,6vw,5.4rem)}.ism-hero [data-node-id="hero_motto"]{background:var(--color-bg);padding:16px;align-self:center}.ism-card:nth-child(2n){border-top:4px solid var(--color-accent)}`,
  },
};

function ink(c: string | undefined): string {
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return "#ffffff";
  const a = [1, 3, 5]
    .map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]! > 0.179 ? "#000000" : "#ffffff";
}

export function templateArtCss(doc: DocumentIR): string {
  // Hand-made v2 skins (revision 1.1+) replace the v1 profile entirely; 1.0.x documents keep their look.
  const v2 = templateArtCssV2(doc.template_id, doc.template_revision);
  if (v2 !== null) return `:root{--art-button-ink:${ink(doc.tokens["color-accent"])}}` + v2;
  const skin = doc.template_id ? templateSkins[doc.template_id] : undefined;
  if (!skin || !doc.template_revision?.startsWith("1.")) return "";
  return (
    `:root{--art-button-ink:${ink(doc.tokens["color-accent"])}}` +
    common +
    skin.profile +
    skin.composition +
    `@media(max-width:720px){.ism-hero-copy{padding-top:0;padding-left:0;border-left:0}.ism-hero [data-node-id="hero_motto"]{padding:12px;transform:none;align-self:end}.ism-hero [data-node-id="hero_motto"] h2{font-size:1.45rem}.ism-grid{gap:12px}.ism-card-body{display:flex;align-items:stretch}.ism-card-foot{grid-column:auto;grid-row:auto}.ism-header{justify-content:space-between}}`
  );
}
