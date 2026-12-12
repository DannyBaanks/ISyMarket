import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { openDb } from "../src/core/db";
import { createApp, matchCorsOrigin } from "../src/api/server";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { HostingError, NetlifyHosting } from "../src/commerce/hosting";
import { orderPathFor } from "../src/commerce/sites";

const SECRET = "whsec_dGVzdHNlY3JldGZvcnBleWhvc3QxMjM0NTY3ODkw";

describe("PeyHost CORS + NetlifyHosting", () => {
  test("matchCorsOrigin enforces exact + single-label HTTPS wildcard and rejects spoofs", () => {
    const allow = ["https://mi-tienda.example.com", "https://*.netlify.app", "http://localhost:8888"];
    expect(matchCorsOrigin("https://mi-tienda.example.com", allow)).toBe("https://mi-tienda.example.com");
    expect(matchCorsOrigin("https://isymarket-demo.netlify.app", allow)).toBe("https://isymarket-demo.netlify.app");
    expect(matchCorsOrigin("https://deploy-preview-7--isymarket-demo.netlify.app", allow)).toBe("https://deploy-preview-7--isymarket-demo.netlify.app");
    expect(matchCorsOrigin("http://localhost:8888", allow)).toBe("http://localhost:8888");

    // Spoofs / downgrades / multi-label tricks must be rejected
    expect(matchCorsOrigin("https://evil-netlify.app", allow)).toBeNull();
    expect(matchCorsOrigin("https://isymarket.netlify.app.evil.com", allow)).toBeNull();
    expect(matchCorsOrigin("https://a.b.netlify.app", allow)).toBeNull();
    expect(matchCorsOrigin("http://isymarket-demo.netlify.app", allow)).toBeNull();
    expect(matchCorsOrigin("https://isymarket-demo.netlify.app:8443", allow)).toBeNull();
    expect(matchCorsOrigin("https://otro.com", allow)).toBeNull();
    expect(matchCorsOrigin(null, allow)).toBeNull();
  });

  test("orderPathFor keeps local relative path by default and uses publicUrl when configured", () => {
    expect(orderPathFor("mi-tienda")).toBe("/tienda/mi-tienda");
    expect(orderPathFor("mi-tienda", null)).toBe("/tienda/mi-tienda");
    expect(orderPathFor("mi-tienda", "https://dannyisyco.tail379054.ts.net:10000/")).toBe("https://dannyisyco.tail379054.ts.net:10000/tienda/mi-tienda");
  });

  test("scoped CORS allows public PeyHost checkout from Netlify and blocks admin/merchant routes", async () => {
    const db = openDb(":memory:");
    const pey = new FixturePeyClient();
    const payments: PaymentsConfig = {
      mode: "fixture",
      client: pey,
      webhookSecret: SECRET,
      accountOwnerHandle: "danny",
      platformAuthorized: false,
      qrExpirationS: 900,
    };
    const app = createApp(db, {
      devSignup: true,
      payments,
      publicUrl: "https://peyhost.example.com",
      corsOrigins: ["https://*.netlify.app"],
    });

    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const h: Record<string, string> = { ...headers };
      if (body !== undefined) h["content-type"] = "application/json";
      const res = await app(new Request(`http://127.0.0.1${path}`, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined }));
      const json = await res.json().catch(() => null);
      return { status: res.status, headers: res.headers, json };
    };

    // Bootstrap merchant + published store
    const u = await call("POST", "/v1/users", { handle: "danny", name: "Danny" });
    const auth = { authorization: `Bearer ${u.json.token}` };
    const prov = await call("POST", "/v1/providers", { display_name: "PeyHost Shop", kind: "HUMAN" }, auth);
    const site = await call("POST", "/v1/sites", { provider_id: prov.json.id, slug: "netlify-shop", name: "Netlify Shop" }, auth);
    await call("POST", `/v1/sites/${site.json.id}/products`, { products: [{ sku: "CAFE-1", name: "Cafe", price_cents: 5000 }] }, auth);
    await call("POST", `/v1/sites/${site.json.id}/publish`, {}, auth);

    const origin = "https://mi-tienda-demo.netlify.app";

    // Preflight allowed on public order route
    const pre = await call("OPTIONS", "/v1/public/stores/netlify-shop/orders", undefined, { origin });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe(origin);
    expect(pre.headers.get("access-control-allow-headers")).toContain("X-Order-Token");

    // Preflight rejected for untrusted origin
    const badPre = await call("OPTIONS", "/v1/public/stores/netlify-shop/orders", undefined, { origin: "https://evil.com" });
    expect(badPre.status).toBe(403);
    expect(badPre.headers.get("access-control-allow-origin")).toBeNull();

    // Cross-origin catalog -> order -> pay LINK
    const cat = await call("GET", "/v1/public/stores/netlify-shop", undefined, { origin });
    expect(cat.status).toBe(200);
    expect(cat.headers.get("access-control-allow-origin")).toBe(origin);

    const ord = await call("POST", "/v1/public/stores/netlify-shop/orders", {
      items: [{ sku: "CAFE-1", qty: 1 }],
      expected_version_id: cat.json.site_version_id,
    }, { origin });
    expect(ord.status).toBe(201);
    expect(ord.headers.get("access-control-allow-origin")).toBe(origin);
    const answer = `/v1/orders/${ord.json.order.id}/answer`;
    expect((await call("OPTIONS", answer, undefined, { origin })).status).toBe(204);
    expect((await call("OPTIONS", answer, undefined, { origin: "https://evil.com" })).status).toBe(403);
    expect((await call("POST", answer, { accept: true }, { origin })).status).not.toBe(201);

    const pay = await call("POST", `/v1/orders/${ord.json.order.id}/pay`, { method: "LINK" }, {
      origin,
      "x-order-token": ord.json.order_token,
    });
    expect(pay.status).toBe(201);
    expect(pay.headers.get("access-control-allow-origin")).toBe(origin);
    expect(pay.json.payment.link_url).toBeTruthy();

    // Merchant/admin route NEVER emits CORS headers even for an allowed origin
    const sitesRes = await call("GET", "/v1/sites", undefined, { ...auth, origin });
    expect(sitesRes.status).toBe(200);
    expect(sitesRes.headers.get("access-control-allow-origin")).toBeNull();

    // Order cancel (merchant-only) NEVER emits CORS headers
    const cancelPre = await call("OPTIONS", `/v1/orders/${ord.json.order.id}/cancel`, undefined, { origin });
    expect(cancelPre.headers.get("access-control-allow-origin")).toBeNull();
  });

  test("NetlifyHosting uploads only required SHA-1 digests and fails atomically without leaking token", async () => {
    const f1 = new TextEncoder().encode("<html>tienda</html>");
    const f2 = new TextEncoder().encode("body{color:#fff}");
    const sha1_1 = createHash("sha1").update(f1).digest("hex");
    const sha1_2 = createHash("sha1").update(f2).digest("hex");
    const calls: Array<{ method: string; url: string; bodyLen: number }> = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const bodyLen = init?.body instanceof Uint8Array ? init.body.byteLength : typeof init?.body === "string" ? init.body.length : 0;
      calls.push({ method, url, bodyLen });
      if (method === "POST" && url.endsWith("/sites/site_abc/deploys")) {
        const parsed = JSON.parse(String(init?.body));
        expect(parsed.files["/index.html"]).toBe(sha1_1);
        expect(parsed.files["/assets/app.css"]).toBe(sha1_2);
        // Simulate Netlify already having f2 cached, only requiring f1
        return new Response(JSON.stringify({ id: "dep_netlify_1", required: [sha1_1], ssl_url: "https://mi-tienda.netlify.app" }), { status: 200 });
      }
      if (method === "PUT" && url.endsWith("/deploys/dep_netlify_1/files/index.html")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    const hosting = new NetlifyHosting({ token: "nfp_secret_token_never_leak", siteId: "site_abc", fetchImpl: mockFetch });
    const res = await hosting.deploy({
      siteId: "sit_1",
      slug: "mi-tienda",
      versionId: "ver_1",
      files: [
        { path: "index.html", sha256: "a", content: f1 },
        { path: "assets/app.css", sha256: "b", content: f2 },
      ],
    });
    expect(res).toEqual({ externalId: "dep_netlify_1", url: "https://mi-tienda.netlify.app" });
    expect(calls.length).toBe(2); // 1 POST deploy + 1 PUT only for missing file

    // Error path must throw HostingError and NEVER leak the token
    const failHosting = new NetlifyHosting({
      token: "nfp_secret_token_never_leak",
      siteId: "site_abc",
      fetchImpl: (async () => new Response("Unauthorized", { status: 401 })) as unknown as typeof fetch,
    });
    let errMsg = "";
    try {
      await failHosting.deploy({ siteId: "sit_1", slug: "mi-tienda", versionId: "ver_1", files: [{ path: "index.html", sha256: "a", content: f1 }] });
    } catch (e) {
      expect(e).toBeInstanceOf(HostingError);
      errMsg = (e as Error).message;
    }
    expect(errMsg).toContain("HTTP 401");
    expect(errMsg).not.toContain("nfp_secret_token_never_leak");
  });
});
