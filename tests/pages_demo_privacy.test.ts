import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const shim = readFileSync(new URL("../scripts/pages_demo_shim.js", import.meta.url), "utf8");

// Valores ficticios fijos de la demo (scripts/pages_demo_shim.js, DEMO_PAYOUT).
// Los últimos 4 dígitos derivan de la CLABE sintética de src/web/facil_logic.js.
const DEMO = {
  holder_name: "Cuenta de prueba ISyMarket",
  clabe_last4: "9016",
  pey_bank_account_id: "fxba_demo_prueba_cuenta_01",
};

function start(initial?: Record<string, string>) {
  const values = new Map(Object.entries(initial || {}));
  const localStorage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  const location = { href: "https://demo.test/ISyMarket/", search: "" };
  const document = { baseURI: location.href };
  const window: any = { fetch: async () => new Response("{}", { status: 404 }) };
  runInNewContext(shim, { window, document, location, localStorage, URL, URLSearchParams, Response, Headers, Date, Math, JSON, Object, String, Number, Array, Uint8Array, btoa });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await window.fetch("https://demo.test" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  return { call, values, request: window.fetch as typeof fetch };
}

// Datos de visitante sintéticos: jamás reales. Su sola presencia en una
// respuesta del shim o en su localStorage es una fuga de privacidad.
const VISITOR = {
  clabe: "002180999999999991",
  holder_name: "Visitante Sintetico De Prueba",
  pey_bank_account_id: "BA_REAL_SINTETICA_001",
  clabe_last4: "9991",
};
const VISITOR_STRINGS = [VISITOR.clabe, VISITOR.holder_name, VISITOR.pey_bank_account_id, VISITOR.clabe_last4];
const leaksVisitorData = (serialized: string) => VISITOR_STRINGS.some((needle) => serialized.includes(needle));

const PID = "prv_privacy_sintetico";

test("Pages demo: POST/GET payout-account solo devuelven y guardan la cuenta ficticia fija; nada del visitante", async () => {
  const demo = start();
  const sites = (await demo.call("GET", "/v1/sites")).json;
  expect(sites.length).toBeGreaterThan(0); // semilla intacta antes de configurar cobro

  const posted = await demo.call("POST", `/v1/providers/${PID}/payout-account`, {
    clabe: VISITOR.clabe,
    holder_name: VISITOR.holder_name,
    pey_bank_account_id: VISITOR.pey_bank_account_id,
  });
  expect(posted.status).toBe(201);
  expect(posted.json).toMatchObject({ configured: true, provider_id: PID, ...DEMO, codi_status: "ACTIVE", live: false, demo_fixture: true });
  expect(leaksVisitorData(JSON.stringify(posted.json))).toBe(false);

  // La simulación sigue viva: GET refleja la cuenta demo, no la del visitante,
  // y un segundo POST con otros datos tampoco arrastra la terminación previa.
  const got = await demo.call("GET", `/v1/providers/${PID}/payout-account`);
  expect(got.json).toMatchObject({ configured: true, ...DEMO });
  expect(leaksVisitorData(JSON.stringify(got.json))).toBe(false);

  const reposted = await demo.call("POST", `/v1/providers/${PID}/payout-account`, { clabe: "646180123456789012" });
  expect(reposted.json.clabe_last4).toBe(DEMO.clabe_last4);
  expect(reposted.json.holder_name).toBe(DEMO.holder_name);
  expect(reposted.json.pey_bank_account_id).toBe(DEMO.pey_bank_account_id);

  const refresh = await demo.call("POST", `/v1/providers/${PID}/payout-account/refresh`, {});
  expect(refresh.json).toMatchObject({ clabe_last4: DEMO.clabe_last4, holder_name: DEMO.holder_name });
  expect(leaksVisitorData(JSON.stringify(refresh.json))).toBe(false);

  // localStorage del shim queda limpio de datos del visitante.
  expect(leaksVisitorData(demo.values.get("ism.pages_demo.v1")!)).toBe(false);
  // El flujo de demo no se rompe: la tienda semilla sigue publicada.
  expect((await demo.call("GET", "/v1/public/stores/tacos-lupe")).status).toBe(200);
});

test("Pages demo: estado legado con payout del visitante se limpia al cargar y se reescribe en localStorage", async () => {
  // Estado legado previo al candado, con metadatos bancarios ajenos tal como los
  // guardaba el POST antiguo (sin demo_fixture) y con una CLABE completa extra.
  const seeded = start();
  await seeded.call("GET", "/v1/me");
  const legacy = JSON.parse(seeded.values.get("ism.pages_demo.v1")!);
  legacy.payout_accounts = {
    prv_viejo: {
      configured: true,
      provider_id: "prv_viejo",
      pey_bank_account_id: VISITOR.pey_bank_account_id,
      holder_name: VISITOR.holder_name,
      clabe_last4: VISITOR.clabe_last4,
      codi_status: "ACTIVE",
      owner_verified: true,
      live: false,
      updated_at: "2026-12-01T00:00:00.000Z",
    },
    prv_viejo_extra: {
      configured: true,
      provider_id: "prv_viejo_extra",
      pey_bank_account_id: "BA_OTRA_SINTETICA",
      holder_name: "Otro Titular Sintetico",
      clabe: "002180111111111113",
      clabe_last4: "1113",
      codi_status: "PENDING",
      owner_verified: false,
      live: false,
      demo_fixture: true,
      updated_at: "2026-12-01T00:00:00.000Z",
    },
  };

  const demo = start({ "ism.pages_demo.v1": JSON.stringify(legacy) });
  const me = await demo.call("GET", "/v1/me");
  expect(me.status).toBe(200);

  // El migrate reescribe ya el estado limpio: localStorage sin datos del visitante.
  const stored = demo.values.get("ism.pages_demo.v1")!;
  expect(leaksVisitorData(stored)).toBe(false);
  expect(stored).not.toContain("002180111111111113");
  expect(stored).not.toContain("Otro Titular Sintetico");
  expect(stored).not.toContain("__payout_scrubbed");

  // Solo sobrevive la cuenta ficticia fija; cuentas, tiendas y pedidos intactos.
  const parsed = JSON.parse(stored);
  expect(Object.keys(parsed.payout_accounts).sort()).toEqual(["prv_viejo", "prv_viejo_extra"]);
  for (const entry of Object.values<any>(parsed.payout_accounts)) {
    expect(entry).toMatchObject({ ...DEMO, configured: true, codi_status: "ACTIVE", live: false, demo_fixture: true, owner_verified: true });
  }
  expect(parsed.sites.length).toBe(legacy.sites.length);
  expect(Object.keys(parsed.orders || {}).length).toBe(Object.keys(legacy.orders || {}).length);
  expect(Object.keys(parsed.users || {}).length).toBe(Object.keys(legacy.users || {}).length);
  expect((await demo.call("GET", "/v1/sites")).json.length).toBe(legacy.sites.length);
});

test("Mi negocio ofrece sólo tiendas propias con nombre, sin elegir una cuenta automáticamente", async () => {
  const { request, values } = start();
  const accounts = JSON.parse(values.get("ism.accounts")!);
  const mine = (account: string, suffix = "") => request("/v1/sites" + suffix, {
    headers: { authorization: "Bearer " + (accounts[account]?.token ?? "invalida") },
  });
  expect(values.has("ism.current")).toBe(false);
  const stores = await (await mine("lupe_tacos")).json();
  expect(stores.map((s: { name: string }) => s.name)).toEqual(["Tacos Doña Lupe"]);
  expect(await (await mine("cafeteria_luna")).json()).toEqual([]);
  expect((await mine("cafeteria_luna", "/" + stores[0].id)).status).toBe(404);
  expect((await mine("desconocida")).status).toBe(401);
});
