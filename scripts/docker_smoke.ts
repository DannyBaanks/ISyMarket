// G08: isolated Docker smoke. Throwaway containers bound to 127.0.0.1 on random ports:
//   A (defaults): sign-up must be refused, health/web up, /mcp needs a token, Origin refused.
//   B (ISYMARKET_DEV_SIGNUP=1): sign-up, provider, agent token, MCP initialize + tools/list + a call;
//     default container profile => no bwrap sandbox; publish still works through the in-process document
//     compiler (no merchant code executes), output escaped and served under CSP sandbox.
//   C (builder sidecar, same flags as docker-compose.yml): the builder container runs under Docker's
//     DEFAULT seccomp/AppArmor with --network none, --read-only, cap-drop ALL, pids/memory limits;
//     the API (also default profile) builds through a Unix socket on a shared volume.
//   bun run scripts/docker_smoke.ts [image]
import { $ } from "bun";

const image = process.argv[2] ?? "isymarket:dev";
const results: Record<string, unknown> = { image, image_id: (await $`docker image inspect ${image} --format {{.Id}}`.text()).trim() };
const checks: Array<[string, boolean, unknown?]> = [];
const check = (name: string, ok: boolean, detail?: unknown) => checks.push([name, ok, detail]);

// Concurrent smoke runs must never remove a pre-existing container or volume.
const prefix = "isym-smoke-" + crypto.randomUUID();
const names = { a: prefix + "-a", b: prefix + "-b", c: prefix + "-c", builder: prefix + "-builder" };
const SOCK_VOL = prefix + "-sock";
const SOCK = "/run/isymarket/builder.sock";
async function startBuilder(name: string) {
  await $`docker run -d --rm --name ${name} --network none --read-only --tmpfs /tmp:size=64m,mode=1777 --cap-drop ALL --security-opt no-new-privileges --pids-limit 32 --memory 768m -e ISYMARKET_BUILDER_SOCKET=${SOCK} -v ${SOCK_VOL}:/run/isymarket ${image} python3 -I -B builder/isymarket_builder.py`.quiet();
  for (let i = 0; i < 40; i++) {
    if ((await $`docker exec ${name} test -S ${SOCK}`.quiet().nothrow()).exitCode === 0) return;
    await Bun.sleep(250);
  }
  throw new Error(`${name} did not start: ${await $`docker logs ${name}`.nothrow().text()}`);
}

