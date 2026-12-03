import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { invalid } from "../core/util";

/*
 Content-addressed BlobStore abstraction (`isymarket.blob-store/v1`).

 Prevents SQLite database bloat by decoupling binary media/bundle storage from relational metadata.
 Ready to swap `LocalFsBlobStore` for S3/R2/GCS without changing commerce or sites code.
*/

const SHA256_RE = /^[0-9a-f]{64}$/;

export interface BlobRecord {
  sha256: string;
  bytes: Uint8Array;
  mime: string;
  size: number;
}

export interface BlobMeta {
  sha256: string;
  mime: string;
  size: number;
  deduplicated: boolean;
}

export interface BlobStore {
  readonly driver: string;
  put(bytes: Uint8Array, mime: string): Promise<BlobMeta>;
  get(sha256: string): Promise<BlobRecord | null>;
  exists(sha256: string): Promise<boolean>;
  delete(sha256: string): Promise<boolean>;
}

function sha256Bytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function assertSha256(hash: string): string {
  if (!SHA256_RE.test(hash)) throw invalid("invalid blob sha256");
  return hash;
}

export class MemoryBlobStore implements BlobStore {
  readonly driver = "memory";
  private readonly store = new Map<string, BlobRecord>();

  async put(bytes: Uint8Array, mime: string): Promise<BlobMeta> {
    const sha256 = sha256Bytes(bytes);
    const existed = this.store.has(sha256);
    if (!existed) {
      this.store.set(sha256, { sha256, bytes: new Uint8Array(bytes), mime, size: bytes.byteLength });
    }
    return { sha256, mime, size: bytes.byteLength, deduplicated: existed };
  }

  async get(sha256: string): Promise<BlobRecord | null> {
    const h = assertSha256(sha256);
    const rec = this.store.get(h);
    return rec ? { ...rec, bytes: new Uint8Array(rec.bytes) } : null;
  }

  async exists(sha256: string): Promise<boolean> {
    return this.store.has(assertSha256(sha256));
  }

  async delete(sha256: string): Promise<boolean> {
    return this.store.delete(assertSha256(sha256));
  }
}

export class LocalFsBlobStore implements BlobStore {
  readonly driver = "local-fs";
  private readonly root: string;

  constructor(rootDir: string) {
    this.root = resolve(rootDir);
    mkdirSync(this.root, { recursive: true });
  }

  private paths(sha256: string) {
    const h = assertSha256(sha256);
    const shard = join(this.root, h.slice(0, 2));
    return { shard, data: join(shard, `${h}.bin`), meta: join(shard, `${h}.json`) };
  }

  async put(bytes: Uint8Array, mime: string): Promise<BlobMeta> {
    const sha256 = sha256Bytes(bytes);
    const p = this.paths(sha256);
    if (existsSync(p.data) && existsSync(p.meta)) {
      const m = JSON.parse(readFileSync(p.meta, "utf8")) as { mime: string; size: number };
      return { sha256, mime: m.mime || mime, size: m.size ?? bytes.byteLength, deduplicated: true };
    }
    mkdirSync(p.shard, { recursive: true });
    const tmp = `${p.data}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, bytes);
    renameSync(tmp, p.data);
    writeFileSync(p.meta, JSON.stringify({ sha256, mime, size: bytes.byteLength }), "utf8");
    return { sha256, mime, size: bytes.byteLength, deduplicated: false };
  }

  async get(sha256: string): Promise<BlobRecord | null> {
    const p = this.paths(sha256);
    if (!existsSync(p.data)) return null;
    const bytes = new Uint8Array(readFileSync(p.data));
    const meta = existsSync(p.meta)
      ? (JSON.parse(readFileSync(p.meta, "utf8")) as { mime?: string })
      : { mime: "application/octet-stream" };
    return { sha256, bytes, mime: meta.mime || "application/octet-stream", size: bytes.byteLength };
  }

  async exists(sha256: string): Promise<boolean> {
    return existsSync(this.paths(sha256).data);
  }

  async delete(sha256: string): Promise<boolean> {
    const p = this.paths(sha256);
    let removed = false;
    if (existsSync(p.data)) {
      unlinkSync(p.data);
      removed = true;
    }
    if (existsSync(p.meta)) unlinkSync(p.meta);
    return removed;
  }
}
