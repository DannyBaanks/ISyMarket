import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { canonical, sha256Hex } from "../src/core/util";
import { future, harness, seedTaskWithBid } from "./helpers";

test("vertical slice: publish task -> bid -> contract -> both sign -> deliver -> accept", async () => {
  const h = harness();
  const s = await seedTaskWithBid(h);
  expect(s.task.status).toBe(201);
  expect(s.bid.status).toBe(201);

  // public discovery
  const list = await h.anon.call("GET", "/v1/tasks");
  expect(list.json.map((t: any) => t.id)).toContain(s.taskId);

  // buyer sees the bid and awards it -> contract v1 PROPOSED
  const bids = await s.buyer.call("GET", `/v1/tasks/${s.taskId}/bids`);
  expect(bids.json).toHaveLength(1);
  const award = await s.buyer.call("POST", `/v1/tasks/${s.taskId}/award`, { bid_id: s.bidId });
  expect(award.status).toBe(201);
  const c = award.json;
  expect(c.status).toBe("PROPOSED");
  const v1 = c.versions[0];
  expect(v1.terms.amount).toEqual({ value_cents: 45000, currency: "MXN" });
  expect(v1.terms.beneficiary.user_id).toBe(s.seller.id);
  expect(sha256Hex(canonical(v1.terms))).toBe(v1.terms_hash); // hash is reproducible by anyone

  // delivery before signatures is refused
  const early = await s.seller.call("POST", `/v1/contracts/${c.id}/deliveries`, { content: "x" });
  expect(early.status).toBe(409);

  const sb = await s.buyer.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: v1.terms_hash });
  expect(sb.json.status).toBe("PROPOSED");
  const ss = await s.seller.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: v1.terms_hash });
  expect(ss.json.status).toBe("ACTIVE");
  expect(ss.json.active_version).toBe(1);

  const d = await s.seller.call("POST", `/v1/contracts/${c.id}/deliveries`, { content: "Café caliente, mañana brillante…", filename: "letra.txt" });
  expect(d.status).toBe(201);
  expect(d.json.contract.work_status).toBe("DELIVERED");

  const acc = await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: v1.terms_hash });
  expect(acc.status).toBe(201);
  expect(acc.json.work_status).toBe("ACCEPTED");
  expect(acc.json.status).toBe("ACTIVE"); // accepted work is NOT a closed/paid contract
  const types = acc.json.events.map((e: any) => e.type);
  expect(types).toEqual(["contract.proposed", "contract.signed", "contract.signed", "contract.version_activated", "delivery.submitted", "delivery.accepted"]);

  expect(verifyChain(h.db).ok).toBe(true);
});

test("services: provider publishes, anyone discovers by kind", async () => {
  const h = harness();
  const u = await h.user("studio");
  const p = await u.call("POST", "/v1/providers", { kind: "COMPUTE", display_name: "GPU box", capabilities: ["render", "transcode"] });
  const s = await u.call("POST", "/v1/services", { provider_id: p.json.id, title: "Transcode to H.265", description: "Per file", price_cents: 2000, delivery_days: 1, validation_mode: "DETERMINISTIC" });
  expect(s.status).toBe(201);
  expect((await h.anon.call("GET", "/v1/services?kind=COMPUTE")).json).toHaveLength(1);
  expect((await h.anon.call("GET", "/v1/services?kind=HUMAN")).json).toHaveLength(0);
});

test("DETERMINISTIC acceptance: server verdict, provider cannot judge itself", async () => {
  const h = harness();
  const s = await seedTaskWithBid(h, { mode: "DETERMINISTIC", validators: [{ type: "json_keys", value: ["rows", "total"] }, { type: "max_bytes", value: 1000 }] });
  const c = (await s.buyer.call("POST", `/v1/tasks/${s.taskId}/award`, { bid_id: s.bidId })).json;
  const hsh = c.versions[0].terms_hash;
  await s.buyer.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: hsh });
  await s.seller.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: hsh });

  const bad = await s.seller.call("POST", `/v1/contracts/${c.id}/deliveries`, { content: '{"rows": 3}' });
  expect(bad.json.validation_report.passed).toBe(false);
  expect(bad.json.contract.work_status).toBe("REJECTED");

  const good = await s.seller.call("POST", `/v1/contracts/${c.id}/deliveries`, { content: '{"rows": 3, "total": 9}' });
  expect(good.json.validation_report.passed).toBe(true);
  expect(good.json.contract.work_status).toBe("ACCEPTED");
  // the seller cannot flip a decision either way
  const self = await s.seller.call("POST", `/v1/deliveries/${bad.json.delivery_id}/decision`, { decision: "ACCEPT", terms_hash: hsh });
  expect(self.status).toBe(403);
});

test("HYBRID: passing validators still need the buyer", async () => {
  const h = harness();
  const s = await seedTaskWithBid(h, { mode: "HYBRID", criteria: ["tone is friendly"], validators: [{ type: "contains", value: "café" }] });
  const c = (await s.buyer.call("POST", `/v1/tasks/${s.taskId}/award`, { bid_id: s.bidId })).json;
  const hsh = c.versions[0].terms_hash;
  await s.buyer.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: hsh });
  await s.seller.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: hsh });
  const d = await s.seller.call("POST", `/v1/contracts/${c.id}/deliveries`, { content: "un café para ti" });
  expect(d.json.contract.work_status).toBe("DELIVERED");
  const rej = await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "REJECT", terms_hash: hsh });
  expect(rej.status).toBe(400); // rejection needs a reason
  const rej2 = await s.buyer.call("POST", `/v1/deliveries/${d.json.delivery_id}/decision`, { decision: "REJECT", reason: "tono frío", terms_hash: hsh });
  expect(rej2.json.work_status).toBe("REJECTED");
  const again = await s.seller.call("POST", `/v1/contracts/${c.id}/deliveries`, { content: "un café, con cariño" });
  expect(again.json.contract.work_status).toBe("DELIVERED");
});

test("input validation rejects nonsense", async () => {
  const h = harness();
  const u = await h.user("someone");
  const r = await u.call("POST", "/v1/tasks", { title: "x", description: "y", budget_cents: -5, deadline: future(), deliverables: ["a"], acceptance: { mode: "HUMAN", criteria: ["ok"] } });
  expect(r.status).toBe(400);
  const r2 = await u.call("POST", "/v1/tasks", { title: "x", description: "y", budget_cents: 5, deadline: "2001-01-01", deliverables: ["a"], acceptance: { mode: "HUMAN", criteria: ["ok"] } });
  expect(r2.status).toBe(400);
});
