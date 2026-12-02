// G08: isolated Docker smoke. Two throwaway containers bound to 127.0.0.1 on random ports:
//   A (defaults): sign-up must be refused, health/web up, /mcp needs a token, Origin refused.
//   B (ISYMARKET_DEV_SIGNUP=1): sign-up, provider, agent token, MCP initialize + tools/list + a call.
//   bun run scripts/docker_smoke.ts [image]
import { $ } from "bun";

const image = process.argv[2] ?? "isymarket:dev";
const results: Record<string, unknown> = { image, image_id: (await $`docker image inspect ${image} --format {{.Id}}`.text()).trim() };
const checks: Array<[string, boolean, unknown?]> = [];
const check = (name: string, ok: boolean, detail?: unknown) => checks.push([name, ok, detail]);

async function start(name: string, env: string[]) {
  await $`docker rm -f ${name}`.quiet().nothrow();
  const envArgs = env.flatMap((e) => ["-e", e]);
  await $`docker run -d --name ${name} --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1::8787 ${envArgs} ${image}`.quiet();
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
} catch (e) {
  check("smoke ran without exception", false, String(e));
} finally {
  await $`docker rm -f isym-smoke-a isym-smoke-b`.quiet().nothrow();
}
results.checks = checks.map(([name, ok, detail]) => ({ name, ok, ...(detail !== undefined ? { detail } : {}) }));
results.verdict = checks.every((c) => c[1]) ? "PASS" : "FAIL";
console.log(JSON.stringify(results, null, 2));
process.exit(results.verdict === "PASS" ? 0 : 1);
