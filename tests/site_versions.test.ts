// Phase 4 / step 2: immutable site versions, preview before publish, atomic publish through a
// HostingProvider, rollback, and two merchants that cannot touch each other's sites.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { authenticate, mintToken } from "../src/core/auth";
import { verifyChain } from "../src/core/audit";
import { createOnlineOrder, quoteOnlineOrder } from "../src/commerce/orders";
import { publicCatalog, publishSite, rollbackSite, setProducts, updateSite } from "../src/commerce/sites";
import { NetlifyMockHosting } from "../src/commerce/hosting";
import { sandboxAvailable } from "../src/worker/sandbox";
import { harness } from "./helpers";

const HAS_SANDBOX = await sandboxAvailable();
const SPEC = { tagline: "t", about: "a", theme: "clean-commerce", accent: "#e85d04", contact: {}, faq: [] };

async function merchant(h: ReturnType<typeof harness>, name: string) {
  const u = await h.user(name + Math.random().toString(36).slice(2, 7));
  const prov = await u.call("POST", "/v1/providers", { kind: "HUMAN", display_name: name, capabilities: ["shop"] });
  const slug = name + "-" + Math.random().toString(36).slice(2, 7);
  const site = await u.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, name: name + " v1", ...SPEC });
  expect(site.status).toBe(201);
  await u.call("POST", `/v1/sites/${site.json.id}/products`, { products: [{ sku: "A", name: "Producto", price_cents: 1500 }] });
  return { u, providerId: prov.json.id as string, siteId: site.json.id as string, slug };
}
const get = async (h: ReturnType<typeof harness>, path: string) => {
  const r = await h.app(new Request("http://t" + path));
  return { status: r.status, headers: r.headers, text: await r.text() };
};
const setName = (m: Awaited<ReturnType<typeof merchant>>, name: string) => m.u.call("POST", `/v1/sites/${m.siteId}/spec`, { name, ...SPEC });

test.skipIf(!HAS_SANDBOX)("preview before publish; publish by version; edit -> preview v2 while v1 stays live; rollback", async () => {
  const h = harness();
  const m = await merchant(h, "tacos");
  const v1 = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(v1.status).toBe(201);
  expect(v1.json.n).toBe(1);
  expect(v1.json.preview_url).toMatch(/^\/preview\/ver_[0-9a-z]{26}\/spv_[A-Za-z0-9_-]{32}\/$/);
  // Not public yet: preview works, /s/ and the store do not.
  const pv = await get(h, v1.json.preview_url);
  expect(pv.status).toBe(200);
  expect(pv.text).toContain("tacos v1");
  expect(pv.headers.get("content-security-policy")!.startsWith("sandbox ")).toBe(true);
  expect(pv.headers.get("x-robots-tag")).toContain("noindex");
  expect(pv.headers.get("cache-control")).toBe("no-store");
  expect((await get(h, `/s/${m.slug}/`)).status).toBe(404);
  expect((await h.anon.call("GET", `/v1/public/stores/${m.slug}`)).status).toBe(404);

  const p1 = await m.u.call("POST", `/v1/sites/${m.siteId}/publish`, { version_id: v1.json.id });
  expect(p1.status).toBe(201);
  expect(p1.json.published_version).toBe(1);
  expect(p1.json.deploy).toMatchObject({ action: "PUBLISH", provider: "local", mock: false });
  expect((await get(h, `/s/${m.slug}/`)).text).toContain("tacos v1");

  await setName(m, "tacos v2");
  const v2 = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(v2.json.n).toBe(2);
  expect((await get(h, v2.json.preview_url)).text).toContain("tacos v2");
  expect((await get(h, `/s/${m.slug}/`)).text).toContain("tacos v1"); // the live site did not move

  expect((await m.u.call("POST", `/v1/sites/${m.siteId}/publish`, { version_id: v2.json.id })).status).toBe(201);
  expect((await get(h, `/s/${m.slug}/`)).text).toContain("tacos v2");

  // Rollback: only to a version that was live before, and not to the current one.
  await setName(m, "tacos v3");
  const v3 = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  const never = await m.u.call("POST", `/v1/sites/${m.siteId}/rollback`, { version_id: v3.json.id });
  expect(never.status).toBe(409);
  expect(never.json.error.code).toBe("NEVER_PUBLISHED");
  expect((await m.u.call("POST", `/v1/sites/${m.siteId}/rollback`, { version_id: v2.json.id })).status).toBe(409);
  const rb = await m.u.call("POST", `/v1/sites/${m.siteId}/rollback`, { version_id: v1.json.id });
  expect(rb.status).toBe(201);
  expect(rb.json.published_version).toBe(1);
  expect(rb.json.build_sha256).toBe(v1.json.build_sha256);
  expect((await get(h, `/s/${m.slug}/`)).text).toContain("tacos v1");
  // The public store shows the published texts, not the draft (now "tacos v3", which an agent could have written).
  expect((await h.anon.call("GET", `/v1/public/stores/${m.slug}`)).json.name).toBe("tacos v1");

  const versions = await m.u.call("GET", `/v1/sites/${m.siteId}/versions`);
  expect(versions.json.map((v: any) => [v.n, v.live])).toEqual([[3, false], [2, false], [1, true]]);
  const deploys = await m.u.call("GET", `/v1/sites/${m.siteId}/deploys`);
  expect(deploys.json.map((d: any) => `${d.action}:${d.n}`)).toEqual(["ROLLBACK:1", "PUBLISH:2", "PUBLISH:1"]);
  // Fresh preview link for an old version.
  const again = await m.u.call("POST", `/v1/sites/${m.siteId}/versions/${v3.json.id}/preview`);
  expect((await get(h, again.json.preview_url)).text).toContain("tacos v3");
  expect(verifyChain(h.db).ok).toBe(true);
});

