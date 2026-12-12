// F07: the audit chain head is anchored outside the database. Before, deleting the newest events (after dropping the
// no-delete trigger) left a shorter chain that still verified (security_lab "tail truncation is NOT detectable").
// Now a signed head receipt held by anyone, or the anchor file, exposes truncation and rewrites below it.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AnchorLog, AuditSigner, checkReceipt, keysFromPem } from "../src/core/anchor";
import { appendEvent } from "../src/core/audit";
import { openDb } from "../src/core/db";
import { activeContract, harness } from "./helpers";

const dir = () => mkdtempSync(join(tmpdir(), "isym-f07-"));

async function world() {
  const signer = AuditSigner.ephemeral();
  const log = new AnchorLog(join(dir(), "anchors.jsonl"));
  const h = harness(undefined, { auditAnchor: { signer, log } });
  await activeContract(h);
  const reader = await h.user("f07r" + Math.random().toString(36).slice(2, 8));
  const db = h.db;
  const tamper = () => {
    db.exec("DROP TRIGGER IF EXISTS events_no_delete");
    db.exec("DROP TRIGGER IF EXISTS events_no_update");
  };
  const lastSeq = () => (db.query("SELECT MAX(seq) AS m FROM events").get() as { m: number }).m;
  return { h, db, signer, log, reader, tamper, lastSeq };
}

