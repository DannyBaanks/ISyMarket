// F09: HTTP reads of contracts and payments must require market:read. A token that lacks it is refused (403)
// before any lookup. The ids are well-formed but absent, so the route matches and only the scope decides.
import { describe, expect, test } from "bun:test";
import { harness } from "./helpers";

const READS = [
  "/v1/contracts",
  "/v1/contracts/ctr_00000000000000000000000000",
  "/v1/contracts/ctr_00000000000000000000000000/inspect",
  "/v1/contracts/ctr_00000000000000000000000000/status",
  "/v1/contracts/ctr_00000000000000000000000000/feedback",
  "/v1/contracts/ctr_00000000000000000000000000/quote",
  "/v1/contracts/ctr_00000000000000000000000000/payments",
  "/v1/payments/pay_00000000000000000000000000",
  "/v1/payments/pay_00000000000000000000000000/receipt",
  "/v1/providers/pay_00000000000000000000000000/payout-account",
  "/v1/deliveries/dlv_00000000000000000000000000",
];

describe("F09 contract and payment reads require market:read", () => {
  for (const path of READS) {
    test(`GET ${path} refuses a token without market:read`, async () => {
      const h = harness();
      const u = await h.user("f09" + Math.random().toString(36).slice(2, 8));
      const t = await u.call("POST", "/v1/tokens/delegate", { label: "solo tareas", scopes: ["task:write"] });
      expect(t.status).toBe(201);
      const r = await h.client(t.json.token).call("GET", path);
      expect(r.status).toBe(403);
    });
  }
});
