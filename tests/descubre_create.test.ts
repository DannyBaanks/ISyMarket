import { describe, expect, test } from "bun:test";
import { harness } from "./helpers";
import { newCreateAttempt, runCreateAttempt, type CreateAttempt, type CreateDeps } from "../src/web/descubre_logic.js";

// B1 (revisión PR #2): un alta que se corta a la mitad y se reintenta deja EXACTAMENTE una tienda
// (y una cuenta). Se maneja contra el handler HTTP real; los cortes se simulan alrededor de él.

type Fault = { path: RegExp; mode: "before" | "after"; times: number };

function setup() {
  const h = harness();
  const faults: Fault[] = [];
  let users = 0;
  async function call(method: string, path: string, body: unknown, token: string | null, key?: string) {
    const fault = faults.find((f) => f.times > 0 && f.path.test(`${method} ${path}`));
    if (fault?.mode === "before") { fault.times--; throw new Error("red caída antes de llegar"); }
    const headers: Record<string, string> = key ? { "idempotency-key": key } : {};
    const r = await h.client(token ?? undefined).call(method, path, body, headers);
    if (fault?.mode === "after") { fault.times--; throw new Error("respuesta perdida en el camino"); }
    if (r.status >= 400) throw Object.assign(new Error(JSON.stringify(r.json)), { status: r.status });
    return r.json;
  }
  let saved: CreateAttempt | null = null;
  const deps = (): CreateDeps => ({
    api: (m, p, b, t, k) => call(m, p, b, t, k),
    save: (a) => { saved = structuredClone(a); },
    existingAccount: null,
    signup: true,
    createUser: async () => {
      users++;
      const u = await call("POST", "/v1/users", { handle: `comerciante_${users}_${Math.random().toString(36).slice(2, 6)}`, display_name: "Doña Lupe" }, null);
      return { handle: u.user.handle, name: u.user.display_name, token: u.token };
    },
    provider: { display_name: "Quesos Doña Lupe", kind: "HUMAN", capabilities: ["commerce"] },
    makeSlug: () => `quesos-dona-lupe-${Math.random().toString(36).slice(2, 6)}`,
    spec: { name: "Quesos Doña Lupe", tagline: "Quesos frescos", theme: "clean-commerce" },
    products: [{ sku: "QSO-1", name: "Queso fresco", price_cents: 8500, category: "Lácteos", description: "", shippable: false }],
  });
  // Cada reintento parte de lo que quedó guardado, como el navegador tras recargar.
  const resume = () => (saved ? structuredClone(saved) : newCreateAttempt(`dz.test${Math.random().toString(36).slice(2, 10)}`));
  const sitesOf = async (token: string) => (await h.client(token).call("GET", "/v1/sites")).json;
  return { h, faults, deps, resume, sitesOf, users: () => users };
}

async function retryUntilDone(s: ReturnType<typeof setup>, max = 6) {
  for (let i = 0; i < max; i++) {
    try { return await runCreateAttempt(s.resume(), s.deps()); } catch {}
  }
  throw new Error("no terminó");
}

const list = (j: any) => (Array.isArray(j) ? j : j.sites ?? j.items ?? []);

describe("alta del wizard idempotente (B1)", () => {
  test("se pierde la respuesta de /v1/sites (el server SÍ la creó): el reintento no duplica", async () => {
    const s = setup();
    s.faults.push({ path: /^POST \/v1\/sites$/, mode: "after", times: 2 });
    const r = await retryUntilDone(s);
    const sites = list(await s.sitesOf(r.account!.token));
    expect(sites).toHaveLength(1);
    expect(sites[0].id).toBe(r.siteId);
    expect(r.account?.name).toBe("Doña Lupe");
    expect((await s.h.client(r.account!.token).call("GET", "/v1/me")).json.user.display_name).toBe("Doña Lupe");
    expect(s.users()).toBe(1);
  });

  test("falla products dos veces y luego entra: una tienda con sus productos", async () => {
    const s = setup();
    s.faults.push({ path: /\/products$/, mode: "before", times: 1 }, { path: /\/products$/, mode: "after", times: 1 });
    const r = await retryUntilDone(s);
    expect(list(await s.sitesOf(r.account!.token))).toHaveLength(1);
    const prods = s.h.db.query("SELECT sku FROM site_products WHERE site_id = ?").all(r.siteId) as { sku: string }[];
    expect(prods.map((p) => p.sku)).toEqual(["QSO-1"]);
  });

  test("se pierde la respuesta de /v1/providers: una sola cuenta y un solo proveedor", async () => {
    const s = setup();
    s.faults.push({ path: /^POST \/v1\/providers$/, mode: "after", times: 1 });
    const r = await retryUntilDone(s);
    expect(s.users()).toBe(1);
    expect((s.h.db.query("SELECT COUNT(*) n FROM providers").get() as { n: number }).n).toBe(1);
    expect(list(await s.sitesOf(r.account!.token))).toHaveLength(1);
  });

  test("sin dev_signup ni cuenta previa no toca el servidor", async () => {
    const s = setup();
    const r = await runCreateAttempt(s.resume(), { ...s.deps(), signup: false });
    expect(r).toEqual({ siteId: null, slug: null, account: null });
    expect(s.users()).toBe(0);
  });
});
