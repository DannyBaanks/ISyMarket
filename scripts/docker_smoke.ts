// G08: isolated Docker smoke. Throwaway containers bound to 127.0.0.1 on random ports:
//   A (defaults): sign-up must be refused, health/web up, /mcp needs a token, Origin refused.
//   B (ISYMARKET_DEV_SIGNUP=1): sign-up, provider, agent token, MCP initialize + tools/list + a call;
//     default container profile => bwrap cannot create namespaces => site publish fails closed (422).
//   C (builder profile, BUILDER_OPTS): bwrap works inside; a site is materialized and served with CSP.
//   bun run scripts/docker_smoke.ts [image]
import { $ } from "bun";

const image = process.argv[2] ?? "isymarket:dev";
const results: Record<string, unknown> = { image, image_id: (await $`docker image inspect ${image} --format {{.Id}}`.text()).trim() };
const checks: Array<[string, boolean, unknown?]> = [];
const check = (name: string, ok: boolean, detail?: unknown) => checks.push([name, ok, detail]);

// Minimum relaxation measured on Ubuntu 24.04 + Docker for bwrap to nest: all three are required
// (seccomp blocks unshare/clone(NEWUSER), AppArmor restricts userns, masked /proc blocks --proc).
// Caps stay dropped, no-new-privileges, read-only root, non-root user. See docs/DEPLOY.md.
const BUILDER_OPTS = ["--security-opt", "seccomp=unconfined", "--security-opt", "apparmor=unconfined", "--security-opt", "systempaths=unconfined"];

async function start(name: string, env: string[], extra: string[] = []) {
  await $`docker rm -f ${name}`.quiet().nothrow();
  const envArgs = env.flatMap((e) => ["-e", e]);
  await $`docker run -d --name ${name} --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges ${extra} -p 127.0.0.1::8787 ${envArgs} ${image}`.quiet();
  const port = (await $`docker port ${name} 8787/tcp`.text()).trim().split(":").pop();
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(base + "/v1/health")).ok) return base;
    } catch {}
    await Bun.sleep(250);
  }
  throw new Error(`${name} did not start: ${await $`docker logs ${name}`.nothrow().text()}`);
}
const mcp = (base: string, token: string | null, body: unknown, extra: Record<string, string> = {}) =>
  fetch(base + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: "Bearer " + token } : {}), ...extra }, body: JSON.stringify(body) });
/** Sign up a merchant on a dev-signup container, create a store with one product. */
async function makeSite(base: string, slug: string) {
  const j = async (path: string, token: string | null, body: unknown) =>
    (await fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) })).json() as Promise<any>;
  const u = await j("/v1/users", null, { handle: "m" + slug.replace(/-/g, "") });
  const pv = await j("/v1/providers", u.token, { kind: "HUMAN", display_name: "Smoke", capabilities: ["tacos"] });
  const site = await j("/v1/sites", u.token, { provider_id: pv.id, slug, name: "Smoke <script>alert(1)</script>", tagline: "t", about: "a", theme: "clean-commerce", accent: "#e85d04", contact: {}, faq: [] });
  await j(`/v1/sites/${site.id}/products`, u.token, { products: [{ sku: "A", name: "Taco", price_cents: 2500 }] });
  return { id: site.id as string, token: u.token as string };
}
const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "0" } } };

