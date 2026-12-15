import { expect, test } from "bun:test";
import { sessionDone, workbenchFromEnv, type WorkbenchConfig } from "../src/agents/workbench";
import { harness } from "./helpers";

const alpha = "fake-token-only-alpha-test";
const beta = "fake-token-only-beta-test";

function setup() {
  const requests: Array<{ url: string; auth: string; body: string; key: string | null }> = [];
  const workbench: WorkbenchConfig = {
    backends: [], operatorHandles: [], dbPath: ":memory:",
    codia: { id: "agtch_localtest", pollMs: 1, async request(url, init) {
      const headers = new Headers(init.headers);
      const auth = headers.get("Authorization") || "";
      const body = String(init.body || "");
      requests.push({ url, auth, body, key: headers.get("Idempotency-Key") });
      if (auth === "Bearer wrong-token-for-testing") return Response.json({ message: auth }, { status: 401 });
      if (init.method === "POST") {
        expect(headers.get("OpenAI-Beta")).toBe("workspace_agent_runs=v1");
        return Response.json({ agent_trigger_run_id: "apirun_once", conversation_url: "https://chatgpt.com/c/example" }, { status: 202 });
      }
      return Response.json({ id: "apirun_once", api_trigger_id: "agtch_localtest", status: "completed" });
    } },
  };
  const h = harness(undefined, { workbench });
  const connect = (auth: string, token: string, base = "https://local.test") => h.app(new Request(base + "/v1/codia/connect", {
    method: "POST", headers: { authorization: "Bearer " + auth, "content-type": "application/json" }, body: JSON.stringify({ token }),
  }));
  return { h, requests, connect, workbench };
}

test("CoDiA uses an opt-in channel and only saves accepted personal tokens in encrypted form", async () => {
  expect(() => workbenchFromEnv({ ISYMARKET_CODIA_TRIGGER_ID: "https://example.invalid" } as any)).toThrow();
  const { h, connect, requests } = setup();
  const a = await h.user("alfa");
  const b = await h.user("beta");
  expect((await connect(a.token!, alpha, "http://nonlocal.test")).status).toBe(403);
  expect((await connect(a.token!, "")).status).toBe(400);
  expect(requests).toHaveLength(0);
  const accepted = await connect(a.token!, alpha);
  expect(accepted.status).toBe(201);
  expect(await accepted.text()).not.toContain(alpha);
  const rejected = await connect(a.token!, "wrong-token-for-testing");
  expect(rejected.status).toBe(502);
  expect(await rejected.text()).not.toContain("wrong-token-for-testing");
  expect((await b.call("GET", "/v1/agent/backends")).json.backends).toHaveLength(0);
  expect((await a.call("GET", "/v1/agent/backends")).json.backends[0].id).toBe("codia");
  expect((await connect(b.token!, beta)).status).toBe(201);
  for (const secret of [alpha, beta]) expect(Buffer.from(h.db.serialize()).includes(secret)).toBe(false);
  const prov = await a.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Discos" });
  const site = await a.call("POST", "/v1/sites", { provider_id: prov.json.id, name: "Discos", slug: "discos" });
  const route = "/v1/sites/" + site.json.id + "/agent-sessions";
  const task = { backend: "codia", task: "Cambia solo el título" };
  expect((await b.call("POST", route, task)).status).toBe(404);
  const run = await a.call("POST", route, task);
  expect(run.status).toBe(201);
  await sessionDone.get(run.json.id);
  const result = (await a.call("GET", "/v1/agent-sessions/" + run.json.id)).json;
  expect(result.status).toBe("DONE");
  expect(result.result).toContain("No se detectó");
  expect(result.result).toContain("https://chatgpt.com/c/example");
  expect(JSON.stringify(result)).not.toContain(alpha);
  expect(requests[3]!.auth).toBe("Bearer " + alpha);
  expect(requests[3]!.key).toBe(run.json.id);
  expect(requests[3]!.body).toContain(site.json.id);
  expect(requests[3]!.body).not.toContain(a.token!);
  expect(requests[4]!.url).toBe("https://api.chatgpt.com/v1/workspace_agents/agtch_localtest/runs/apirun_once");
  // A first real document edit takes a migrated store from revision zero to one.
  const second = await a.call("POST", route, task);
  const change = await a.call("POST", "/v1/sites/" + site.json.id + "/document/patch", {
    expected_revision: 0, ops: [{ op: "node.set_text", node_id: "hero_main", field: "title", value: "Discos locales" }],
  });
  expect(change.json.revision).toBe(1);
  await sessionDone.get(second.json.id);
  const edited = await a.call("GET", "/v1/agent-sessions/" + second.json.id);
  expect(edited.json.result).toContain("nueva revisión");
  expect((await a.call("POST", "/v1/codia/disconnect", {})).status).toBe(201);
  expect((await a.call("POST", route, task)).status).toBe(503);
  expect((await b.call("GET", "/v1/agent/backends")).json.backends).toHaveLength(1);
});

test("CoDiA does not treat an untracked trigger as a completed edit or trust external URLs", async () => {
  const { h, connect, workbench } = setup();
  workbench.codia!.request = async () => Response.json({ conversation_url: "https://example.org/c/test" }, { status: 202 });
  const a = await h.user("alfa");
  expect((await connect(a.token!, alpha)).status).toBe(201);
  const prov = await a.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Discos" });
  const site = await a.call("POST", "/v1/sites", { provider_id: prov.json.id, name: "Discos", slug: "discos" });
  const s = await a.call("POST", "/v1/sites/" + site.json.id + "/agent-sessions", { backend: "codia", task: "Cambia la portada" });
  await sessionDone.get(s.json.id);
  const done = (await a.call("GET", "/v1/agent-sessions/" + s.json.id)).json;
  expect(done.result).toContain("sin seguimiento");
  expect(done.result).not.toContain("example.org");
});
