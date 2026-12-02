import { join } from "node:path";
import { sha256Hex } from "../core/util";
import { runSandboxed, sandboxArgv, type Limits } from "../worker/sandbox";
import { VENDOR_DIR } from "./sitegen";

/*
 Materialize a site with the vendored webbench (Python) inside the same bwrap sandbox the demo
 worker uses: no network, no environment, read-only /usr and vendor tree, a tmpfs /tmp, NPROC=1.
 Contracts go in on stdin as JSON; the built files come back on stdout as JSON. Nothing the
 merchant typed ever reaches argv, a path outside the tmpfs, or a shell.
*/

const BUILD_LIMITS: Limits = { wall_s: 20, mem_mb: 512, out_bytes: 6 * 1024 * 1024 };
export const MAX_SITE_BYTES = 4 * 1024 * 1024;
const PYTHON = "/usr/bin/python3";

export const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  txt: "text/plain; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
};

export interface BuiltFile {
  path: string;
  mime: string;
  content: Uint8Array;
  sha256: string;
}

export class BuildError extends Error {}

/** When set, builds go to the builder sidecar (builder/isymarket_builder.py) over this Unix socket. */
export function builderSocket(): string | null {
  const s = process.env.ISYMARKET_BUILDER_SOCKET;
  return s && s.startsWith("/") ? s : null;
}

export async function builderHealthy(sock: string): Promise<boolean> {
  try {
    const r = await fetch("http://builder/health", { unix: sock, signal: AbortSignal.timeout(2000) } as RequestInit);
    return r.ok && ((await r.json()) as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
}

/** Raw materializer JSON, either from the local bwrap sandbox or from the builder sidecar. */
async function runMaterializer(input: Uint8Array): Promise<{ raw: Uint8Array; durationMs: number }> {
  const sock = builderSocket();
  if (sock) {
    const t0 = performance.now();
    let r: Response;
    try {
      r = await fetch("http://builder/build", { method: "POST", unix: sock, body: input, headers: { "content-type": "application/json" }, signal: AbortSignal.timeout((BUILD_LIMITS.wall_s + 5) * 1000) } as RequestInit);
    } catch (e) {
      throw new BuildError(`builder unreachable: ${(e as Error).name}`);
    }
    const raw = new Uint8Array(await r.arrayBuffer());
    if (raw.length > BUILD_LIMITS.out_bytes) throw new BuildError("builder output too large");
    if (r.status !== 200) {
      let msg = `builder HTTP ${r.status}`;
      try {
        msg += ": " + String((JSON.parse(new TextDecoder().decode(raw)) as { error?: string }).error ?? "").slice(0, 300);
      } catch {}
      throw new BuildError(msg);
    }
    return { raw, durationMs: Math.round(performance.now() - t0) };
  }
  const argv = sandboxArgv(BUILD_LIMITS, [PYTHON, "-I", "-B", "-S", join(VENDOR_DIR, "isymarket_build.py")], {
    roBinds: [VENDOR_DIR],
    tmpBytes: 16 * 1024 * 1024,
    fileBytes: 4 * 1024 * 1024,
  });
  const r = await runSandboxed(argv, input, BUILD_LIMITS);
  if (r.status !== "SUCCEEDED") throw new BuildError(`materializer ${r.status} (exit ${r.exitCode}): ${r.stderrTail.slice(-300)}`);
  return { raw: r.stdout, durationMs: r.durationMs };
}

export async function materializeSite(appId: string, files: Record<string, string>): Promise<{ files: BuiltFile[]; buildSha256: string; durationMs: number }> {
  const input = new TextEncoder().encode(JSON.stringify({ app_id: appId, files }));
  const r = await runMaterializer(input);
  let out: { ok: boolean; error?: string; files?: Record<string, string> };
  try {
    out = JSON.parse(new TextDecoder().decode(r.raw));
  } catch {
    throw new BuildError("materializer produced no JSON");
  }
  if (!out.ok || !out.files) throw new BuildError(out.error ?? "materializer failed");
  const built: BuiltFile[] = [];
  let total = 0;
  for (const [path, b64] of Object.entries(out.files)) {
    const ext = path.split(".").pop()!.toLowerCase();
    if (!/^[a-zA-Z0-9_/-]+\.[a-z0-9]+$/.test(path) || path.includes("..") || !MIME[ext]) continue;
    const content = new Uint8Array(Buffer.from(b64, "base64"));
    total += content.length;
    if (total > MAX_SITE_BYTES) throw new BuildError("site too large");
    built.push({ path, mime: MIME[ext]!, content, sha256: sha256Hex(content) });
  }
  if (!built.some((f) => f.path === "index.html")) throw new BuildError("materializer produced no index.html");
  built.sort((a, b) => (a.path < b.path ? -1 : 1));
  const buildSha256 = sha256Hex(built.map((f) => `${f.path}\t${f.sha256}`).join("\n"));
  return { files: built, buildSha256, durationMs: r.durationMs };
}
