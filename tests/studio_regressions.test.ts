import { expect, test } from 'bun:test';
import { harness } from './helpers';
import { authenticate } from '../src/core/auth';
import { getSite } from '../src/commerce/sites';
import { applyOps, compileDocumentToHtml, getSiteDocument } from '../src/commerce/document';
import { runStudioOrchestrator } from '../src/agents/orchestrator';

async function store() {
  const h = harness(); const u = await h.user('audit_' + Math.random().toString(36).slice(2,8));
  const prov = await u.call('POST','/v1/providers',{kind:'HUMAN',display_name:'Audit'});
  const s = await u.call('POST','/v1/sites',{provider_id:prov.json.id,slug:'audit-'+Math.random().toString(36).slice(2,8),name:'Audit',faq:[{q:'Question',a:'Answer'}]});
  const p = authenticate(h.db,'Bearer '+u.token); const id=s.json.id;
  const doc=getSiteDocument(h.db,p,id).document; const site=getSite(h.db,p,id);
  const compile=(d:any,editor=false)=>compileDocumentToHtml(d,site.spec,site.products,site.order_url,editor?{editorNonce:'audit-nonce'}:{});
  return {h,u,p,id,doc,compile};
}
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='+' '.repeat(40);

test('revocation during FLUX prevents subsequent image, document and build writes',async()=>{
  const {h,p,id}=await store(); const old=process.env.ISYMARKET_NIM_API_KEY; process.env.ISYMARKET_NIM_API_KEY='audit-fake';
  let rev=0;
  try {
    await expect(runStudioOrchestrator(h.db,p,id,{goal:'audit storefront',fetchImpl:(async()=>{
      rev=getSiteDocument(h.db,p,id).revision;
      h.db.query("UPDATE api_tokens SET revoked_at = datetime('now') WHERE id = ?").run(p.tokenId);
      return Response.json({artifacts:[{base64:png}]});
    }) as unknown as typeof fetch})).rejects.toThrow();
    expect(getSiteDocument(h.db,p,id).revision).toBe(rev);
    expect((h.db.query('SELECT count(*) n FROM site_media').get() as any).n).toBe(0);
    expect((h.db.query('SELECT count(*) n FROM site_versions').get() as any).n).toBe(0);
  } finally {if(old===undefined) delete process.env.ISYMARKET_NIM_API_KEY; else process.env.ISYMARKET_NIM_API_KEY=old;h.db.close();}
});

test('desktop-only hiding preserves the mobile node and desktop styles are emitted',async()=>{
 const {h,doc,compile}=await store();
 const next=applyOps(doc,[{op:'node.set_hidden',node_id:'hero_main',hidden:true,breakpoint:'desktop'},{op:'node.set_style',node_id:'hero_main',breakpoint:'desktop',style:{bg:'#123456'}}]).next;
 expect(compile(next)).toContain('data-node-id="hero_main"');
 expect(compile(next)).toContain('@media (min-width:721px)');
 expect(compile(next)).toContain('background:#123456!important'); h.db.close();
});

test('quick CTA renders heading, body and its configured button label',async()=>{
 const {h,doc,compile}=await store(); const next=applyOps(doc,[{op:'node.insert',parent_id:doc.root.id,node:{id:'audit_cta',type:'cta',props:{heading:'UNIQUE_HEADING',body:'UNIQUE_BODY',cta_label:'UNIQUE_BUTTON'}}}]).next;
 for(const text of ['UNIQUE_HEADING','UNIQUE_BODY','UNIQUE_BUTTON']) expect(compile(next)).toContain(text);h.db.close();
});

test('inline bindings distinguish footer note and never bind product names or FAQ answers to headings',async()=>{
 const {h,doc,compile}=await store(); const html=compile(doc,true);
 expect(html).toContain('data-edit-field="note"');
 expect(html).toContain('data-edit-field="line"');
 expect(html).toContain('data-edit-field="title"');
 expect(html).not.toContain('function fieldFor');
 h.db.close();
});

test('structural auditor blocks empty catalog and receipts identify the exact audited build',async()=>{
 const {h,p,id}=await store(); const r=await runStudioOrchestrator(h.db,p,id,{goal:'audit storefront',generate_images:false});
 expect(r.status).toBe('BLOCKED');
 expect((r as any).audit.kind).toBe('structural');
 expect((r as any).audit.visual_verified).toBe(false);
 expect((r as any).audit.build_sha256).toBeTruthy();
 expect(r.stages[2]?.status).toBe('FAILED'); h.db.close();
});

test('preview returns document and HTML from one revision',async()=>{
 const {h,u,id}=await store(); const r=await u.call('GET',`/v1/sites/${id}/document/preview`);
 expect(r.json.document_state?.revision).toBe(r.json.revision);
 expect(r.json.document_state?.document.schema).toBe('isymarket.document/v1'); h.db.close();
});