async function start(name: string, env: string[], extra: string[] = []) {
  const envArgs = env.flatMap((e) => ["-e", e]);
  await $`docker run -d --rm --name ${name} --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges ${extra} -p 127.0.0.1::8787 ${envArgs} ${image}`.quiet();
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
  const a = await start(names.a, []);
  check("A health 200", (await fetch(a + "/v1/health")).status === 200);
  const catalog = await (await fetch(a + "/v1/templates?status=PUBLISHED")).json() as { counts: { published: number } };
  check("A image contains published templates", catalog.counts.published > 0, catalog.counts.published);
  check("A web 200 with CSP", ((r) => r.status === 200 && !!r.headers.get("content-security-policy"))(await fetch(a + "/")));
  const su = await fetch(a + "/v1/users", { method: "POST", body: JSON.stringify({ handle: "intruso" }) });
  check("A sign-up refused by default (F01 fixed)", su.status === 403, su.status);
  check("A /mcp without token 401", (await mcp(a, null, INIT)).status === 401);
  check("A /mcp foreign Origin 403", (await mcp(a, "ism_" + "z".repeat(43), INIT, { origin: "http://evil.example" })).status === 403);
  const logsA = await $`docker logs ${names.a}`.nothrow().text();
  check("A starts with dev_signup=false payments=off", /dev_signup=false payments=off/.test(logsA), logsA.split("\n")[0]);
  check("A default profile reports sandbox=unavailable", /sandbox=unavailable/.test(logsA));
  results.bwrap_in_image = (await $`docker exec ${names.a} sh -c ${"command -v bwrap || echo absent"}`.nothrow().text()).trim();

  // ---- B: demo sign-up enabled
  const b = await start(names.b, ["ISYMARKET_DEV_SIGNUP=1", "PEY_MODE=fixture", "PEY_ACCOUNT_OWNER_HANDLE=msmokeb", "PEY_WEBHOOK_SECRET=", "ISYMARKET_DEMO_STORE_SLUG=smoke-b"]);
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
  // Since 726a480 the default publish path is the in-process document compiler (no merchant code runs, so no
  // sandbox is needed); the bwrap/builder webbench is legacy (builder socket or ISYMARKET_LEGACY_WEBBENCH=1).
  // B therefore proves that compiler path end to end, including escaping, which C (legacy, via socket) cannot.
  check("B default profile: publish 201 via document compiler (no sandbox needed)", pubB.status === 201 && /^[0-9a-f]{64}$/.test(pubBJson.build_sha256 ?? ""), { status: pubB.status, code: pubBJson.error?.code });
  const pageB = await fetch(b + "/s/smoke-b/");
  const htmlB = await pageB.text();
  check("B /s/<slug>/ 200 with CSP sandbox", pageB.status === 200 && (pageB.headers.get("content-security-policy") ?? "").startsWith("sandbox "), pageB.status);
  check("B merchant text escaped by the document compiler", htmlB.includes("Smoke &lt;script&gt;alert(1)&lt;/script&gt;") && !htmlB.includes("alert(1)</script>"));
  check("B unknown site not served", (await fetch(b + "/s/smoke-nadie/")).status === 404);

  const config = await (await fetch(b + "/v1/config")).json() as { demo_store: string; payments_mode: string };
  check("B demo store configured with simulated payments", config.demo_store === "smoke-b" && config.payments_mode === "fixture");
  const pos = await post(`/v1/sites/${siteB.id}/pos-orders`, siteB.token, { amount_cents: 2500, concept: "Smoke" });
  const orderPath = `/v1/orders/${pos.order.id}`;
  await post(orderPath + "/pay", siteB.token, { method: "QR" });
  const paid = await post(`/v1/dev/fixture/orders/${pos.order.id}/pay`, siteB.token, {});
  check("B fixture webhook confirms the amount", paid.order?.status === "PAID" && paid.order?.payment?.settlement?.amount_cents === 2500, paid.order?.status ?? paid.error?.code);

  // ---- C: builder sidecar, nothing unconfined (same flags as docker-compose.yml)
  await startBuilder(names.builder);
  const sec = (await $`docker inspect ${names.builder} --format ${"{{json .HostConfig.SecurityOpt}} {{.HostConfig.NetworkMode}} {{.HostConfig.ReadonlyRootfs}} {{json .HostConfig.CapDrop}} {{.HostConfig.PidsLimit}}"}`.text()).trim();
  check("C builder: default seccomp/apparmor, network none, read-only, cap-drop ALL, pids 32", !/unconfined/.test(sec) && /\bnone\b/.test(sec) && /\btrue\b/.test(sec) && /"ALL"/.test(sec) && /\b32$/.test(sec), sec);
  const egress = await $`docker exec ${names.builder} python3 -I -c ${"import socket;socket.create_connection(('1.1.1.1',53),2)"}`.quiet().nothrow();
  check("C builder has no network (egress fails)", egress.exitCode !== 0);
  const envB = (await $`docker exec ${names.builder} env`.text());
  check("C builder holds no secrets (no PEY_* in env)", !/PEY_/.test(envB));
  const c = await start(names.c, ["ISYMARKET_DEV_SIGNUP=1", `ISYMARKET_BUILDER_SOCKET=${SOCK}`], ["-v", `${SOCK_VOL}:/run/isymarket`]);
  const logsC = await $`docker logs ${names.c}`.nothrow().text();
  check("C API (default profile) reports builder=socket-ok", /builder=socket-ok/.test(logsC), logsC.split("\n")[0]);
  const apiSec = (await $`docker inspect ${names.c} --format ${"{{json .HostConfig.SecurityOpt}}"}`.text()).trim();
  check("C API runs without any unconfined profile", !/unconfined/.test(apiSec), apiSec);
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
  await $`docker stop --time 4 ${Object.values(names)}`.quiet().nothrow();
  await $`docker volume rm ${SOCK_VOL}`.quiet().nothrow();
}
results.checks = checks.map(([name, ok, detail]) => ({ name, ok, ...(detail !== undefined ? { detail } : {}) }));
results.verdict = checks.every((c) => c[1]) ? "PASS" : "FAIL";
console.log(JSON.stringify(results, null, 2));
process.exit(results.verdict === "PASS" ? 0 : 1);
