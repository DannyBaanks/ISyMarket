export {};
// READ-ONLY check of a real pey API key. It creates nothing and charges nothing:
// it only calls GET /transaction/api-key to confirm the key authenticates against production.
//   PEY_API_KEY=... bun run scripts/pey_live_check.ts
// The key is read from the environment and never printed.
const key = process.env.PEY_API_KEY;
if (!key) {
  console.error("PEY_API_KEY is not set");
  process.exit(2);
}
const base = process.env.PEY_BASE_URL ?? "https://api.pey.mx";
const r = await fetch(`${base}/transaction/api-key`, { headers: { authorization: `Bearer ${key}`, accept: "application/json" }, signal: AbortSignal.timeout(15000) });
const body: any = await r.json().catch(() => null);
const items = Array.isArray(body?.items) ? body.items.length : null;
console.log(JSON.stringify({ base, http: r.status, authenticated: r.status === 200, transactions_on_first_page: items, pey_error: body?.error?.type ?? null, request_id: body?.error?.requestId ?? null }));
process.exit(r.status === 200 ? 0 : 1);
