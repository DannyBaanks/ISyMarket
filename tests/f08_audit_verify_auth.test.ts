// F08: GET /v1/audit/verify exposes the chain head (count + hash). It must not be public.
import { describe, expect, test } from "bun:test";
import { harness } from "./helpers";

describe("F08 audit verify requires authentication and market:read", () => {
  test("anonymous callers are refused", async () => {
    const h = harness();
    const r = await h.anon.call("GET", "/v1/audit/verify");
    expect(r.status).toBe(401);
    expect(r.json.head).toBeUndefined();
  });

  test("a token without market:read is refused", async () => {
    const h = harness();
    const u = await h.user("f08narrow" + Math.random().toString(36).slice(2, 8));
    const t = await u.call("POST", "/v1/tokens/delegate", { label: "solo tareas", scopes: ["task:write"] });
    expect(t.status).toBe(201);
    const r = await h.client(t.json.token).call("GET", "/v1/audit/verify");
    expect(r.status).toBe(403);
    expect(r.json.head).toBeUndefined();
  });

  test("a token with market:read gets the verification result", async () => {
    const h = harness();
    const u = await h.user("f08reader" + Math.random().toString(36).slice(2, 8));
    const r = await u.call("GET", "/v1/audit/verify");
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    expect(typeof r.json.head).toBe("string");
  });
});
