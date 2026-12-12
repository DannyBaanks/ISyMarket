import { expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { clientEnv, confirmLocal, profilePath, pendingProfile } from "../src/agents/local_accounts";
import { codexImageBytes } from "../src/agents/codex_image";
import { designerMemory } from "../src/agents/designer_memory";
import { sessionDone, workbenchFromEnv } from "../src/agents/workbench";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "studio-profile-"));
  const dbPath = join(root, "test.sqlite");
  const db = openDb(dbPath);
  const fixture = join(root, "test-cli");
  const dump = join(root, "last-cli.json");
  writeFileSync(fixture, `#!/bin/sh
if test "$1" = app-server; then exec "${process.execPath}" --no-env-file run "${join(import.meta.dir, "fixtures/fake_codex_models.ts")}"; fi
export FAKE_CLI_DUMP="${dump}"
exec "${process.execPath}" --no-env-file run "${join(import.meta.dir, "fixtures/fake_agent_cli.ts")}" "$@"
`, { mode: 0o700 });
  const grok = join(root, "test-grok");
  writeFileSync(grok, `#!${process.execPath}
const input = await Bun.file(process.argv[process.argv.indexOf("--prompt-file")+1]).json();
const msg = input.messages[1].content;
if (process.env.XAI_API_KEY || !process.env.GROK_HOME?.startsWith(process.env.HOME+"/")) process.exit(2);
if (input.tools.some(t => t.name === "site_publish" || t.name.startsWith("accounting"))) process.exit(3);
if (msg.includes("denegar")) console.log(JSON.stringify({tool:"site_publish",arguments:{}}));
else if (msg.includes("inválida")) console.log("esto no es json");
else if (input.messages.length===2) console.log(JSON.stringify({tool:"site_get",arguments:{}}));
else console.log(JSON.stringify({text:msg.includes("historial_solo_datos") && msg.includes("site_update_spec") && msg.includes("mantén la tipografía") ? "recuerdo" : "sin historial"}));
`, { mode: 0o700 });
  const cfg = workbenchFromEnv({ ISYMARKET_CODIA_LOCAL: "1" } as any, dbPath);
  cfg.local!.binaries = { codex: fixture, claude: fixture, grok };
  const app = createApp(db, { devSignup: true, workbench: cfg });
  const call = async (path: string, token = "", data?: object, origin = "http://127.0.0.1:18837") => {
    const res = await app(new Request("http://127.0.0.1:18837/v1/" + path, {
      method: data ? "POST" : "GET", body: data && JSON.stringify(data),
      headers: { origin, authorization: "Bearer " + token, "content-type": "application/json" },
    }));
    return { status: res.status, data: await res.json() as any };
  };
  const user = async (handle: string) => {
    const { data: { token, user } } = await call("users", "", { handle });
    const { data: provider } = await call("providers", token, { kind: "HUMAN", display_name: "Tienda" });
    const { data: site } = await call("sites", token, { provider_id: provider.id, name: "Discos", slug: handle });
    return { token, id: user.id, site: site.id };
  };
  const connect = async (token: string, provider: "codex" | "grok" | "claude") => {
    const res = await call("codia/local/pair", token, { provider });
    expect(res.status).toBe(201);
    const id = res.data.profile;
    expect(pendingProfile(db, id).provider).toBe(provider);
    mkdirSync(profilePath(dbPath, id), { recursive: true });
    confirmLocal(db, id);
    expect(() => confirmLocal(db, id)).toThrow();
    return id;
  };
  return { db, call, user, connect, dump };
}

test("Local accounts are opt-in, never inherit provider credentials or accept remote clients", async () => {
  expect(workbenchFromEnv({} as any).local).toBeUndefined();
  for (const cfg of [{ HOST: "0.0.0.0" }, { ISYMARKET_TRUST_PROXY: "1" }])
    expect(() => workbenchFromEnv({ ...cfg, ISYMARKET_CODIA_LOCAL: "1" } as any)).toThrow();
  expect(Object.keys(clientEnv("/example")).join(",")).not.toMatch(/KEY|TOKEN|ISYMARKET|PEY/);
  expect(() => profilePath("/test/db", "../other")).toThrow();
  const { user, call, db } = setup();
  const a = await user("vinilo");
  const pair = "codia/local/pair";
  expect((await call(pair, a.token, { provider: "codex" }, "https://remote.example")).status).toBe(403);
  expect((await call(pair, a.token, { provider: "constructor" })).status).toBe(400);
  const res = await call(pair, a.token, { provider: "grok" });
  expect(res.status).toBe(201);
  expect((await call("agent/backends", a.token)).data.backends).toEqual([]);
  db.query("UPDATE codia_profiles SET expires=0").run();
  expect(() => confirmLocal(db, res.data.profile)).toThrow();
  const next = await call(pair, a.token, { provider: "grok" });
  expect(next.data.profile).not.toBe(res.data.profile);
  await call("codia/local/unlink", a.token, { provider: "grok" });
  expect(() => confirmLocal(db, next.data.profile)).toThrow();
});

