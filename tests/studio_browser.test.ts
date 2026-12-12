import { expect, test } from 'bun:test';
import { chromium } from 'playwright-core';
import { CONSENT_VERSION } from '../src/web/avisos.js';
import { harness } from './helpers';
import { authenticate } from '../src/core/auth';
import { patchSiteDocument, getSiteDocument } from '../src/commerce/document';

test('Studio browser: rapid edits persist, footer/FAQ bindings and iframe history work',async()=>{
 const h=harness(undefined,{webDir:`${import.meta.dir}/../src/web`}); const u=await h.user('browser_'+Math.random().toString(36).slice(2,7));
 const prov=await u.call('POST','/v1/providers',{kind:'HUMAN',display_name:'Browser'});
 const s=await u.call('POST','/v1/sites',{provider_id:prov.json.id,slug:'browser-'+Math.random().toString(36).slice(2,7),name:'Browser',faq:[{q:'Question',a:'Answer'}]});
 const id=s.json.id,p=authenticate(h.db,'Bearer '+u.token);
 await u.call('POST',`/v1/sites/${id}/products`,{products:[{sku:'CAFE',name:'Coffee',price_cents:10000}]});
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch:async req=>{
   return h.app(req);
 }});
 const browser=await chromium.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:1500,height:1050}});page.setDefaultTimeout(6000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 // La entrada directa a /studio muestra la capa de primera visita: pre-aceptarla aquí.
 await page.addInitScript(({consentVersion}:{consentVersion:string})=>{if(window!==window.top)return;localStorage.setItem('ism.consent',JSON.stringify({version:consentVersion,terms:true,cookies:{essential:true,analytics:false,media:false}}));},{consentVersion:CONSENT_VERSION});
  const base=`http://127.0.0.1:${server.port}`;
  await page.goto(base+'/studio');
  await page.evaluate(({token,id,providerId})=>localStorage.setItem('ism.studio.v1',JSON.stringify({account:{token,handle:'Browser',providerId},activeSiteId:id})),{token:u.token,id,providerId:prov.json.id});
  await page.reload(); await page.locator('#toggle-artifact').click(); await page.locator('[data-art-tab="editor"]').click();
  const frame=page.frameLocator('#editor-frame'); await frame.locator('h1').waitFor();
  // Force two legitimate clicks within the same JS task, before either HTTP response can arrive.
  await frame.locator('h1').click(); await page.locator('#editor-floating-bar').waitFor({state:'visible'});
  await page.evaluate(()=>{
   const b=document.querySelector('#editor-floating-bar')!;
   (b.querySelector('button[title="Radio 0px"]') as HTMLButtonElement).click();
   (b.querySelector('input[type="color"]') as HTMLInputElement).value='#123456';
   b.querySelector('input[type="color"]')!.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(async(id)=>{
   const a=JSON.parse(localStorage.getItem('ism.studio.v1')!).account;
   const d=await fetch(`/v1/sites/${id}/document`,{headers:{authorization:'Bearer '+a.token}}).then(r=>r.json());
   const hero=d.document.root.children.find((n:any)=>n.id==='hero_main');return hero.style?.radius==='0px'&&hero.style?.bg==='#123456';
  },id,{timeout:5000});
  await page.locator('#editor-stage[aria-busy="false"]').waitFor();
  await frame.locator('h1').click();
  await page.evaluate(()=>{const down=document.querySelector('#editor-floating-bar button[title="Bajar sección"]') as HTMLButtonElement;down.click();down.click();});
  await page.waitForFunction(async(id)=>{const a=JSON.parse(localStorage.getItem('ism.studio.v1')!).account;const d=await fetch(`/v1/sites/${id}/document`,{headers:{authorization:'Bearer '+a.token}}).then(r=>r.json());return d.document.root.children.findIndex((n:any)=>n.id==='hero_main')===3;},id,{timeout:5000});
  await page.locator('#editor-stage[aria-busy="false"]').waitFor();
  // Inline footer note updates note alone.
  const line=getSiteDocument(h.db,p,id).document.root.children!.find(n=>n.type==='footer')!.props.line;
  const note=frame.locator('[data-edit-field="note"]'); await note.dblclick(); await note.fill('Changed note'); await note.press('Enter');
  await page.waitForFunction(async(id)=>{const a=JSON.parse(localStorage.getItem('ism.studio.v1')!).account;const d=await fetch(`/v1/sites/${id}/document`,{headers:{authorization:'Bearer '+a.token}}).then(r=>r.json());return d.document.root.children.find((n:any)=>n.type==='footer').props.note==='Changed note';},id);
  await frame.locator('[data-edit-field="note"]').filter({hasText:'Changed note'}).waitFor();
  expect(getSiteDocument(h.db,p,id).document.root.children!.find(n=>n.type==='footer')!.props.line).toBe(line);
  await page.locator('#editor-stage[aria-busy="false"]').waitFor();
  const summary=frame.locator('summary');await summary.click();
  const answer=frame.locator('[data-edit-field="items.0.a"]');await answer.dblclick();await answer.fill('Changed answer');await answer.press('Enter');
  await page.waitForFunction(async(id)=>{const a=JSON.parse(localStorage.getItem('ism.studio.v1')!).account;const d=await fetch(`/v1/sites/${id}/document`,{headers:{authorization:'Bearer '+a.token}}).then(r=>r.json());return d.document.root.children.find((n:any)=>n.type==='faq').props.items[0].a==='Changed answer';},id);
  await page.locator('#editor-stage[aria-busy="false"]').waitFor();
  // The product is catalog data and has no inline binding.
  expect(await frame.locator('.ism-card h3').getAttribute('data-edit-field')).toBeNull();
  await frame.locator('h1').click(); await frame.locator('body').press('Control+z');
  await page.waitForFunction(async(id)=>{const a=JSON.parse(localStorage.getItem('ism.studio.v1')!).account;const d=await fetch(`/v1/sites/${id}/document`,{headers:{authorization:'Bearer '+a.token}}).then(r=>r.json());return d.document.root.children.find((n:any)=>n.type==='faq').props.items[0].a==='Answer';},id,{timeout:5000});
  await page.locator('#editor-stage[aria-busy="false"]').waitFor();
  await frame.locator('h1').click(); await frame.locator('body').press('Control+y');
  await page.waitForFunction(async(id)=>{const a=JSON.parse(localStorage.getItem('ism.studio.v1')!).account;const d=await fetch(`/v1/sites/${id}/document`,{headers:{authorization:'Bearer '+a.token}}).then(r=>r.json());return d.document.root.children.find((n:any)=>n.type==='faq').props.items[0].a==='Changed answer';},id,{timeout:5000});
  await page.locator('#editor-stage[aria-busy="false"]').waitFor();
  // A late preview from the old store must not overwrite the newly selected store.
  const other=await u.call('POST','/v1/sites',{provider_id:prov.json.id,slug:'other-'+Math.random().toString(36).slice(2,7),name:'Other'});
  // Reload once to refresh the sidebar while preserving the authenticated account.
  await page.reload(); await page.locator('#toggle-artifact').click(); await page.locator('[data-art-tab="editor"]').click();
  await frame.locator('h1').waitFor();
  let release!:()=>void;const held=new Promise<void>(resolve=>release=resolve);
  let captured!:()=>void;const entered=new Promise<void>(resolve=>captured=resolve);
  await page.route(`**/v1/sites/${id}/document/preview`,async route=>{const response=await route.fetch();captured();await held;await route.fulfill({response});});
  await page.locator('[data-vp="mobile"]').click();await entered;
  await page.locator('.store-item').filter({hasText:'Other'}).click();
  await frame.locator('h1').filter({hasText:'Other'}).waitFor();
  const finished=page.waitForEvent('requestfinished',{predicate:r=>r.url().endsWith(`/v1/sites/${id}/document/preview`)});
  release();await finished;await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  expect(await frame.locator('h1').innerText()).toBe('Other');
  expect(errors).toEqual([]);
 }finally{await browser.close();await server.stop(true);h.db.close();}
},30000);

