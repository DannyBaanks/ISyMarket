import { chromium } from "playwright-core";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadTemplateRegistry, renderTemplatePreviewHtml } from "../src/commerce/templates";
const root=join(import.meta.dir,"..");
const registry=loadTemplateRegistry();
const templates=registry.templates.filter(t=>t.status==="PUBLISHED");
if(templates.length!==20)throw new Error("Expected exactly 20 contributed templates");
const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/google-chrome",headless:true});
const results=[];
try{
 for(const tpl of templates){
  const html=renderTemplatePreviewHtml(tpl.id).html;
  for(const [width,height] of [[1280,800],[390,844]] as const){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:"reduce"});
   const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
   await page.setContent(html,{waitUntil:"load"});
   await page.locator(".ism-card").first().scrollIntoViewIfNeeded();
   await page.evaluate(async()=>{await Promise.all(Array.from(document.images,im=>{im.loading="eager";return im.decode().catch(()=>{})}))});
   const m=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,headings:document.querySelectorAll("h1").length,products:document.querySelectorAll(".ism-card[data-sku]").length,images:[...document.images].map(i=>({loaded:i.complete&&i.naturalWidth>0})),orders:[...document.querySelectorAll("a.ism-btn-sm")].map(a=>a.getAttribute("href")),focusable:document.querySelectorAll("a[href]").length}));
   const ok=m.scrollWidth<=width+1&&m.headings===1&&m.products===3&&m.images.length>=3&&m.images.every(i=>i.loaded)&&m.orders.every(u=>u?.startsWith("/tienda/demo?sku=DEMO-"))&&m.focusable>4&&errors.length===0;
   results.push({id:tpl.id,height,ok,...m,errors});
   await page.close();
  }
 }
}finally{await browser.close()}
const report={schema:"isymarket.chatgpt-template-audit/v1",templates:templates.length,checks:results.length,passed:results.filter(r=>r.ok).length,results};
writeFileSync(join(root,"evidence/template_engine/chatgpt-audit.json"),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({templates:report.templates,checks:report.checks,passed:report.passed,failures:results.filter(r=>!r.ok)}));
if(report.passed!==report.checks)process.exitCode=1;
