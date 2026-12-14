// Pruebas del shim de GitHub Pages para la galería por producto: publicar congela
// el catálogo (con image_urls/subcategory/delivery_options) igual que
// site_versions.products del servidor real, la recarga lo conserva, la vista
// previa congela su propia copia, y la tienda pública precarga TODAS las fotos
// de la galería de este navegador (portada incluida), no sólo la portada.
// Sólo cubre el shim del navegador: es fixture (live:false), nunca dinero real.
import { expect, test } from "bun:test";
import { runInNewContext } from "node:vm";

const BASE_URL = "https://example.test/ISyMarket/";
const COVER = "/media/med_demo-gallery-0001.jpg";
const EXTRA = "/media/med_demo-gallery-0002.jpg";

/** indexedDB de prueba: registra las rutas pedidas y nunca devuelve blobs. */
function fakeIndexedDb(spy: { requested: string[] }) {
  return {
    open(_name: unknown) {
      const target: Record<string, unknown> = {};
      setTimeout(() => {
        const db = {
          close() {},
          createObjectStore() {},
          transaction() {
            // El MISMO objeto que se devuelve: el shim asigna oncomplete/onabort sobre él.
            const tx: Record<string, unknown> = {
              objectStore: () => ({
                get: (key: [string, string]) => {
                  spy.requested.push(key[1]);
                  return { result: undefined };
                },
                put: () => {},
              }),
            };
            setTimeout(() => (tx.oncomplete as (() => void) | undefined)?.(), 0);
            return tx;
          },
        };
        target.result = db;
        (target.onupgradeneeded as (() => void) | undefined)?.();
        (target.onsuccess as (() => void) | undefined)?.();
      }, 0);
      return target;
    },
  };
}

type PagesWindow = { fetch: (url: string, init?: RequestInit) => Promise<Response> };

async function pagesClient(storage: Map<string, string>, opts: { preview?: string; spy?: { requested: string[] } } = {}): Promise<PagesWindow> {
  const location = new URL(BASE_URL + "tienda.html?slug=galeria-demo" + (opts.preview ? "&preview=" + opts.preview : ""));
  const window: PagesWindow = { fetch: async () => new Response(null, { status: 404 }) };
  const script = await Bun.file(`${import.meta.dir}/../scripts/pages_demo_shim.js`).text();
  runInNewContext(script, {
    window, location, document: { baseURI: location.href }, URL, Headers, Response, btoa,
    localStorage: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) },
    indexedDB: fakeIndexedDb(opts.spy ?? { requested: [] }),
  });
  return window;
}

const post = (w: PagesWindow, url: string, data: unknown) => w.fetch(url, { method: "POST", body: JSON.stringify(data) });
const jsonOf = async (r: Response) => [r.status, await r.json()] as const;

test("publicar congela el catálogo con galería y metadatos; la recarga lo conserva y la ficha precarga todas las fotos", async () => {
  const storage = new Map<string, string>();
  const w1 = await pagesClient(storage);

  const [status, created] = await jsonOf(await post(w1, "/v1/sites", { slug: "galeria-demo", name: "Cafetería Demo", tagline: "Café recién molido" }));
  expect(status).toBe(201);
  const id = (created as any).id;

  const tienda = [{
    sku: "CAF-1", name: "Café de olla", price_cents: 8500, category: "Café", active: true,
    image_url: COVER, image_urls: [COVER, EXTRA], subcategory: "Tostado claro", delivery_options: ["HOME", "MEET"], video_url: "",
  }];
  const [setOk] = await jsonOf(await post(w1, `/v1/sites/${id}/products`, { products: tienda }));
  expect(setOk).toBe(200);

  // Publicar sin versión elegida congela el borrador actual, igual que buildVersion en el servidor.
  const [pubOk] = await jsonOf(await post(w1, `/v1/sites/${id}/publish`, {}));
  expect(pubOk).toBe(201);

  // El borrador sigue moviéndose después de publicar…
  const [, afterDraft] = await jsonOf(await post(w1, `/v1/sites/${id}/products`, { products: [{ sku: "OTRO", name: "Concha", price_cents: 1200, active: true }] }));
  expect((afterDraft as any).products[0].sku).toBe("OTRO");

  // …pero la tienda pública sirve el catálogo congelado, con todos los campos nuevos.
  const [, pub] = await jsonOf(await w1.fetch("/v1/public/stores/galeria-demo"));
  expect((pub as any).products).toHaveLength(1);
  expect((pub as any).products[0].sku).toBe("CAF-1");
  expect((pub as any).products[0].image_urls).toEqual([COVER, EXTRA]);
  expect((pub as any).products[0].subcategory).toBe("Tostado claro");
  expect((pub as any).products[0].delivery_options).toEqual(["HOME", "MEET"]);

  // Recarga (nueva ventana, mismo localStorage): misma copia congelada (persistencia real).
  const spy = { requested: [] as string[] };
  const w2 = await pagesClient(storage, { spy });
  const [, pubReload] = await jsonOf(await w2.fetch("/v1/public/stores/galeria-demo"));
  const p = (pubReload as any).products[0];
  expect(p.sku).toBe("CAF-1");
  expect(p.image_urls).toEqual([COVER, EXTRA]);
  expect(p.subcategory).toBe("Tostado claro");
  expect(p.delivery_options).toEqual(["HOME", "MEET"]);

  // La ficha del comprador precargó TODAS las fotos de la galería de este navegador,
  // no sólo la portada (image_url): hace falta la galería completa para el visor.
  expect(spy.requested).toContain(COVER);
  expect(spy.requested).toContain(EXTRA);
});

test("la vista previa congela su propio catálogo, separado del borrador que sigue vivo", async () => {
  const storage = new Map<string, string>();
  const w1 = await pagesClient(storage);

  const [, created] = await jsonOf(await post(w1, "/v1/sites", { slug: "galeria-demo", name: "Cafetería Demo" }));
  const id = (created as any).id;
  await post(w1, `/v1/sites/${id}/products`, {
    products: [{ sku: "A", name: "Café de olla", price_cents: 8500, active: true, image_url: COVER, image_urls: [COVER, EXTRA] }],
  });
  const [verOk, version] = await jsonOf(await post(w1, `/v1/sites/${id}/versions`, {}));
  expect(verOk).toBe(201);

  // El borrador cambia después de construir la versión.
  await post(w1, `/v1/sites/${id}/products`, { products: [{ sku: "B", name: "Concha nueva", price_cents: 1200, active: true }] });

  // El comprador con el enlace de vista previa ve el catálogo congelado de ESA versión.
  const wPrev = await pagesClient(storage, { preview: (version as any).id });
  const [, pub] = await jsonOf(await wPrev.fetch("/v1/public/stores/galeria-demo"));
  expect((pub as any).catalog_preview).toBeTruthy();
  expect((pub as any).products).toHaveLength(1);
  expect((pub as any).products[0].sku).toBe("A");
  expect((pub as any).products[0].image_urls).toEqual([COVER, EXTRA]);
});
