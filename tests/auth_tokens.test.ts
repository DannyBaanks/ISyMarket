import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { activeContract, harness } from "./helpers";

describe("tokens: expiry, revocation, delegate scopes (S02/S03)", () => {
  test("expired token is rejected", async () => {
    const h = harness();
    const a = await h.user("alice");
    h.db.query("UPDATE api_tokens SET expires_at = ? WHERE user_id = ?").run(new Date(Date.now() - 1000).toISOString(), a.id);
    const r = await a.call("GET", "/v1/me");
    expect(r.status).toBe(401);
    expect(r.json.error.message).toBe("token expired");
  });

  test("token without expiry fails closed", async () => {
    const h = harness();
    const a = await h.user("alice");
    h.db.query("UPDATE api_tokens SET expires_at = NULL WHERE user_id = ?").run(a.id);
    expect((await a.call("GET", "/v1/me")).status).toBe(401);
  });

  test("revoked agent token stops working; agent cannot revoke or mint", async () => {
    const h = harness();
    const a = await h.user("alice");
    const prov = await a.call("POST", "/v1/providers", { kind: "AGENT", display_name: "Bot", capabilities: ["code"] });
    const t = await a.call("POST", "/v1/tokens/agent", { provider_id: prov.json.id, ttl_s: 3600 });
    expect(t.status).toBe(201);
    expect(t.json.kind).toBe("agent");
    expect(Date.parse(t.json.expires_at)).toBeLessThanOrEqual(Date.now() + 3600_000 + 1000);
    const agent = h.client(t.json.token);
    expect((await agent.call("GET", "/v1/me")).json.token_kind).toBe("agent");
    expect((await agent.call("POST", "/v1/tokens/agent", { provider_id: prov.json.id })).status).toBe(403);
    expect((await agent.call("POST", `/v1/tokens/${t.json.token_id}/revoke`)).status).toBe(403);
    expect((await a.call("POST", `/v1/tokens/${t.json.token_id}/revoke`)).status).toBe(201);
    expect((await agent.call("GET", "/v1/me")).status).toBe(401);
    // someone else's token cannot be revoked by id
    const b = await h.user("bob");
    const t2 = await a.call("POST", "/v1/tokens/agent", { provider_id: prov.json.id });
    expect((await b.call("POST", `/v1/tokens/${t2.json.token_id}/revoke`)).status).toBe(403);
  });

  test("ttl above the ceiling is rejected", async () => {
    const h = harness();
    const a = await h.user("alice");
    expect((await a.call("POST", "/v1/tokens/delegate", { ttl_s: 30 * 86400 })).status).toBe(400);
  });

  test("delegate token publishes tasks but cannot award, sign, pay or hold other scopes", async () => {
    const h = harness();
    const a = await h.user("alice");
    for (const bad of [["award:write"], ["bid:write"], ["payment:write"], ["token:write"], ["site:read"]]) {
      expect((await a.call("POST", "/v1/tokens/delegate", { scopes: bad })).status).toBe(403);
    }
    const d = await a.call("POST", "/v1/tokens/delegate", {});
    expect(d.json.scopes).toEqual(["market:read", "task:write"]);
    const del = h.client(d.json.token);
    const task = await del.call("POST", "/v1/tasks", {
      title: "Traducir un párrafo",
      description: "Del inglés al español.",
      budget_cents: 10000,
      deadline: new Date(Date.now() + 5 * 86400_000).toISOString(),
      deliverables: ["texto"],
      acceptance: { mode: "HUMAN", criteria: ["fiel"] },
    });
    expect(task.status).toBe(201);
    expect(task.json.buyer_user_id ?? a.id).toBe(a.id);
    expect((await del.call("POST", `/v1/tasks/${task.json.id}/award`, { bid_id: "bid_00000000000000000000000000" })).status).toBe(403);
    expect((await del.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "X", capabilities: ["x"] })).status).toBe(403);
    expect((await del.call("GET", "/v1/tokens")).status).toBe(403);
  });

  test("tampered row: delegate kind with human-only scopes still cannot use them", async () => {
    const h = harness();
    const a = await h.user("alice");
    const d = await a.call("POST", "/v1/tokens/delegate", {});
    h.db.query("UPDATE api_tokens SET scopes = ? WHERE id = ?").run(JSON.stringify(["market:read", "task:write", "token:write", "provider:write"]), d.json.token_id);
    const del = h.client(d.json.token);
    expect((await del.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "X", capabilities: ["x"] })).status).toBe(403);
    expect((await del.call("POST", "/v1/tokens/delegate", {})).status).toBe(403);
  });

  test("reduced tokens cannot read private market or merchant records", async () => {
    const h = harness();
    const s = await activeContract(h);
    const delivery = await s.seller.call("POST", `/v1/contracts/${s.contractId}/deliveries`, { content: "private delivery" });
    const site = await s.seller.call("POST", "/v1/sites", {
      provider_id: s.providerId,
      slug: "private-" + Math.random().toString(36).slice(2, 10),
      name: "Private shop",
    });
    const customer = await s.seller.call("POST", `/v1/sites/${site.json.id}/customers`, { display_name: "Private customer", note: "Private note" });

    const emptyDelegate = await s.seller.call("POST", "/v1/tokens/delegate", { scopes: [] });
    const taskDelegate = await s.seller.call("POST", "/v1/tokens/delegate", { scopes: ["task:write"] });
    const emptyAgent = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId, scopes: [] });
    const bidAgent = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId, scopes: ["bid:write"] });
    const privateReads = [
      `/v1/tasks/${s.taskId}/bids`,
      "/v1/contracts",
      `/v1/contracts/${s.contractId}`,
      `/v1/deliveries/${delivery.json.delivery_id}`,
      "/v1/sites",
      `/v1/sites/${site.json.id}`,
      `/v1/sites/${site.json.id}/customers/${customer.json.id}`,
      `/v1/sites/${site.json.id}/accounting/summary`,
      `/v1/providers/${s.providerId}/payout-account`,
    ];
    for (const token of [emptyDelegate.json.token, taskDelegate.json.token, emptyAgent.json.token, bidAgent.json.token]) {
      const reduced = h.client(token);
      for (const path of privateReads) expect((await reduced.call("GET", path)).status).toBe(403);
    }

    const sellerDelegateToken = await s.seller.call("POST", "/v1/tokens/delegate", {});
    const sellerDelegate = h.client(sellerDelegateToken.json.token);
    expect((await sellerDelegate.call("GET", `/v1/tasks/${s.taskId}/bids`)).json).toEqual([]);
    expect((await sellerDelegate.call("GET", "/v1/contracts")).json).toEqual([]);
    expect((await sellerDelegate.call("GET", `/v1/contracts/${s.contractId}`)).status).toBe(404);

    const buyerDelegateToken = await s.buyer.call("POST", "/v1/tokens/delegate", {});
    const buyerDelegate = h.client(buyerDelegateToken.json.token);
    expect((await buyerDelegate.call("GET", `/v1/contracts/${s.contractId}`)).status).toBe(200);

    const scopedToken = await s.seller.call("POST", "/v1/tokens/agent", {
      provider_id: s.providerId,
      scopes: ["market:read", "site:read"],
    });
    const scoped = h.client(scopedToken.json.token);
    expect((await scoped.call("GET", `/v1/contracts/${s.contractId}`)).status).toBe(200);
    expect((await scoped.call("GET", `/v1/deliveries/${delivery.json.delivery_id}`)).status).toBe(200);
    expect((await scoped.call("GET", `/v1/sites/${site.json.id}`)).status).toBe(200);
    expect((await scoped.call("GET", `/v1/sites/${site.json.id}/customers/${customer.json.id}`)).status).toBe(200);
  });
});

