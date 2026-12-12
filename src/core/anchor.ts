// F07: external anchors for the audit chain head.
//
// The hash chain (audit.ts) detects edits in the middle, but someone who can write the database can delete the newest
// events (and drop the no-delete trigger) and the shorter chain still verifies. Only a head (seq + hash) kept OUTSIDE
// the database reveals that. Two anchors:
//   1. Signed head receipts. GET /v1/audit/verify hands out an Ed25519-signed {seq, head, at}. Whoever keeps one (a
//      merchant, a buyer, an auditor) can later show that the event it names is gone or different: truncation and
//      rewrites below any receipt someone holds are provable. The private key lives in a file, never in the database.
//   2. An append-only anchor log (one signed receipt per line) in a file outside the database, written periodically
//      by every server process and checked by /v1/audit/verify and scripts/audit_anchor_check.ts.
// Limits: a holder of BOTH the database and the signing key can forge new receipts going forward, but cannot make the
// chain match receipts already held by third parties. Events after the newest anchor/receipt are not covered.
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, writeSync, mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";
import type { DB } from "./db";
import { canonical, nowIso, sha256Hex } from "./util";

export const RECEIPT_SCHEMA = "isymarket.audit-head/v1";
const DOMAIN = RECEIPT_SCHEMA + "\n";

export interface HeadReceipt {
  schema: typeof RECEIPT_SCHEMA;
  seq: number;
  head: string;
  at: string;
  key_id: string;
  sig: string;
}

export type AnchorStatus = "OK" | "TRUNCATED" | "REWRITTEN" | "BAD_SIGNATURE" | "UNKNOWN_KEY" | "MALFORMED";

export class AuditSigner {
  readonly keyId: string;
  readonly publicKeyPem: string;
  private constructor(private priv: KeyObject, private pub: KeyObject) {
    this.publicKeyPem = pub.export({ type: "spki", format: "pem" }).toString();
    this.keyId = sha256Hex(pub.export({ type: "spki", format: "der" })).slice(0, 16);
  }

  /** Ephemeral key: tests and in-memory databases. Receipts die with the process. */
  static ephemeral() {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    return new AuditSigner(privateKey, publicKey);
  }

  /** Load the PKCS#8 PEM key at `path`, creating it (mode 0600) when absent. */
  static fromFile(path: string) {
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true });
      const { privateKey } = generateKeyPairSync("ed25519");
      let fd: number | null = null;
      try {
        fd = openSync(path, "wx", 0o600); // wx: never overwrite a key another process just created
      } catch (e) {
        if ((e as { code?: string }).code !== "EEXIST") throw e; // a sibling won the race: use its key below
      }
      if (fd !== null) {
        try {
          writeSync(fd, privateKey.export({ type: "pkcs8", format: "pem" }).toString());
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
      }
    }
    chmodSync(path, 0o600);
    let priv: KeyObject | null = null;
    for (let i = 0; !priv; i++) {
      try {
        priv = createPrivateKey(readFileSync(path));
      } catch (e) {
        if (i >= 50) throw e; // the sibling that created it may still be writing: retry up to ~1 s
        Bun.sleepSync(20);
      }
    }
    if (priv.asymmetricKeyType !== "ed25519") throw new Error(`audit key ${path} is not Ed25519`);
    return new AuditSigner(priv, createPublicKey(priv));
  }

  /** Sign the current head of the chain. */
  receipt(db: DB): HeadReceipt {
    const last = db.query("SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1").get() as { seq: number; hash: string } | null;
    const body = { schema: RECEIPT_SCHEMA, seq: last?.seq ?? 0, head: last?.hash ?? "0".repeat(64), at: nowIso(), key_id: this.keyId } as const;
    return { ...body, sig: sign(null, Buffer.from(DOMAIN + canonical(body)), this.priv).toString("base64") };
  }

  publicKeys(): Map<string, KeyObject> {
    return new Map([[this.keyId, this.pub]]);
  }
}