try {
  // ---- A: production defaults (note: /data is a volume; the root fs is read-only)
  const a = await start("isym-smoke-a", []);
  check("A health 200", (await fetch(a + "/v1/health")).status === 200);
  check("A web 200 with CSP", ((r) => r.status === 200 && !!r.headers.get("content-security-policy"))(await fetch(a + "/")));
  const su = await fetch(a + "/v1/users", { method: "POST", body: JSON.stringify({ handle: "intruso" }) });
  check("A sign-up refused by default (F01 fixed)", su.status === 403, su.status);
  check("A /mcp without token 401", (await mcp(a, null, INIT)).status === 401);
  check("A /mcp foreign Origin 403", (await mcp(a, "ism_" + "z".repeat(43), INIT, { origin: "http://evil.example" })).status === 403);
  const logsA = await $`docker logs isym-smoke-a`.nothrow().text();
  check("A starts with dev_signup=false payments=off", /dev_signup=false payments=off/.test(logsA), logsA.split("\n")[0]);
  check("A default profile reports sandbox=unavailable", /sandbox=unavailable/.test(logsA));
  results.bwrap_in_image = (await $`docker exec isym-smoke-a sh -c ${"command -v bwrap || echo absent"}`.nothrow().text()).trim();

  // ---- B: demo sign-up enabled
  const b = await start("isym-smoke-b", ["ISYMARKET_DEV_SIGNUP=1"]);
  const post = async (path: string, token: string | null, body: unknown) =>
    (await fetch(b + path, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) })).json() as Promise<any>;
  const u = await post("/v1/users", null, { handle: "smoke" });
  const pv = await post("/v1/providers", u.token, { kind: "AGENT", display_name: "smoke bot", capabilities: ["x"] });
  const ag = await post("/v1/tokens/agent", u.token, { provider_id: pv.id });
  const init = await mcp(b, ag.token, INIT);
  const initJson = (await init.json()) as any;
  check("B MCP initialize", init.status === 200 && initJson.result?.serverInfo?.name === "isymarket", initJson.result?.serverInfo);
  const list = (await (await mcp(b, ag.token, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })).json()) as any;
  check("B MCP tools/list = 20 tools", list.result?.tools?.length === 20, list.result?.tools?.length);
  const call = (await (await mcp(b, ag.token, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "worker.status", arguments: {} } })).json()) as any;
  check("B MCP tools/call worker.status", !call.result?.isError && call.result?.structuredContent?.provider?.id === pv.id);
  const pub = (await (await mcp(b, ag.token, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "task.publish", arguments: { title: "x", description: "y", budget_cents: 100, deadline: new Date(Date.now() + 86400_000).toISOString(), deliverables: ["z"], acceptance: { mode: "HUMAN" } } } })).json()) as any;
  check("B MCP agent cannot publish (FORBIDDEN)", pub.result?.isError === true && JSON.stringify(pub.result.content).includes("FORBIDDEN"));
  const siteB = await makeSite(b, "smoke-b");
  const pubB = await fetch(b + `/v1/sites/${siteB.id}/publish`, { method: "POST", headers: { authorization: "Bearer " + siteB.token } });
  const pubBJson = (await pubB.json()) as any;
  check("B default profile: publish fails closed 422 BUILD_FAILED", pubB.status === 422 && pubBJson.error?.code === "BUILD_FAILED", { status: pubB.status, code: pubBJson.error?.code });
  check("B unpublished site not served", (await fetch(b + "/s/smoke-b/")).status === 404);

  // ---- C: builder profile (opt-in) — the webbench materializes inside bwrap inside the container
  const c = await start("isym-smoke-c", ["ISYMARKET_DEV_SIGNUP=1"], BUILDER_OPTS);
  const logsC = await $`docker logs isym-smoke-c`.nothrow().text();
  check("C builder profile reports sandbox=ok", /sandbox=ok/.test(logsC), logsC.split("\n")[0]);
  const siteC = await makeSite(c, "smoke-c");
  const pubC = await fetch(c + `/v1/sites/${siteC.id}/publish`, { method: "POST", headers: { authorization: "Bearer " + siteC.token } });
  const pubCJson = (await pubC.json()) as any;
  check("C publish 201 with build sha256", pubC.status === 201 && /^[0-9a-f]{64}$/.test(pubCJson.build_sha256 ?? ""), { status: pubC.status, build_sha256: pubCJson.build_sha256 });
  const page = await fetch(c + "/s/smoke-c/");
  const html = await page.text();
  check("C /s/<slug>/ 200 with CSP sandbox", page.status === 200 && (page.headers.get("content-security-policy") ?? "").startsWith("sandbox "), page.status);
  // HTML context: entities. Inlined JSON in <script>: "</" escaped as "<\\/" so it cannot close the element.
  check("C merchant text escaped (entities in HTML, <\\/ in inline JSON)", html.includes("Smoke &lt;script&gt;alert(1)&lt;/script&gt;") && !html.includes("alert(1)</script>"));
  const bad = await fetch(c + `/v1/sites/${siteC.id}/products`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + siteC.token }, body: JSON.stringify({ products: [{ sku: "A", name: "x<!--<script>", price_cents: 2500 }] }) });
  check("C '<!--' in merchant text refused 400", bad.status === 400, bad.status);
  check("C store page 200", (await fetch(c + "/tienda/smoke-c")).status === 200);
} catch (e) {
  check("smoke ran without exception", false, String(e));
} finally {
  await $`docker rm -f isym-smoke-a isym-smoke-b isym-smoke-c`.quiet().nothrow();
}
results.checks = checks.map(([name, ok, detail]) => ({ name, ok, ...(detail !== undefined ? { detail } : {}) }));
results.verdict = checks.every((c) => c[1]) ? "PASS" : "FAIL";
console.log(JSON.stringify(results, null, 2));
process.exit(results.verdict === "PASS" ? 0 : 1);