test.skipIf(!HAS_SANDBOX)("versions are immutable in the database; preview tokens are stored hashed and expire", async () => {
  const h = harness();
  const m = await merchant(h, "pan");
  const v = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(() => h.db.query("UPDATE site_version_files SET content = x'00' WHERE version_id = ?").run(v.json.id)).toThrow(/immutable/);
  expect(() => h.db.query("DELETE FROM site_version_files WHERE version_id = ?").run(v.json.id)).toThrow(/immutable/);
  expect(() => h.db.query("UPDATE site_versions SET build_sha256 = 'x' WHERE id = ?").run(v.json.id)).toThrow(/immutable/);
  const token = v.json.preview_url.split("/")[3];
  expect(h.db.query("SELECT count(*) AS n FROM site_previews WHERE token_hash = ?").get(token)).toEqual({ n: 0 });
  // Wrong token, then an expired one.
  expect((await get(h, `/preview/${v.json.id}/spv_${"A".repeat(32)}/`)).status).toBe(404);
  h.db.query("UPDATE site_previews SET expires_at = '2000-01-01T00:00:00Z' WHERE version_id = ?").run(v.json.id);
  expect((await get(h, v.json.preview_url)).status).toBe(404);
  // Path traversal in the preview path.
  expect((await get(h, `/preview/${v.json.id}/${token}/../index.html`)).status).toBe(404);
});

test.skipIf(!HAS_SANDBOX)("an agent bound to the store may build a preview but never publish or roll back", async () => {
  const h = harness();
  const m = await merchant(h, "flores");
  const tok = await m.u.call("POST", "/v1/tokens/agent", { provider_id: m.providerId, scopes: ["site:write"] });
  const agent = h.client(tok.json.token);
  const v = await agent.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(v.status).toBe(201);
  expect((await agent.call("POST", `/v1/sites/${m.siteId}/publish`, { version_id: v.json.id })).status).toBe(403);
  expect((await agent.call("POST", `/v1/sites/${m.siteId}/rollback`, { version_id: v.json.id })).status).toBe(403);
  expect((await get(h, `/s/${m.slug}/`)).status).toBe(404);
  // The person reviews the preview the agent built and publishes it.
  expect((await m.u.call("POST", `/v1/sites/${m.siteId}/publish`, { version_id: v.json.id })).status).toBe(201);
});

