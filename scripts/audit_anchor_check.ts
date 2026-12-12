// F07: offline check of an ISyMarket database against its audit anchors, without the server and without writing.
//   bun run scripts/audit_anchor_check.ts --db data/isymarket.sqlite --pubkey audit-key.pem \
//     [--anchors data/audit-anchors.jsonl] [--receipt receipt.json ...]
// --pubkey: the PEM from GET /v1/audit/key (keep your own copy; one --pubkey per key if it was rotated).
// Exit 0 when the chain is intact and every anchor/receipt still holds; 1 otherwise. Prints JSON.
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { AnchorLog, checkReceipt, keysFromPem } from "../src/core/anchor";
import { verifyChain } from "../src/core/audit";

const args = process.argv.slice(2);
const many = (flag: string) => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]!] : []));
const one = (flag: string) => many(flag)[0];
const dbPath = one("--db");
const pubs = many("--pubkey");
if (!dbPath || !pubs.length) {
  console.error("usage: audit_anchor_check.ts --db <sqlite> --pubkey <pem> [--pubkey <pem>] [--anchors <jsonl>] [--receipt <json>]...");
  process.exit(2);
}
const db = new Database(dbPath, { readonly: true });
const keys = keysFromPem(...pubs.map((p) => readFileSync(p, "utf8")));
const chain = verifyChain(db as never);
const anchorsPath = one("--anchors");
const anchors = anchorsPath ? new AnchorLog(anchorsPath).check(db as never, keys) : null;
const receipts = many("--receipt").map((f) => ({ file: f, ...checkReceipt(db as never, keys, JSON.parse(readFileSync(f, "utf8"))) }));
const ok = chain.ok && (anchors?.ok ?? true) && receipts.every((r) => r.status === "OK");
console.log(JSON.stringify({ ok, chain, anchors, receipts }, null, 2));
process.exit(ok ? 0 : 1);
