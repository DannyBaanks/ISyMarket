import { test, expect } from "bun:test";
import { mobilePreview, bundledDirectory } from "../movil/mercado";
import { harness } from "./helpers";

test("La ficha y el catálogo sin red solo sirven fotos del producto publicado", async () => {
  const h = harness();
  try {
    const merchant = await h.user("tallerfoto");
    const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Taller", capabilities: ["demo"] });
    const site = await merchant.call("POST", "/v1/sites", {
      provider_id: provider.json.id, slug: "taller-fotos", name: "Taller de fotos", tagline: "Impresiones",
      about: "Fotografía local", theme: "clean-commerce", accent: "#e85d04",
      contact: { whatsapp: "5512345678", email: "demo@example.mx", address: "Calle 5 #12" },
    });
    expect(site.status).toBe(201);
    const base = "/v1/sites/" + site.json.id;
    const content = await Bun.file(import.meta.dir + "/../movil/pan.jpg").arrayBuffer();
    const form = new FormData();
    form.set("file", new File([content], "pan.jpg", { type: "image/jpeg" }));
    const res = await h.app(new Request("http://t" + base + "/media", {
      method: "POST", headers: { authorization: "Bearer " + merchant.token }, body: form,
    }));
    expect(res.status).toBe(201);
    const photo = (await res.json() as { url: string }).url;
    const get = () => mobilePreview(h.db, new Request("http://t" + photo));
    const item = { sku: "PAN", name: "Pan", price_cents: 3000, image_url: photo };
    const publish = async (image_url: string) => {
      expect((await merchant.call("POST", base + "/products", { products: [{ ...item, image_url }] })).status).toBe(201);
      expect((await merchant.call("POST", base + "/publish", {})).status).toBe(201);
    };
    expect(get().status).toBe(404);
    await publish(photo);
    const image = get();
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/jpeg");
    expect((await image.arrayBuffer()).byteLength).toBe(content.byteLength);
    const offline = await bundledDirectory(h.db);
    expect(offline.shops[0]?.products[0]?.photo).toStartWith("data:image/jpeg;base64,");
    await publish("https://example.org/external.jpg");
    expect(get().status).toBe(404);
    expect((await bundledDirectory(h.db)).shops[0]?.products[0]?.photo).toBeUndefined();
  } finally { h.db.close(); }
});