test.skipIf(!HAS_SANDBOX)("two merchants are isolated: no listing, building, publishing, rolling back or previewing across stores", async () => {
  const h = harness();
  const a = await merchant(h, "alfa");
  const b = await merchant(h, "beta");
  const va = await a.u.call("POST", `/v1/sites/${a.siteId}/versions`);
  const vb = await b.u.call("POST", `/v1/sites/${b.siteId}/versions`);
  await a.u.call("POST", `/v1/sites/${a.siteId}/publish`, { version_id: va.json.id });
  await b.u.call("POST", `/v1/sites/${b.siteId}/publish`, { version_id: vb.json.id });

  // B against A's site: everything is 404 (no existence oracle).
  for (const [method, path, body] of [
    ["GET", `/v1/sites/${a.siteId}`],
    ["GET", `/v1/sites/${a.siteId}/versions`],
    ["GET", `/v1/sites/${a.siteId}/deploys`],
    ["POST", `/v1/sites/${a.siteId}/versions`],
    ["POST", `/v1/sites/${a.siteId}/versions/${va.json.id}/preview`],
    ["POST", `/v1/sites/${a.siteId}/publish`, { version_id: va.json.id }],
    ["POST", `/v1/sites/${a.siteId}/rollback`, { version_id: va.json.id }],
  ] as Array<[string, string, unknown?]>) {
    expect([method, path, (await b.u.call(method, path, body)).status]).toEqual([method, path, 404]);
  }
  // B tries to publish A's version on B's own site.
  expect((await b.u.call("POST", `/v1/sites/${b.siteId}/publish`, { version_id: va.json.id })).status).toBe(404);
  expect((await b.u.call("POST", `/v1/sites/${b.siteId}/rollback`, { version_id: va.json.id })).status).toBe(404);
  // A's preview token does not open B's version.
  const tokA = va.json.preview_url.split("/")[3];
  expect((await get(h, `/preview/${vb.json.id}/${tokA}/`)).status).toBe(404);
  // Each slug serves its own build.
  expect((await get(h, `/s/${a.slug}/`)).text).toContain("alfa v1");
  expect((await get(h, `/s/${b.slug}/`)).text).toContain("beta v1");
  expect((await get(h, `/s/${a.slug}/`)).text).not.toContain("beta v1");
  // Lists only show your own sites.
  expect((await b.u.call("GET", "/v1/sites")).json.map((s: any) => s.id)).toEqual([b.siteId]);
});

test.skipIf(!HAS_SANDBOX)("hosting provider failure is atomic: the live version does not move; netlify-mock dedupes blobs", async () => {
  const hosting = new NetlifyMockHosting();
  const h = harness(undefined, { hosting });
  const m = await merchant(h, "cafe");
  const p1 = await m.u.call("POST", `/v1/sites/${m.siteId}/publish`);
  expect(p1.status).toBe(201);
  expect(p1.json.deploy).toMatchObject({ provider: "netlify-mock", mock: true });
  expect(p1.json.deploy.url).toBe(`https://${m.slug}.netlify.mock/`);
  expect(hosting.deploys[0]!.required.length).toBeGreaterThan(0);

  await setName(m, "cafe v2");
  const v2 = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  hosting.failNext = true;
  const fail = await m.u.call("POST", `/v1/sites/${m.siteId}/publish`, { version_id: v2.json.id });
  expect(fail.status).toBe(502);
  expect(fail.json.error.code).toBe("HOSTING_FAILED");
  const site = await m.u.call("GET", `/v1/sites/${m.siteId}`);
  expect(site.json.published_version).toBe(1);
  expect((await get(h, `/s/${m.slug}/`)).text).toContain("cafe v1");
  expect(h.db.query("SELECT count(*) AS n FROM events WHERE type = 'site.deploy_failed' AND entity_id = ?").get(m.siteId)).toEqual({ n: 1 });

  expect((await m.u.call("POST", `/v1/sites/${m.siteId}/publish`, { version_id: v2.json.id })).status).toBe(201);
  // Rolling back re-deploys v1, whose blobs the provider already has: nothing to upload.
  const v1id = (await m.u.call("GET", `/v1/sites/${m.siteId}/versions`)).json.find((v: any) => v.n === 1).id;
  expect((await m.u.call("POST", `/v1/sites/${m.siteId}/rollback`, { version_id: v1id })).status).toBe(201);
  expect(hosting.deploys.at(-1)!.required).toEqual([]);
  expect((await m.u.call("GET", `/v1/sites/${m.siteId}/deploys`)).json.every((d: any) => d.mock === 1)).toBe(true);
});

