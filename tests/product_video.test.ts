import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { MAX_VIDEO_BYTES, validateVideoBinary } from "../src/commerce/product_video";
import { harness } from "./helpers";

const MP4 = new Uint8Array(readFileSync(`${import.meta.dir}/fixtures/sample-bbb-10s.mp4`));
const WEBM = new Uint8Array(readFileSync(`${import.meta.dir}/fixtures/sample-bbb-10s.webm`));

function uploadReq(siteId: string, token: string, bytes: Uint8Array, name: string, mime: string, role = "product_video"): Request {
  const form = new FormData();
  form.set("file", new File([Uint8Array.from(bytes).buffer], name, { type: mime }));
  form.set("role", role);
  return new Request(`http://t/v1/sites/${siteId}/media`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
}

async function seedSite(h: ReturnType<typeof harness>, handle: string) {
  const user = await h.user(handle);
  const provider = await user.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Clips" });
  const site = await user.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: `clips-${handle}`, name: "Tienda clips" });
  return { user, site };
}

test("multipart clip upload (MP4) serves with real Content-Type, Content-Length and Range 206/416", async () => {
  const h = harness();
  const { user, site } = await seedSite(h, "clipmp4");

  const up = await h.app(uploadReq(site.json.id, user.token!, MP4, "clip.mp4", "video/mp4"));
  expect(up.status).toBe(201);
  const uploaded = (await up.json()) as Record<string, any>;
  expect(uploaded.mime).toBe("video/mp4");
  expect(uploaded.bytes).toBe(MP4.byteLength);
  expect(uploaded.url).toMatch(/^\/media\/med_[0-9a-z]{26}\.mp4$/);
  expect(uploaded.role).toBe("product_video");

  const get = (range?: string) => h.app(new Request(`http://t${uploaded.url}`, { headers: range ? { range } : {} }));

  const full = await get();
  expect(full.status).toBe(200);
  expect(full.headers.get("content-type")).toBe("video/mp4");
  expect(full.headers.get("content-length")).toBe(String(MP4.byteLength));
  expect(full.headers.get("accept-ranges")).toBe("bytes");
  expect(new Uint8Array(await full.arrayBuffer())).toEqual(MP4);

  const partial = await get("bytes=0-99");
  expect(partial.status).toBe(206);
  expect(partial.headers.get("content-type")).toBe("video/mp4");
  expect(partial.headers.get("content-length")).toBe("100");
  expect(partial.headers.get("content-range")).toBe(`bytes 0-99/${MP4.byteLength}`);
  expect(new Uint8Array(await partial.arrayBuffer())).toEqual(MP4.subarray(0, 100));

  const tail = await get(`bytes=1000-`);
  expect(tail.status).toBe(206);
  expect(tail.headers.get("content-range")).toBe(`bytes 1000-${MP4.byteLength - 1}/${MP4.byteLength}`);
  expect(tail.headers.get("content-length")).toBe(String(MP4.byteLength - 1000));

  const suffix = await get("bytes=-64");
  expect(suffix.status).toBe(206);
  expect(suffix.headers.get("content-length")).toBe("64");
  expect(new Uint8Array(await suffix.arrayBuffer())).toEqual(MP4.subarray(MP4.byteLength - 64));

  const past = await get(`bytes=${MP4.byteLength}-`);
  expect(past.status).toBe(416);
  expect(past.headers.get("content-range")).toBe(`bytes */${MP4.byteLength}`);

  const wrongExt = await h.app(new Request(`http://t${uploaded.url.replace(/\.mp4$/, ".webm")}`));
  expect(wrongExt.status).toBe(404);
});

test("multipart clip upload (WebM) serves with Content-Type video/webm", async () => {
  const h = harness();
  const { user, site } = await seedSite(h, "clipwebm");

  const up = await h.app(uploadReq(site.json.id, user.token!, WEBM, "clip.webm", "video/webm"));
  expect(up.status).toBe(201);
  const uploaded = (await up.json()) as Record<string, any>;
  expect(uploaded.mime).toBe("video/webm");
  expect(uploaded.url).toMatch(/^\/media\/med_[0-9a-z]{26}\.webm$/);

  const full = await h.app(new Request(`http://t${uploaded.url}`));
  expect(full.status).toBe(200);
  expect(full.headers.get("content-type")).toBe("video/webm");
  expect(full.headers.get("content-length")).toBe(String(WEBM.byteLength));
  expect(new Uint8Array(await full.arrayBuffer())).toEqual(WEBM);
});