/** Public keys by key_id, e.g. from GET /v1/audit/key or a PEM file kept by an auditor. */
export function keysFromPem(...pems: string[]): Map<string, KeyObject> {
  const m = new Map<string, KeyObject>();
  for (const pem of pems) {
    const k = createPublicKey(pem);
    m.set(sha256Hex(k.export({ type: "spki", format: "der" })).slice(0, 16), k);
  }
  return m;
}

function isReceipt(x: unknown): x is HeadReceipt {
  const r = x as Record<string, unknown> | null;
  return (
    !!r &&
    typeof r === "object" &&
    r.schema === RECEIPT_SCHEMA &&
    Number.isSafeInteger(r.seq) &&
    (r.seq as number) >= 0 &&
    typeof r.head === "string" &&
    /^[0-9a-f]{64}$/.test(r.head) &&
    typeof r.at === "string" &&
    r.at.length <= 40 &&
    typeof r.key_id === "string" &&
    /^[0-9a-f]{16}$/.test(r.key_id) &&
    typeof r.sig === "string" &&
    r.sig.length <= 200
  );
}

/** Check one receipt against the database: signature first, then that the event it names is still there, unchanged. */
export function checkReceipt(db: DB, keys: Map<string, KeyObject>, x: unknown): { status: AnchorStatus; seq?: number } {
  if (!isReceipt(x)) return { status: "MALFORMED" };
  const key = keys.get(x.key_id);
  if (!key) return { status: "UNKNOWN_KEY", seq: x.seq };
  const { sig, ...body } = x;
  let good = false;
  try {
    good = verify(null, Buffer.from(DOMAIN + canonical({ schema: body.schema, seq: body.seq, head: body.head, at: body.at, key_id: body.key_id })), key, Buffer.from(sig, "base64"));
  } catch {
    good = false;
  }
  if (!good) return { status: "BAD_SIGNATURE", seq: x.seq };
  if (x.seq === 0) return { status: "OK", seq: 0 }; // empty chain: nothing to lose
  const row = db.query("SELECT hash FROM events WHERE seq = ?").get(x.seq) as { hash: string } | null;
  if (!row) {
    const max = (db.query("SELECT MAX(seq) AS m FROM events").get() as { m: number | null }).m ?? 0;
    return { status: max < x.seq ? "TRUNCATED" : "REWRITTEN", seq: x.seq };
  }
  return { status: row.hash === x.head ? "OK" : "REWRITTEN", seq: x.seq };
}

/** Append-only file of signed receipts, one JSON line each. Lives outside the database (ideally on other storage). */
export class AnchorLog {
  private lastSeq = -1;
  constructor(readonly path: string) {}

  /** Append the current head when it moved since this process last anchored it. Returns the receipt written, if any. */
  anchor(db: DB, signer: AuditSigner): HeadReceipt | null {
    const r = signer.receipt(db);
    if (r.seq === this.lastSeq) return null;
    mkdirSync(dirname(this.path), { recursive: true });
    const fd = openSync(this.path, "a", 0o600); // O_APPEND: lines from sibling processes do not overwrite each other
    try {
      writeSync(fd, JSON.stringify(r) + "\n");
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    this.lastSeq = r.seq;
    return r;
  }

  /** Every anchor in the file against the database. `ok` only when all of them still hold. */
  check(db: DB, keys: Map<string, KeyObject>) {
    if (!existsSync(this.path)) return { ok: true, anchors: 0, newest_seq: null as number | null, failures: [] as Array<{ line: number; status: AnchorStatus; seq?: number }> };
    const lines = readFileSync(this.path, "utf8").split("\n");
    const failures: Array<{ line: number; status: AnchorStatus; seq?: number }> = [];
    let anchors = 0;
    let newest: number | null = null;
    lines.forEach((l, i) => {
      if (!l.trim()) return;
      anchors++;
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(l);
      } catch {
        parsed = null;
      }
      const c = checkReceipt(db, keys, parsed);
      if (c.status !== "OK") failures.push({ line: i + 1, ...c });
      else if (c.seq != null && (newest == null || c.seq > newest)) newest = c.seq;
    });
    return { ok: failures.length === 0, anchors, newest_seq: newest, failures: failures.slice(0, 20) };
  }
}