test("a pre-version store keeps its published files and prices only products the owner republishes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "isym-mig-"));
  try {
    const path = join(dir, "old.sqlite");
    const db = openDb(path);
    const now = new Date().toISOString();
    db.query("INSERT INTO users (id, handle, display_name, created_at) VALUES ('usr_00000000000000000000000000','old','Old',?)").run(now);
    db.query("INSERT INTO providers (id, operator_user_id, kind, display_name, capabilities, created_at) VALUES ('prv_00000000000000000000000000','usr_00000000000000000000000000','HUMAN','Old','[]',?)").run(now);
    db.query("INSERT INTO sites (id, provider_id, slug, spec, status, build_sha256, built_at, created_by, created_at, updated_at) VALUES ('sit_00000000000000000000000000','prv_00000000000000000000000000','old-shop','{}','PUBLISHED','abc',?,'usr_00000000000000000000000000',?,?)").run(now, now, now);
    db.query("INSERT INTO site_files (site_id, path, mime, content, sha256) VALUES ('sit_00000000000000000000000000','index.html','text/html',x'3c703e6f6c643c2f703e','h')").run();
    db.close();
    const db2 = openDb(path);
    const s = db2.query("SELECT published_version_id FROM sites").get() as { published_version_id: string };
    expect(s.published_version_id).toMatch(/^ver_[0-9a-f]{26}$/);
    expect(db2.query("SELECT n, build_sha256 FROM site_versions").get()).toEqual({ n: 1, build_sha256: "abc" });
    expect(db2.query("SELECT count(*) AS n FROM site_files").get()).toEqual({ n: 1 });
    expect(db2.query("SELECT action FROM site_deploys").get()).toEqual({ action: "MIGRATED" });
    db2.close();
    const reopened = openDb(path);
    try {
      expect(reopened.query("SELECT count(*) AS n FROM site_versions").get()).toEqual({ n: 1 }); // idempotent
      const siteId = "sit_00000000000000000000000000";
      const session = mintToken(reopened, "usr_00000000000000000000000000", ["site:read", "site:write", "site:publish"], null, "legacy owner");
      const owner = authenticate(reopened, "Bearer " + session.token);
      updateSite(reopened, owner, siteId, { ...SPEC, name: "Old" });
      setProducts(reopened, owner, siteId, { products: [{ sku: "A", name: "Producto", price_cents: 2500 }] });
      const cart = { items: [{ sku: "A", qty: 1 }] };
      expect(publicCatalog(reopened, "old-shop").products).toEqual([]);
      expect(() => quoteOnlineOrder(reopened, "old-shop", cart)).toThrow("product A is not available");
      expect(() => createOnlineOrder(reopened, "old-shop", cart)).toThrow("product A is not available");

      await publishSite(reopened, owner, siteId);
      expect(quoteOnlineOrder(reopened, "old-shop", cart).total_cents).toBe(2500);
      await rollbackSite(reopened, owner, siteId, { version_id: s.published_version_id });
      expect(publicCatalog(reopened, "old-shop").products).toEqual([]);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test.skipIf(!HAS_SANDBOX)("previewing an unchanged draft reuses the newest version instead of minting a copy", async () => {
  const h = harness();
  const m = await merchant(h, "pan");
  const v1 = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(v1.json.n).toBe(1);
  const again = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(again.json).toMatchObject({ id: v1.json.id, n: 1, build_sha256: v1.json.build_sha256, reused: true });
  expect(again.json.preview_url).not.toBe(v1.json.preview_url); // a fresh link
  expect((await get(h, again.json.preview_url)).status).toBe(200);
  await setName(m, "pan v2");
  const v2 = await m.u.call("POST", `/v1/sites/${m.siteId}/versions`);
  expect(v2.json.n).toBe(2);
  expect(v2.json.reused).toBeUndefined();
  expect((await m.u.call("GET", `/v1/sites/${m.siteId}/versions`)).json.map((v: any) => v.n)).toEqual([2, 1]);
});
