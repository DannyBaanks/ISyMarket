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
 atomicity). A real Netlify adapter is NOT implemented.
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

export function hostingFromEnv(v = process.env.ISYMARKET_HOSTING ?? "local"): HostingProvider {
  if (v === "local") return new LocalHosting();
  if (v === "netlify-mock") return new NetlifyMockHosting();
  throw new Error("ISYMARKET_HOSTING must be local or netlify-mock");
}
