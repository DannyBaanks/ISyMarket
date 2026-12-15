// Builder sidecar (builder/isymarket_builder.py) driven over its Unix socket, without Docker:
// the same materializeSite() the API uses must give the same build through the socket as through
// local bwrap, and the server must refuse oversized bodies and survive a crashing job.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { materializeSite } from "../src/commerce/build";
import { buildAppFiles, validateSpec } from "../src/commerce/sitegen";
import { sandboxAvailable } from "../src/worker/sandbox";

const ROOT = join(import.meta.dir, "..");
const dir = mkdtempSync(join(tmpdir(), "isym-builder-"));
const sock = join(dir, "builder.sock");
let proc: ReturnType<typeof Bun.spawn>;

beforeAll(async () => {
  proc = Bun.spawn(["/usr/bin/python3", "-I", "-B", join(ROOT, "builder/isymarket_builder.py")], {
    env: { PATH: "/usr/bin", ISYMARKET_BUILDER_SOCKET: sock },
    stdout: "ignore",
    stderr: "pipe",
  });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch("http://b/health", { unix: sock } as RequestInit)).ok) return;
    } catch {}
    await Bun.sleep(100);
  }
  throw new Error("builder did not start");
});
afterAll(async () => {
  // if beforeAll failed to spawn the sidecar (e.g. no /usr/bin/python3 on this platform),
  // proc is undefined: report only the real failure, not a TypeError from cleanup.
  if (proc) {
    proc.kill();
    await proc.exited; // release the socket/dir before the rmSync below (EBUSY on Windows otherwise)
  }
  delete process.env.ISYMARKET_BUILDER_SOCKET;
  rmSync(dir, { recursive: true, force: true });
});

const spec = validateSpec({ name: "Tacos <script>x</script>", tagline: "t", about: "a", theme: "clean-commerce", accent: "#e85d04", contact: {}, faq: [] });
const app = buildAppFiles("tacos-b", spec, [{ sku: "A", name: "Taco", description: "", category: "Tacos", price_cents: 2500, image_url: "" }], "/tienda/tacos-b");

test("socket build == local bwrap build (same sha256)", async () => {
  process.env.ISYMARKET_BUILDER_SOCKET = sock;
  const viaSocket = await materializeSite(app.appId, app.files);
  expect(viaSocket.files.some((f) => f.path === "index.html")).toBe(true);
  const html = new TextDecoder().decode(viaSocket.files.find((f) => f.path === "index.html")!.content);
  expect(html).toContain("Tacos &lt;script&gt;");
  delete process.env.ISYMARKET_BUILDER_SOCKET;
  if (await sandboxAvailable()) {
    const local = await materializeSite(app.appId, app.files);
    expect(local.buildSha256).toBe(viaSocket.buildSha256);
  }
});

test("concurrent socket builds do not collide (per-job work dir)", async () => {
  process.env.ISYMARKET_BUILDER_SOCKET = sock;
  const other = buildAppFiles("pan-b", { ...spec, name: "Panadería" }, [], "/tienda/pan-b");
  const [a, b] = await Promise.all([materializeSite(app.appId, app.files), materializeSite(other.appId, other.files)]);
  expect(a.buildSha256).not.toBe(b.buildSha256);
  expect(new TextDecoder().decode(b.files.find((f) => f.path === "index.html")!.content)).toContain("Panadería");
  delete process.env.ISYMARKET_BUILDER_SOCKET;
});

test("oversized body 413, garbage input is a failed build not a crash, server stays up", async () => {
  const big = await fetch("http://b/build", { method: "POST", unix: sock, body: new Uint8Array(5 * 1024 * 1024) } as RequestInit);
  expect(big.status).toBe(413);
  const bad = await fetch("http://b/build", { method: "POST", unix: sock, body: "{not json" } as RequestInit);
  expect([200, 500]).toContain(bad.status);
  const badJson = (await bad.json()) as { ok: boolean };
  expect(badJson.ok).toBe(false);
  const evil = await fetch("http://b/build", { method: "POST", unix: sock, body: JSON.stringify({ app_id: "x", files: { "../../etc/x": "y" } }) } as RequestInit);
  expect(((await evil.json()) as { ok: boolean }).ok).toBe(false);
  expect((await fetch("http://b/health", { unix: sock } as RequestInit)).status).toBe(200);
});

test("builder down => BuildError (fails closed), not a hang", async () => {
  process.env.ISYMARKET_BUILDER_SOCKET = join(dir, "nope.sock");
  await expect(materializeSite(app.appId, app.files)).rejects.toThrow(/builder unreachable/);
  delete process.env.ISYMARKET_BUILDER_SOCKET;
});
