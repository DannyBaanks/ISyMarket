// F12: rate-limit budgets are shared by every process on one database. Before, each process kept its own Map, so
// N processes behind one balancer gave a brute force N times the auth-failure / sign-up budget.
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { DEFAULT_LIMITS, RateLimiter } from "../src/core/ratelimit";

const dbFile = () => join(mkdtempSync(join(tmpdir(), "isym-f12-")), "m.db");
const caller = (app: (r: Request) => Promise<Response> | Response) => (path: string, token?: string, method = "GET", body?: unknown) =>
  app(new Request("http://t" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }));

describe("F12 shared rate limits", () => {
  test("auth failures spread across two app instances on one database hit one budget", async () => {
    const f = dbFile();
    const limits = { authFail: { max: 4, windowS: 600 } };
    const a = caller(createApp(openDb(f), { devSignup: true, limits }));
    const b = caller(createApp(openDb(f), { devSignup: true, limits }));
    const bad = "ism_" + "x".repeat(43);
    // 2 failures on each instance: per-process counting would leave both under 4.
    for (const c of [a, b, a, b]) expect((await c("/v1/me", bad)).status).toBe(401);
    expect((await a("/v1/me", bad)).status).toBe(429);
    expect((await b("/v1/me", bad)).status).toBe(429);
  });

  test("sign-up budget is shared too", async () => {
    const f = dbFile();
    const limits = { signup: { max: 2, windowS: 600 } };
    const a = caller(createApp(openDb(f), { devSignup: true, limits }));
    const b = caller(createApp(openDb(f), { devSignup: true, limits }));
    expect((await a("/v1/users", undefined, "POST", { handle: "f12a" })).status).toBe(201);
    expect((await b("/v1/users", undefined, "POST", { handle: "f12b" })).status).toBe(201);
    expect((await a("/v1/users", undefined, "POST", { handle: "f12c" })).status).toBe(429);
  });

  test("window expiry restarts the shared bucket; global stays per process", () => {
    let t = 1_000_000;
    const db = openDb(":memory:");
    const lim = { ...DEFAULT_LIMITS, authFail: { max: 2, windowS: 10 }, global: { max: 1, windowS: 10 } };
    const r1 = new RateLimiter(lim, () => t, db);
    const r2 = new RateLimiter(lim, () => t, db);
    r1.hit("authFail", "ip");
    r2.hit("authFail", "ip");
    expect(r1.blocked("authFail", "ip")).toBeGreaterThan(0);
    t += 10_000;
    expect(r2.blocked("authFail", "ip")).toBe(0);
    expect(r2.hit("authFail", "ip")).toBe(0);
    expect(r1.hit("global", "ip")).toBe(0);
    expect(r2.hit("global", "ip")).toBe(0); // separate process memory
    expect(r1.hit("global", "ip")).toBeGreaterThan(0);
  });

  test("two real processes hitting concurrently lose no increments", async () => {
    const f = dbFile();
    openDb(f).close();
    const N = 400;
    const run = () => Bun.spawn(["bun", join(import.meta.dir, "fixtures/f12_hammer.ts"), f, String(N)], { stdout: "ignore", stderr: "pipe" });
    const ps = [run(), run()];
    const codes = await Promise.all(ps.map((p) => p.exited));
    expect(codes).toEqual([0, 0]);
    const row = openDb(f).query("SELECT n FROM rate_buckets WHERE k = ?").get("authFail\n203.0.113.9") as { n: number };
    expect(row.n).toBe(2 * N);
  }, 60_000);
});