test("clip upload requires the site owner, rejects junk, trackless MP4 and >7 MiB clips", async () => {
  const h = harness();
  const { user, site } = await seedSite(h, "clipowner");
  const stranger = await h.user("clipestraneo");

  // Ownership: same rule as photos (a non-owner gets 404, never a 201).
  const denied = await h.app(uploadReq(site.json.id, stranger.token!, MP4, "clip.mp4", "video/mp4"));
  expect(denied.status).toBe(404);

  // Junk binary (PNG magic) is rejected by the video validator with 400.
  const junk = await h.app(uploadReq(site.json.id, user.token!, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "clip.mp4", "video/mp4"));
  expect(junk.status).toBe(400);

  // MP4 container without a video track fails closed.
  const trackless = new Uint8Array(2048);
  const head = Buffer.alloc(32);
  head.writeUInt32BE(32, 0);
  head.write("ftyp", 4, "latin1");
  head.write("isom", 8, "latin1");
  trackless.set(head, 0);
  expect(() => validateVideoBinary(trackless)).toThrow("video track");

  // >7 MiB clip is rejected at the multipart guard (400), and beyond the multipart cap (413).
  const huge = new Uint8Array(MAX_VIDEO_BYTES + 1);
  huge.set(head, 0);
  huge.set(Buffer.from("vide"), 64);
  const tooBig = await h.app(uploadReq(site.json.id, user.token!, huge, "huge.mp4", "video/mp4"));
  expect(tooBig.status).toBe(400);

  const over = new Uint8Array(MAX_VIDEO_BYTES + 512 * 1024);
  over.set(head, 0);
  over.set(Buffer.from("vide"), 64);
  const body10413 = await h.app(uploadReq(site.json.id, user.token!, over, "over.mp4", "video/mp4"));
  expect(body10413.status).toBe(413);

  // Photos keep working on the same route with the same multipart form.
  const ok = await h.app(uploadReq(site.json.id, user.token!, MP4, "clip.mp4", "video/mp4", "hero"));
  expect(ok.status).toBe(400); // an MP4 is not a valid photo either
});

test("full slice: real MP4 fixture upload -> setProducts(video_url) -> GET 206", async () => {
  const h = harness();
  const { user, site } = await seedSite(h, "clipfull");

  // 1. Subida multipart con fixture real (Big Buck Bunny 10s).
  const up = await h.app(uploadReq(site.json.id, user.token!, MP4, "clip.mp4", "video/mp4"));
  expect(up.status).toBe(201);
  const uploaded = (await up.json()) as Record<string, any>;
  expect(uploaded.url).toMatch(/^\/media\/med_[0-9a-z]{26}\.mp4$/);

  // 2. setProducts solo acepta el clip porque existe en site_product_videos de ESTE sitio (med_ exigido por safeVideoUrl/videoMediaRef).
  const prod = await user.call("POST", `/v1/sites/${site.json.id}/products`, {
    products: [{ sku: "CLIP-1", name: "Producto con clip", price_cents: 15000, image_url: "", video_url: uploaded.url }],
  });
  expect(prod.status).toBe(201);
  expect(prod.json.products.length).toBe(1);
  expect(prod.json.products[0].sku).toBe("CLIP-1");
  expect(prod.json.products[0].video_url).toBe(uploaded.url);

  // 3. El clip referenciado por la ficha sirve con Range directo desde los bytes almacenados.
  const partial = await h.app(new Request(`http://t${uploaded.url}`, { headers: { range: "bytes=0-99" } }));
  expect(partial.status).toBe(206);
  expect(partial.headers.get("content-type")).toBe("video/mp4");
  expect(partial.headers.get("content-range")).toBe(`bytes 0-99/${MP4.byteLength}`);
  expect(new Uint8Array(await partial.arrayBuffer())).toEqual(MP4.subarray(0, 100));

  const full = await h.app(new Request(`http://t${uploaded.url}`));
  expect(full.status).toBe(200);
  expect(new Uint8Array(await full.arrayBuffer())).toEqual(MP4);

  // 4. Fail closed: el clip de OTRA tienda no es una referencia válida, nunca hay fallback externo.
  const other = await seedSite(h, "clipotra");
  const ghost = await other.user.call("POST", `/v1/sites/${other.site.json.id}/products`, {
    products: [{ sku: "CLIP-X", name: "Clip ajeno", price_cents: 1000, image_url: "", video_url: uploaded.url }],
  });
  expect(ghost.status).toBe(400);

  // Y un /media/med_<id>.mp4 que no existe en site_product_videos es 404 en GET.
  const missing = await h.app(new Request(`http://t${uploaded.url.replace(/med_[0-9a-z]+/, "med_0123456789abcdefghjkmnp")}.mp4`));
  expect(missing.status).toBe(404);
});

test("photo media GET gains Content-Length and Range while its pipeline stays intact", async () => {
  const h = harness();
  const { user, site } = await seedSite(h, "clipfoto");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const form = new FormData();
  form.set("file", new File([png], "pixel.png", { type: "image/png" }));
  const up = await h.app(
    new Request(`http://t/v1/sites/${site.json.id}/media`, {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: form,
    }),
  );
  expect(up.status).toBe(201);
  const uploaded = (await up.json()) as Record<string, any>;
  expect(uploaded.role).toBe("product");
  expect(uploaded.mime).toBe("image/png");

  const full = await h.app(new Request(`http://t${uploaded.url}`));
  expect(full.status).toBe(200);
  expect(full.headers.get("content-type")).toBe("image/png");
  expect(full.headers.get("content-length")).toBe(String(png.byteLength));

  const partial = await h.app(new Request(`http://t${uploaded.url}`, { headers: { range: "bytes=0-9" } }));
  expect(partial.status).toBe(206);
  expect(partial.headers.get("content-range")).toBe(`bytes 0-9/${png.byteLength}`);
  expect(partial.headers.get("content-length")).toBe("10");
});
