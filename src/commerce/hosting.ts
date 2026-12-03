import { createHash } from "node:crypto";

/*
 Hosting contract. A published site is an immutable version (site_versions + files). Publishing is
 two steps: (1) hosting.deploy(version) — may fail, and then NOTHING changes; (2) one SQLite
 transaction swaps sites.published_version_id. Rollback is the same two steps with an older
 version. The provider never sees merchant credentials or payment data, only built files.

 LocalHosting: ISyMarket itself serves /s/<slug>/ from the database; deploy has nothing to upload.
 NetlifyMockHosting: an in-memory MOCK of Netlify's file-digest deploy protocol (a map of
 "/path" -> sha1, upload only the files Netlify does not already have). It makes NO network call
 and holds no token; it exists to pin the contract an adapter must satisfy (and to test failure
 atomicity).
 NetlifyHosting: real Netlify file-digest deploy adapter (POST /sites/{id}/deploys + PUT
 /deploys/{id}/files/{path}) using NETLIFY_AUTH_TOKEN + NETLIFY_SITE_ID. Never logs tokens.
*/

export interface DeployFile {
  path: string;
  sha256: string;
  content: Uint8Array;
}

export interface DeployInput {
  siteId: string;
  slug: string;
  versionId: string;
  files: DeployFile[];
}

export interface DeployResult {
  /** The provider's id for this deploy (local: the version id). */
  externalId: string;
  /** Where the provider serves it. */
  url: string;
}

export interface HostingProvider {
  readonly name: string;
  /** true for providers that only simulate (never claimed as a real deploy). */
  readonly mock: boolean;
  deploy(input: DeployInput): Promise<DeployResult>;
}

export class HostingError extends Error {}

export class LocalHosting implements HostingProvider {
  readonly name = "local";
  readonly mock = false;
  async deploy(input: DeployInput): Promise<DeployResult> {
    return { externalId: input.versionId, url: `/s/${input.slug}/` };
  }
}

interface MockDeploy {
  id: string;
  siteId: string;
  digests: Record<string, string>;
  required: string[];
}

export class NetlifyMockHosting implements HostingProvider {
  readonly name = "netlify-mock";
  readonly mock = true;
  /** blobs the "remote" already has, by sha1 (shared across sites like Netlify's dedupe). */
  private readonly blobs = new Set<string>();
  readonly deploys: MockDeploy[] = [];
  /** Test hook: the next deploy fails after the digest step (simulates a provider outage mid-deploy). */
  failNext = false;
  private seq = 0;

  async deploy(input: DeployInput): Promise<DeployResult> {
    const digests: Record<string, string> = {};
    for (const f of input.files) digests["/" + f.path] = createHash("sha1").update(f.content).digest("hex");
    const required = [...new Set(Object.values(digests))].filter((h) => !this.blobs.has(h));
    if (this.failNext) {
      this.failNext = false;
      throw new HostingError("netlify-mock: deploy failed (simulated outage)");
    }
    for (const h of required) this.blobs.add(h);
    const id = `mockdeploy_${++this.seq}`;
    this.deploys.push({ id, siteId: input.siteId, digests, required });
    return { externalId: id, url: `https://${input.slug}.netlify.mock/` };
  }
}

export interface NetlifyHostingOptions {
  token: string;
  siteId: string;
  apiBase?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Real Netlify file-digest deploy adapter (atomic: any HTTP/network error throws HostingError). */
export class NetlifyHosting implements HostingProvider {
  readonly name = "netlify";
  readonly mock = false;
  private readonly token: string;
  private readonly siteId: string;
  private readonly apiBase: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: NetlifyHostingOptions) {
    if (!opts.token) throw new Error("NETLIFY_AUTH_TOKEN missing");
    if (!opts.siteId) throw new Error("NETLIFY_SITE_ID missing");
    this.token = opts.token;
    this.siteId = opts.siteId;
    this.apiBase = (opts.apiBase ?? "https://api.netlify.com/api/v1").replace(/\/$/, "");
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async deploy(input: DeployInput): Promise<DeployResult> {
    const digests: Record<string, string> = {};
    const shaByPath = new Map<string, string>();
    for (const f of input.files) {
      const sha1 = createHash("sha1").update(f.content).digest("hex");
      digests["/" + f.path] = sha1;
      shaByPath.set(f.path, sha1);
    }

    let createRes: Response;
    try {
      createRes = await this.fetchImpl(`${this.apiBase}/sites/${encodeURIComponent(this.siteId)}/deploys`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.token}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ files: digests, title: `ISyMarket ${input.slug} ${input.versionId}` }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      throw new HostingError(`netlify: deploy create failed (${(e as Error).name})`);
    }
    if (!createRes.ok) {
      const detail = (await createRes.text().catch(() => "")).slice(0, 200);
      throw new HostingError(`netlify: deploy create HTTP ${createRes.status}${detail ? `: ${detail}` : ""}`);
    }
    const created = (await createRes.json().catch(() => null)) as { id?: string; required?: string[]; ssl_url?: string; url?: string } | null;
    if (!created?.id) throw new HostingError("netlify: deploy create returned no deploy id");

    const required = new Set(Array.isArray(created.required) ? created.required : []);
    for (const f of input.files) {
      const sha1 = shaByPath.get(f.path)!;
      if (!required.has(sha1)) continue;
      const encodedPath = f.path.split("/").map((seg) => encodeURIComponent(seg)).join("/");
      let upRes: Response;
      try {
        upRes = await this.fetchImpl(`${this.apiBase}/deploys/${encodeURIComponent(created.id)}/files/${encodedPath}`, {
          method: "PUT",
          headers: {
            authorization: `Bearer ${this.token}`,
            "content-type": "application/octet-stream",
          },
          body: Buffer.from(f.content),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (e) {
        throw new HostingError(`netlify: upload ${f.path} failed (${(e as Error).name})`);
      }
      if (!upRes.ok) {
        const detail = (await upRes.text().catch(() => "")).slice(0, 200);
        throw new HostingError(`netlify: upload ${f.path} HTTP ${upRes.status}${detail ? `: ${detail}` : ""}`);
      }
    }

    const url = created.ssl_url || created.url || `https://${this.siteId}.netlify.app/`;
    return { externalId: String(created.id), url: String(url) };
  }
}

export function hostingFromEnv(v = process.env.ISYMARKET_HOSTING ?? "local", env: NodeJS.ProcessEnv = process.env): HostingProvider {
  if (v === "local") return new LocalHosting();
  if (v === "netlify-mock") return new NetlifyMockHosting();
  if (v === "netlify") {
    return new NetlifyHosting({
      token: env.NETLIFY_AUTH_TOKEN ?? "",
      siteId: env.NETLIFY_SITE_ID ?? "",
      apiBase: env.NETLIFY_API_BASE || undefined,
    });
  }
  throw new Error("ISYMARKET_HOSTING must be local, netlify-mock or netlify");
}
