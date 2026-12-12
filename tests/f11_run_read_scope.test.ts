// F11: GET /v1/worker-runs/:id must require a read scope. Before, it only checked that the caller acts for the
// provider, so an agent token of that provider limited to bid:write could still read the run row (input hash,
// grant, status, timings). Delegate tokens never act for a provider, so they already got 404.
import { describe, expect, test } from "bun:test";
import { activeContract, harness } from "./helpers";

async function world() {
  const h = harness();
  const s = await activeContract(h);
  const agentTok = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId });
  const agent = h.client(agentTok.json.token);
  const grant = await s.seller.call("POST", `/v1/providers/${s.providerId}/grants`, { contract_id: s.contractId });
  const run = await agent.call("POST", `/v1/contracts/${s.contractId}/worker-runs`, { grant_id: grant.json.id, operation: "sha256", input: "x" });
  expect(run.json.run_id).toBeTruthy();
  return { h, s, agent, runId: run.json.run_id as string };
}

describe("F11 worker run reads require market:read", () => {
  test("provider agent token without market:read is refused (403)", async () => {
    const { h, s, runId } = await world();
    const t = await s.seller.call("POST", "/v1/tokens/agent", { provider_id: s.providerId, scopes: ["bid:write"] });
    expect(t.status).toBe(201);
    const r = await h.client(t.json.token).call("GET", `/v1/worker-runs/${runId}`);
    expect(r.status).toBe(403);
  });
  test("owner and provider agent still read it (200)", async () => {
    const { s, agent, runId } = await world();
    expect((await s.seller.call("GET", `/v1/worker-runs/${runId}`)).status).toBe(200);
    expect((await agent.call("GET", `/v1/worker-runs/${runId}`)).status).toBe(200);
  });
  test("a stranger still gets 404, not 403", async () => {
    const { h, runId } = await world();
    const x = await h.user("x" + Math.random().toString(36).slice(2, 8));
    expect((await x.call("GET", `/v1/worker-runs/${runId}`)).status).toBe(404);
  });
});