test('an already aborted session cannot start orchestration through the workbench',async()=>{
 const {callTool}=await import('../src/agents/workbench');
 const {h,u,p,id}=await store(); const ac=new AbortController();ac.abort();
 const before=getSiteDocument(h.db,p,id).revision;
 const r=await callTool(h.db,'Bearer '+u.token,id,'studio_orchestrate',{goal:'audit storefront',generate_images:false},undefined,{signal:ac.signal}) as any;
 expect(r.error?.code).toBe('CANCELLED');expect(getSiteDocument(h.db,p,id).revision).toBe(before);h.db.close();
});

test('session abort reaches the FLUX request and prevents image writes',async()=>{
 const {h,p,id}=await store();const old=process.env.ISYMARKET_NIM_API_KEY;process.env.ISYMARKET_NIM_API_KEY='audit-fake';
 const ac=new AbortController();let observedAbort=false;
 try{
  await expect(runStudioOrchestrator(h.db,p,id,{goal:'audit storefront',signal:ac.signal,fetchImpl:((_:unknown,init?:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
   init!.signal!.addEventListener('abort',()=>{observedAbort=true;reject(new DOMException('Aborted','AbortError'));},{once:true});
   ac.abort();
  })) as typeof fetch})).rejects.toThrow(/cancelled/);
  expect(observedAbort).toBe(true);expect((h.db.query('SELECT count(*) n FROM site_media').get() as any).n).toBe(0);
 }finally{if(old===undefined)delete process.env.ISYMARKET_NIM_API_KEY;else process.env.ISYMARKET_NIM_API_KEY=old;h.db.close();}
});

test('audit follows edits made during image generation and binds receipts to immutable bytes',async()=>{
 const {patchSiteDocument}=await import('../src/commerce/document');const {sha256Hex}=await import('../src/core/util');
 const {h,p,id,u}=await store();await u.call('POST',`/v1/sites/${id}/products`,{products:[{sku:'CAFE',name:'Coffee',price_cents:10000}]});
 const old=process.env.ISYMARKET_NIM_API_KEY;process.env.ISYMARKET_NIM_API_KEY='audit-fake';
 try{
  const r=await runStudioOrchestrator(h.db,p,id,{goal:'audit storefront',fetchImpl:(async()=>{
   const cur=getSiteDocument(h.db,p,id);patchSiteDocument(h.db,p,id,{expected_revision:cur.revision,ops:[{op:'node.set_text',node_id:'hero_main',field:'title',value:'Concurrent change'}]});return new Response('{}',{status:503});
  }) as unknown as typeof fetch});
  expect(r.status).toBe('READY_FOR_REVIEW');expect(r.revision).toBe(getSiteDocument(h.db,p,id).revision);
  const file=h.db.query("SELECT content FROM site_version_files WHERE version_id=? AND path='index.html'").get(r.audit.version_id) as any;
  expect(new TextDecoder().decode(file.content)).toContain('Concurrent change');expect(r.audit.html_sha256).toBe(sha256Hex(file.content));
 }finally{if(old===undefined)delete process.env.ISYMARKET_NIM_API_KEY;else process.env.ISYMARKET_NIM_API_KEY=old;h.db.close();}
});

test('rebuilding a document invalidates cached versions from an older compiler',async()=>{
 const {buildVersion}=await import('../src/commerce/sites');const {patchSiteDocument}=await import('../src/commerce/document');const {canonical,newId}=await import('../src/core/util');
 const {h,p,id}=await store();patchSiteDocument(h.db,p,id,{ops:[{op:'node.set_text',node_id:'hero_main',field:'title',value:'Recompile'}]});
 const first=await buildVersion(h.db,p,id);
 const row=h.db.query('SELECT spec FROM site_versions WHERE id=?').get(first.id) as any;const legacy=JSON.parse(row.spec);delete legacy._document_compiler;
 const legacyId=newId('ver');
 h.db.query('INSERT INTO site_versions (id,site_id,n,spec,products,build_sha256,build_ms,created_by,created_at) SELECT ?,site_id,n+1,?,products,build_sha256,build_ms,created_by,created_at FROM site_versions WHERE id=?').run(legacyId,canonical(legacy),first.id);
 h.db.query('INSERT INTO site_version_files(version_id,path,mime,content,sha256) SELECT ?,path,mime,content,sha256 FROM site_version_files WHERE version_id=?').run(legacyId,first.id);
 const second=await buildVersion(h.db,p,id);expect(second.id).not.toBe(legacyId);
 expect((await buildVersion(h.db,p,id)).id).toBe(second.id);h.db.close();
});