describe("rate limits (S09)", () => {
  test("auth failures lock the IP out with 429, valid tokens included", async () => {
    const db = openDb(":memory:");
    const app = createApp(db, { devSignup: true, limits: { authFail: { max: 5, windowS: 600 } } });
    const call = (path: string, token?: string, method = "GET", body?: unknown) =>
      app(new Request("http://t" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }));
    const u = await (await call("/v1/users", undefined, "POST", { handle: "alice" })).json();
    for (let i = 0; i < 5; i++) expect((await call("/v1/me", "ism_" + "x".repeat(43))).status).toBe(401);
    const blocked = await call("/v1/me", u.token);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    // public reads without credentials still work
    expect((await call("/v1/tasks")).status).toBe(200);
  });

  test("sign-up is limited per IP", async () => {
    const app = createApp(openDb(":memory:"), { devSignup: true, limits: { signup: { max: 3, windowS: 600 } } });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await app(new Request("http://t/v1/users", { method: "POST", body: JSON.stringify({ handle: "user" + i }) }))).status);
    expect(codes).toEqual([201, 201, 201, 429, 429]);
  });

  test("sensitive writes are limited per user, not per token", async () => {
    const h = harness();
    const app = createApp(h.db, { devSignup: true, limits: { sensitive: { max: 2, windowS: 60 } } });
    const a = await h.user("alice");
    const prov = await a.call("POST", "/v1/providers", { kind: "AGENT", display_name: "Bot", capabilities: ["code"] });
    const mint = () => app(new Request("http://t/v1/tokens/agent", { method: "POST", headers: { authorization: "Bearer " + a.token }, body: JSON.stringify({ provider_id: prov.json.id }) }));
    expect([(await mint()).status, (await mint()).status, (await mint()).status]).toEqual([201, 201, 429]);
  });

  test("X-Forwarded-For is ignored unless trustProxy", async () => {
    const app = createApp(openDb(":memory:"), { devSignup: true, limits: { signup: { max: 1, windowS: 600 } } });
    const s1 = await app(new Request("http://t/v1/users", { method: "POST", headers: { "x-forwarded-for": "1.1.1.1" }, body: JSON.stringify({ handle: "aaa" }) }));
    const s2 = await app(new Request("http://t/v1/users", { method: "POST", headers: { "x-forwarded-for": "2.2.2.2" }, body: JSON.stringify({ handle: "bbb" }) }));
    expect([s1.status, s2.status]).toEqual([201, 429]);
  });

  test("trustProxy keys on the right-most X-Forwarded-For hop: a forged left part does not reset the limit", async () => {
    const app = createApp(openDb(":memory:"), { devSignup: true, trustProxy: true, limits: { signup: { max: 2, windowS: 600 } } });
    const codes: number[] = [];
    // The client forges the left part; the proxy appends the address it really saw (203.0.113.7).
    for (let i = 0; i < 4; i++) codes.push((await app(new Request("http://t/v1/users", { method: "POST", headers: { "x-forwarded-for": `10.0.0.${i}, 203.0.113.7` }, body: JSON.stringify({ handle: "spam" + i }) }))).status);
    expect(codes).toEqual([201, 201, 429, 429]);
  });

  test("behind a proxy, one client's auth failures do not lock out another client", async () => {
    const app = createApp(openDb(":memory:"), { devSignup: true, trustProxy: true, limits: { authFail: { max: 3, windowS: 600 } } });
    const proxy = { requestIP: () => ({ address: "172.17.0.1" }) }; // every request arrives from the proxy
    const call = (xff: string, token?: string, method = "GET", body?: unknown) =>
      app(new Request("http://t" + (body ? "/v1/users" : "/v1/me"), { method, headers: { "x-forwarded-for": xff, ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), proxy);
    const merchant = await (await call("198.51.100.20", undefined, "POST", { handle: "panaderia" })).json();
    for (let i = 0; i < 3; i++) expect((await call("198.51.100.66", "ism_" + "x".repeat(43))).status).toBe(401);
    expect((await call("198.51.100.66", "ism_" + "x".repeat(43))).status).toBe(429);
    expect((await call("198.51.100.20", merchant.token)).status).toBe(200);
  });
});