describe("F07 external anchor for the audit head", () => {
  test("a receipt held by a third party exposes tail truncation the chain alone cannot see", async () => {
    const { db, reader, tamper, lastSeq } = await world();
    const v = (await reader.call("GET", "/v1/audit/verify")).json;
    expect(v.ok).toBe(true);
    expect(v.receipt.seq).toBe(lastSeq());
    expect((await reader.call("POST", "/v1/audit/receipts/verify", { receipt: v.receipt })).json.status).toBe("OK");
    tamper();
    db.query("DELETE FROM events WHERE seq = ?").run(lastSeq());
    const after = (await reader.call("GET", "/v1/audit/verify")).json;
    expect(after.chain_ok).toBe(true); // the chain by itself still verifies: this was F07
    const r = (await reader.call("POST", "/v1/audit/receipts/verify", { receipt: v.receipt })).json;
    expect(r).toMatchObject({ ok: false, status: "TRUNCATED" });
  });

  test("the anchor file turns verify to ok=false after truncation", async () => {
    const { db, signer, log, reader, tamper, lastSeq } = await world();
    expect(log.anchor(db, signer)).not.toBeNull();
    expect((await reader.call("GET", "/v1/audit/verify")).json.ok).toBe(true);
    tamper();
    db.query("DELETE FROM events WHERE seq = ?").run(lastSeq());
    const v = (await reader.call("GET", "/v1/audit/verify")).json;
    expect(v.chain_ok).toBe(true);
    expect(v.ok).toBe(false);
    expect(v.anchors.failures[0].status).toBe("TRUNCATED");
  });

  test("truncate-and-append and seq reuse are both caught as REWRITTEN", async () => {
    const { db, signer, reader, tamper, lastSeq } = await world();
    const rc = signer.receipt(db);
    tamper();
    db.query("DELETE FROM events WHERE seq = ?").run(lastSeq());
    db.transaction(() => appendEvent(db, { actor: "x", type: "forged", entity: "e", entityId: "1" }))();
    expect(checkReceipt(db, signer.publicKeys(), rc).status).toBe("REWRITTEN"); // newer seqs exist, rc.seq is gone
    db.query("DELETE FROM events WHERE seq = ?").run(lastSeq());
    db.exec(`UPDATE sqlite_sequence SET seq = ${rc.seq - 1} WHERE name = 'events'`);
    db.transaction(() => appendEvent(db, { actor: "x", type: "forged2", entity: "e", entityId: "2" }))();
    expect(lastSeq()).toBe(rc.seq); // same seq number, different content
    expect((await reader.call("POST", "/v1/audit/receipts/verify", { receipt: rc })).json.status).toBe("REWRITTEN");
  });

  test("forged, foreign-key and malformed receipts are refused", async () => {
    const { db, signer } = await world();
    const keys = signer.publicKeys();
    const rc = signer.receipt(db);
    expect(checkReceipt(db, keys, { ...rc, head: "f".repeat(64) }).status).toBe("BAD_SIGNATURE");
    expect(checkReceipt(db, keys, { ...rc, seq: rc.seq - 1 }).status).toBe("BAD_SIGNATURE");
    expect(checkReceipt(db, keys, AuditSigner.ephemeral().receipt(db)).status).toBe("UNKNOWN_KEY");
    expect(checkReceipt(db, keys, { nope: 1 }).status).toBe("MALFORMED");
    expect(checkReceipt(db, keys, { ...rc, sig: "!!!" }).status).toBe("BAD_SIGNATURE");
  });

  test("the public key is public and verifies receipts offline", async () => {
    const { h, db, signer } = await world();
    const k = await h.anon.call("GET", "/v1/audit/key");
    expect(k.status).toBe(200);
    expect(k.json.key_id).toBe(signer.keyId);
    expect(k.json.public_key_pem).not.toContain("PRIVATE");
    expect(checkReceipt(db, keysFromPem(k.json.public_key_pem), signer.receipt(db)).status).toBe("OK");
    expect((await h.anon.call("GET", "/v1/audit/verify")).status).toBe(401); // F08 unchanged
  });

  test("the anchor file only grows when the head moves, and keeps whole lines", async () => {
    const { db, signer, log } = await world();
    const sibling = new AnchorLog(log.path); // a second process on the same file
    expect(log.anchor(db, signer)).not.toBeNull();
    expect(log.anchor(db, signer)).toBeNull();
    db.transaction(() => appendEvent(db, { actor: "x", type: "t", entity: "e", entityId: "1" }))();
    expect(sibling.anchor(db, signer)).not.toBeNull();
    expect(log.anchor(db, signer)).not.toBeNull();
    const lines = readFileSync(log.path, "utf8").trim().split("\n");
    expect(lines.length).toBe(3);
    expect(lines.every((l) => JSON.parse(l).schema === "isymarket.audit-head/v1")).toBe(true);
    expect(log.check(db, signer.publicKeys())).toMatchObject({ ok: true, anchors: 3 });
    expect(statSync(log.path).mode & 0o077).toBe(0);
  });

  test("the key file is created 0600, reloads the same key, and two racing processes agree on it", async () => {
    const d = dir();
    const p = join(d, "k", "audit.key");
    const a = AuditSigner.fromFile(p);
    expect(statSync(p).mode & 0o777).toBe(0o600);
    expect(AuditSigner.fromFile(p).keyId).toBe(a.keyId);
    const q = join(d, "race.key");
    const run = () => Bun.spawn(["bun", join(import.meta.dir, "fixtures/f07_keygen.ts"), q], { stdout: "pipe", stderr: "pipe" });
    const ps = [run(), run()];
    expect(await Promise.all(ps.map((x) => x.exited))).toEqual([0, 0]);
    const ids = await Promise.all(ps.map((x) => new Response(x.stdout).text()));
    expect(ids[0]!.trim()).toMatch(/^[0-9a-f]{16}$/);
    expect(ids[0]!.trim()).toBe(ids[1]!.trim());
  }, 30_000);

  test("offline script: exit 0 on an intact database, 1 after truncation, without writing", async () => {
    const d = dir();
    const dbFile = join(d, "m.sqlite");
    const db = openDb(dbFile);
    for (let i = 0; i < 3; i++) db.transaction(() => appendEvent(db, { actor: "a", type: "t", entity: "e", entityId: String(i) }))();
    const signer = AuditSigner.ephemeral();
    const log = new AnchorLog(join(d, "anchors.jsonl"));
    log.anchor(db, signer);
    writeFileSync(join(d, "pub.pem"), signer.publicKeyPem);
    writeFileSync(join(d, "receipt.json"), JSON.stringify(signer.receipt(db)));
    const check = async () => {
      const p = Bun.spawn(["bun", join(import.meta.dir, "../scripts/audit_anchor_check.ts"), "--db", dbFile, "--pubkey", join(d, "pub.pem"), "--anchors", log.path, "--receipt", join(d, "receipt.json")], { stdout: "pipe", stderr: "pipe" });
      return { code: await p.exited, out: JSON.parse(await new Response(p.stdout).text()) };
    };
    const ok = await check();
    expect(ok.code).toBe(0);
    expect(ok.out.ok).toBe(true);
    db.exec("DROP TRIGGER IF EXISTS events_no_delete");
    db.query("DELETE FROM events WHERE seq = (SELECT MAX(seq) FROM events)").run();
    const bad = await check();
    expect(bad.code).toBe(1);
    expect(bad.out.chain.ok).toBe(true);
    expect(bad.out.anchors.failures[0].status).toBe("TRUNCATED");
    expect(bad.out.receipts[0].status).toBe("TRUNCATED");
  }, 30_000);
});
