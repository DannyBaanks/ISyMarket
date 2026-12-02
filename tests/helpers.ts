import { openDb, type DB } from "../src/core/db";
import { createApp, type AppOptions } from "../src/api/server";
import type { PaymentsConfig } from "../src/payments/payments";

export interface Client {
  token?: string;
  call: (method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; json: any; headers: Headers }>;
}

/** Drives the real HTTP handler in-process (no socket), so tests exercise routing, auth and JSON. */
export function harness(payments?: PaymentsConfig, extra: Partial<AppOptions> = {}) {
  const db: DB = openDb(":memory:");
  const app = createApp(db, { devSignup: true, payments, ...extra });
  const client = (token?: string): Client => ({
    token,
    call: async (method, path, body, headers = {}) => {
      const h: Record<string, string> = { "content-type": "application/json", ...headers };
      if (token) h.authorization = `Bearer ${token}`;
      const res = await app(new Request("http://t" + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }));
      return { status: res.status, json: await res.json(), headers: res.headers };
    },
  });
  const anon = client();
  async function user(handle: string) {
    const r = await anon.call("POST", "/v1/users", { handle });
    if (r.status !== 201) throw new Error(JSON.stringify(r.json));
    return { ...client(r.json.token), id: r.json.user.id as string };
  }
  return { db, app, client, anon, user };
}

export const future = (days = 7) => new Date(Date.now() + days * 86400_000).toISOString();

/** Buyer + provider + open task + one bid. Returns everything a test needs to continue. */
export async function seedTaskWithBid(h: ReturnType<typeof harness>, acceptance: unknown = { mode: "HUMAN", criteria: ["Song is 30-60 s, mp3, original"] }) {
  const buyer = await h.user("buyer" + Math.random().toString(36).slice(2, 8));
  const seller = await h.user("seller" + Math.random().toString(36).slice(2, 8));
  const prov = await seller.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Ana Música", capabilities: ["music", "jingle"] });
  const task = await buyer.call("POST", "/v1/tasks", {
    title: "Jingle de 30 segundos",
    description: "Jingle para una cafetería.",
    budget_cents: 50000,
    deadline: future(),
    deliverables: ["letra del jingle"],
    acceptance,
  });
  const bid = await seller.call("POST", `/v1/tasks/${task.json.id}/bids`, { provider_id: prov.json.id, amount_cents: 45000, eta_days: 3, message: "Lo tengo en 3 días" });
  return { buyer, seller, providerId: prov.json.id as string, taskId: task.json.id as string, bidId: bid.json.id as string, task, bid };
}

export async function activeContract(h: ReturnType<typeof harness>, acceptance?: unknown) {
  const s = await seedTaskWithBid(h, acceptance);
  const award = await s.buyer.call("POST", `/v1/tasks/${s.taskId}/award`, { bid_id: s.bidId });
  const c = award.json;
  const v1 = c.versions[0];
  await s.buyer.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: v1.terms_hash });
  await s.seller.call("POST", `/v1/contracts/${c.id}/sign`, { version: 1, terms_hash: v1.terms_hash });
  return { ...s, contractId: c.id as string, termsHash: v1.terms_hash as string };
}
