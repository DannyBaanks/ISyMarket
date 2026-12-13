import { describe, expect, test } from "bun:test";
import { harness } from "./helpers";
import { CATALOG_PHOTO_INPUT_BYTES, isCatalogPhotoModelLoaded } from "../src/commerce/catalog_photo_ai";

/*
 CoDIA — POST /v1/sites/:id/media/assist (enrutado a mano en server.ts).

 Contrato: Content-Type application/octet-stream, RGB crudo del canvas 320×320
 (307200 bytes exactos). Aquí sólo se prueban las compuertas que NO ejecutan el
 modelo: autorización (dueño/ajeno) y payload inválido. Ninguna prueba de este
 archivo debe cargar la sesión ONNX (isCatalogPhotoModelLoaded() === false).
*/

const BYTES = CATALOG_PHOTO_INPUT_BYTES; // 320×320×3

function assistReq(path: string, body: BodyInit, headers: Record<string, string> = {}) {
  return new Request(`http://t${path}`, {
    method: "POST",
    headers: { "content-type": "application/octet-stream", ...headers },
    body,
  });
}

describe("CoDIA: endpoint media/assist", () => {
  test("un usuario ajeno al sitio no puede analizar (404, sin cargar modelo)", async () => {
    const h = harness();
    const owner = await h.user("assistowner1");
    const provider = await owner.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "CoDIA Fotos" });
    const site = await owner.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "codia-assist-1", name: "Fotos" });
    expect(site.status).toBe(201);
    const stranger = await h.user("assiststranger1");

    const res = await h.app(
      assistReq(`/v1/sites/${site.json.id}/media/assist`, new Uint8Array(BYTES), { authorization: `Bearer ${stranger.token}` }),
    );
    const body = (await res.json()) as { error?: { code?: string } };

    // 404 (no oráculo de existencia) exactamente como uploadSiteMedia.
    expect(res.status).toBe(404);
    expect(body.error?.code).toBe("NOT_FOUND");
    expect(isCatalogPhotoModelLoaded()).toBe(false);
  });

  test("sin token no se lee el cuerpo ni se toca el modelo (401)", async () => {
    const h = harness();
    const res = await h.app(assistReq(`/v1/sites/sit_${"0".repeat(26)}/media/assist`, new Uint8Array(BYTES)));
    const body = (await res.json()) as { error?: { code?: string } };
    expect(res.status).toBe(401);
    expect(body.error?.code).toBe("UNAUTHENTICATED");
    expect(isCatalogPhotoModelLoaded()).toBe(false);
  });

  test("payload inválido: error claro y recuperable sin ejecutar el modelo", async () => {
    const h = harness();
    const owner = await h.user("assistowner2");
    const provider = await owner.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "CoDIA Fotos 2" });
    const site = await owner.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "codia-assist-2", name: "Fotos 2" });
    expect(site.status).toBe(201);
    const path = `/v1/sites/${site.json.id}/media/assist`;
    const auth = { authorization: `Bearer ${owner.token}` };

    // Content-Type equivocado (JSON): 400 antes de leer el cuerpo.
    const wrongCt = await h.app(assistReq(path, new Uint8Array(BYTES), { ...auth, "content-type": "application/json" }));
    const wrongCtBody = (await wrongCt.json()) as { error?: { code?: string; message?: string } };
    expect(wrongCt.status).toBe(400);
    expect(wrongCtBody.error?.code).toBe("INVALID_REQUEST");
    expect(wrongCtBody.error?.message).toContain("application/octet-stream");

    // Cuerpo corto: 400 con el número exacto de bytes esperados.
    const short = await h.app(assistReq(path, new Uint8Array(BYTES - 1), auth));
    const shortBody = (await short.json()) as { error?: { code?: string; message?: string } };
    expect(short.status).toBe(400);
    expect(shortBody.error?.code).toBe("INVALID_REQUEST");
    expect(shortBody.error?.message).toContain(String(BYTES));

    // Cuerpo de más: 413 en la compuerta de lectura (BODY_TOO_LARGE), nunca el modelo.
    const over = await h.app(assistReq(path, new Uint8Array(BYTES + 1), auth));
    const overBody = (await over.json()) as { error?: { code?: string } };
    expect(over.status).toBe(413);
    expect(overBody.error?.code).toBe("BODY_TOO_LARGE");

    // Ningún payload inválido cargó la sesión del modelo.
    expect(isCatalogPhotoModelLoaded()).toBe(false);
  });
});
