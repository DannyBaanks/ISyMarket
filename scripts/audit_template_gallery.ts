import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { LocalHosting } from "../src/commerce/hosting";
const root=join(import.meta.dir,"..");
const db=openDb(":memory:");
const server=Bun.serve({port:0,hostname:"127.0.0.1",fetch:createApp(db,{devSignup:true,hosting:new LocalHosting(),webDir:join(root,"src/web")})});
const base="http://127.0.0.1:"+server.port;
async function call(path:string,body:unknown,token?:string){
 const r=await fetch(base+path,{method:"POST",headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body)});
 if(!r.ok)throw Error(path+" status "+r.status);
 return await r.json() as any;
}
const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/google-chrome",headless:true});
try{
 const user=await call("/v1/users",{handle:"gallerydemo",name:"Galería Demo"});
 const prov=await call("/v1/providers",{display_name:"Galería Demo",kind:"HUMAN"},user.token);
 const site=await call("/v1/sites",{provider_id:prov.id,slug:"gallery-demo",name:"Galería Demo"},user.token);
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript((v)=>{if(window===window.top)localStorage.setItem("ism.studio.v1",JSON.stringify(v));},{account:{handle:"gallerydemo",name:"Galería Demo",token:user.token,providerId:prov.id},activeSiteId:site.id,threads:{}});
 await page.goto(base+"/studio");
 await page.locator('[data-art-tab="templates"]').waitFor({state:"attached"});
 if(await page.locator("#shell").getAttribute("data-artifact")!=="open") await page.locator("#toggle-artifact").click();
 await page.locator('[data-art-tab="templates"]').click();
 await page.waitForSelector(".tpl-preview-thumb img");
 const imgs=page.locator(".tpl-preview-thumb img:visible");
 const count=await imgs.count();
 await page.evaluate(async()=>{const a=[...document.querySelectorAll<HTMLImageElement>(".tpl-preview-thumb img")];a.forEach(i=>i.loading="eager");await Promise.all(a.map(i=>i.decode()))});
 const loaded=await imgs.evaluateAll(els=>els.every(e=>(e as HTMLImageElement).naturalWidth>0));
 await page.screenshot({path:join(root,"evidence/template_engine/chatgpt-studio-gallery.png")});
 await page.locator(".tpl-preview-thumb").first().click();
 await page.locator("#preview-frame").waitFor({state:"visible"});
 const frameSrc=await page.locator("#preview-frame").getAttribute("src");
 const ok=count===20&&loaded&&Boolean(frameSrc?.includes("/preview"))&&errors.length===0;
 const result={ok,count,loaded,frameSrc,errors};
 writeFileSync(join(root,"evidence/template_engine/chatgpt-gallery-audit.json"),JSON.stringify(result,null,2)+"\n");
 console.log(JSON.stringify(result));
 if(!ok)process.exitCode=1;
}finally{await browser.close();server.stop();db.close()}