test('compiled visibility and styles respect independent desktop/mobile breakpoints in Chromium',async()=>{
 const {applyOps,compileDocumentToHtml}=await import('../src/commerce/document');
 const {getSite}=await import('../src/commerce/sites');const h=harness();const u=await h.user('responsive_'+Math.random().toString(36).slice(2,7));
 const prov=await u.call('POST','/v1/providers',{kind:'HUMAN',display_name:'Responsive'});
 const s=await u.call('POST','/v1/sites',{provider_id:prov.json.id,slug:'responsive-'+Math.random().toString(36).slice(2,7),name:'Responsive'});
 const p=authenticate(h.db,'Bearer '+u.token),doc=getSiteDocument(h.db,p,s.json.id).document,site=getSite(h.db,p,s.json.id);
 const browser=await chromium.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',headless:true});
 try{
  const page=await browser.newPage();
  for(const [desktop,mobile] of [[false,false],[true,false],[false,true],[true,true]]){
   const d=applyOps(doc,[{op:'node.set_hidden',node_id:'hero_main',breakpoint:'desktop',hidden:desktop},{op:'node.set_hidden',node_id:'hero_main',breakpoint:'mobile',hidden:mobile},{op:'node.set_style',node_id:'hero_main',breakpoint:'desktop',style:{bg:'#123456'}}]).next;
   await page.setContent(compileDocumentToHtml(d,site.spec,site.products,site.order_url,{animations:'none'}));
   for(const [width,hidden] of [[1200,desktop],[390,mobile]] as const){
    await page.setViewportSize({width,height:900});
    const el=page.locator('[data-node-id="hero_main"]');expect(await el.isVisible()).toBe(!hidden);
    if(width===1200&&!hidden)expect(await el.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe('rgb(18, 52, 86)');
   }
  }
 }finally{await browser.close();h.db.close();}
},20000);