test("Official-client adapters use the real draft tools, scoped history and revocable accounts", async () => {
  const { user, call, db, connect } = setup();
  const a = await user("discos");
  const b = await user("vecino");
  const id = await connect(a.token, "codex");
  await connect(a.token, "claude");
  await connect(a.token, "grok");
  const own = (await call("agent/backends", a.token)).data.backends;
  expect(own.map((x: any) => x.id)).toEqual(["personal-codex", "personal-claude", "personal-grok"]);
  expect(JSON.stringify(own)).not.toContain(id);
  expect((await call("agent/backends", b.token)).data.backends).toEqual([]);
  const path = "sites/" + a.site + "/agent-sessions";
  const task = "mantén la tipografía, contacto ejemplo@example.org y https://privado.example/test";
  expect((await call(path, b.token, { backend: "personal-grok", task })).status).toBe(404);
  expect((await call(path, a.token, { backend: "personal-claude", task, model: "--bad" })).status).toBe(400);
  async function run(provider: string, task: string, use_memory = false) {
    const res = await call(path, a.token, { backend: "personal-" + provider, task, use_memory,
      ...(provider === "claude" ? { model: "sonnet" } : {}) });
    expect(res.status).toBe(201);
    await sessionDone.get(res.data.id);
    return (await call("agent-sessions/" + res.data.id, a.token)).data;
  }
  for (const provider of ["codex", "claude"]) {
    const result = await run(provider, task);
    expect(result.status).toBe("DONE");
    expect(result.result).toContain("document_patch");
    expect(result.result).not.toMatch(/site_publish|accounting|generate_image/);
    expect((await call("sites/" + a.site, a.token)).data.spec.tagline).toBe("Hecho por el CLI");
    if (provider === "claude") expect(result.model).toBe("sonnet");
  }
  const history = designerMemory(db, a.id, a.site);
  expect(history).toContain("tagline");
  expect(history).toContain('"name":"site_publish","outcome":"error"');
  expect(history).not.toMatch(/example|https:|ism_/);
  expect(designerMemory(db, b.id, a.site)).toBe("");
  expect(designerMemory(db, a.id, b.site)).toBe("");
  expect((await run("grok", "lee la tienda")).result).toBe("sin historial");
  expect((await run("grok", "recuerda el estilo", true)).result).toBe("recuerdo");
  expect((await run("grok", "denegar", true)).status).toBe("FAILED");
  expect((await run("grok", "inválida")).status).toBe("FAILED");
  expect((await call("sites/" + a.site, a.token)).data.status).toBe("DRAFT");
  expect((await call("codia/local/unlink", a.token, { provider: "grok" })).status).toBe(201);
  expect((await call(path, a.token, { backend: "personal-grok", task })).status).toBe(400);
  expect((await call("agent/backends", a.token)).data.backends).toHaveLength(2);
});

test("Codex lists visible models and enforces model and reasoning choices on the CLI", async () => {
  const { call, user, connect, dump } = setup();
  const a = await user("agujas");
  await connect(a.token, "codex");
  const codex = (await call("agent/backends", a.token)).data.backends[0];
  expect(codex.models).toContain("gpt-6-luna");
  expect(codex.models).not.toContain("internal");
  expect(codex.models).not.toContain("--invalid");
  expect(codex.catalog.find((m: any) => m.isDefault).id).toBe("gpt-6.2-sol");
  const run = (model: string, reasoning_effort: string) => call("sites/" + a.site + "/agent-sessions", a.token,
    { backend: "personal-codex", task: "renueva el diseño", model, reasoning_effort });
  expect((await run("internal", "low")).status).toBe(400);
  expect((await run("gpt-6-luna", "persistent")).status).toBe(400);
  expect((await run("gpt-6-luna", "medium --unsafe")).status).toBe(400);
  const res = await run("gpt-6-luna", "medium");
  expect(res.status).toBe(201);
  await sessionDone.get(res.data.id);
  const info = await call("agent-sessions/" + res.data.id, a.token);
  expect(info.data.status).toBe("DONE");
  expect(info.data.model).toBe("gpt-6-luna");
  const { argv } = JSON.parse(readFileSync(dump, "utf8"));
  expect(argv[argv.indexOf("-m") + 1]).toBe("gpt-6-luna");
  expect(argv).toContain('model_reasoning_effort="medium"');
});

test("Image generation mode is restricted to personal-codex and codexImageBytes enforces path safety", async () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const decoded = codexImageBytes({ type: "imageGeneration", status: "completed", result: png }, "/tmp/codex", "thread-12345678");
  expect(decoded.length).toBeGreaterThan(10);
  expect(() => codexImageBytes({ type: "imageGeneration", status: "completed", savedPath: "/etc/passwd" }, "/tmp/codex", "thread-12345678")).toThrow();
  expect(() => codexImageBytes({ type: "imageGeneration", status: "completed", savedPath: "/tmp/codex/generated_images/other-thread/a.png" }, "/tmp/codex", "thread-12345678")).toThrow();
  expect(() => codexImageBytes({ type: "imageGeneration", status: "failed", failure: "quota" }, "/tmp/codex", "thread-12345678")).toThrow();

  const { call, user, connect } = setup();
  const a = await user("panaderia");
  await connect(a.token, "codex");
  await connect(a.token, "claude");
  const path = "sites/" + a.site + "/agent-sessions";
  const denied = await call(path, a.token, { backend: "personal-claude", mode: "image", task: "bigote de pan dulce" });
  expect(denied.status).toBe(400);
  const ok = await call(path, a.token, { backend: "personal-codex", mode: "image", task: "ilustración de bigote de pan dulce" });
  expect(ok.status).toBe(201);
  await sessionDone.get(ok.data.id);
  const info = await call("agent-sessions/" + ok.data.id, a.token);
  expect(info.data.status).toBe("DONE");
  const toolRes = info.data.events.find((e: any) => e.kind === "tool_result" && e.data?.name === "codex_image");
  expect(toolRes?.data?.ok).toBe(true);
  expect(toolRes?.data?.result?.candidates?.[0]?.local_media).toBe(true);
  expect(toolRes?.data?.result?.candidates?.[0]?.source_url).toMatch(/^\/media\//);
});