describe("migration from a phase-2 database", () => {
  test("adds kind/expires_at, marks provider-bound rows as agents, keeps rows", () => {
    // portable temp path: on Windows TMPDIR is usually unset and "/tmp" is not a writable location
    const path = join(tmpdir(), `ism_mig_${Date.now()}.sqlite`);
    const old = new Database(path, { create: true });
    old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE api_tokens (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, provider_id TEXT, scopes TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, revoked_at TEXT);
      INSERT INTO users VALUES ('usr_1','a','a','x');
      INSERT INTO api_tokens VALUES ('tok_h','h1','usr_1',NULL,'[]','','x',NULL), ('tok_a','h2','usr_1','prv_1','[]','','x',NULL);`);
    old.close();
    const db = openDb(path);
    const rows = db.query("SELECT id, kind, expires_at FROM api_tokens ORDER BY id").all() as any[];
    expect(rows.map((r) => [r.id, r.kind])).toEqual([["tok_a", "agent"], ["tok_h", "human"]]);
    expect(rows.every((r) => Date.parse(r.expires_at) > Date.now())).toBe(true);
    db.close();
    for (const f of [path, path + "-wal", path + "-shm"]) try { require("node:fs").unlinkSync(f); } catch {}
  });
});

describe("F01 regression: sign-up gate", () => {
  test("devSignup=false refuses POST /v1/users (was bypassed in a0f6b64)", async () => {
    const app = createApp(openDb(":memory:"), { devSignup: false });
    const r = await app(new Request("http://t/v1/users", { method: "POST", body: JSON.stringify({ handle: "intruso" }) }));
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe("SIGNUP_DISABLED");
  });
});
