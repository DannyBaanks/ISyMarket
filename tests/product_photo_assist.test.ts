// Verificación acotada del ayudante de CoDIA (src/web/product_photo_assist.js):
// sólo la lógica pura (sin DOM), tal como product_photo.js se probó «en Bun».
// Los pasos de canvas del módulo corren en el navegador y se integran en la ficha
// después (app.js); aquí no se prueba la llamada de red real.

import { describe, expect, test } from "bun:test";
import {
  ASSIST_MARGIN,
  ASSIST_SIZE,
  assistFallback,
  decodeBase64Bytes,
  imageDataToRgbBytes,
  maskCoverage,
  maskSubjectBounds,
  maskToSingleChannel,
  normalizeAssistBounds,
  planAssistFromResponse,
  scaleBox,
  suggestPhotoFrame,
} from "../src/web/product_photo_assist.js";

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x1000) s += String.fromCharCode(...bytes.subarray(i, i + 0x1000));
  return btoa(s);
}

function flatMask(size: number, fill = 0): Uint8Array {
  return new Uint8Array(size * size).fill(fill);
}

function withBlock(size: number, x: number, y: number, w: number, h: number, fill = 255): Uint8Array {
  const m = flatMask(size);
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) m[yy * size + xx] = fill;
  return m;
}

describe("product_photo_assist: base64 y máscara", () => {
  test("decodeBase64Bytes ida y vuelta, y rechaza basura", () => {
    const decoded = decodeBase64Bytes(b64(new Uint8Array([0, 1, 2, 250, 255, 7])));
    expect(Array.from(decoded ?? [])).toEqual([0, 1, 2, 250, 255, 7]);
    expect(decodeBase64Bytes("!!!")).toBeNull();
    expect(decodeBase64Bytes("abc")).toBeNull(); // largo no múltiplo de 4
    expect(decodeBase64Bytes("")).toBeNull();
    expect(decodeBase64Bytes(null)).toBeNull();
  });

  test("maskToSingleChannel acepta 1/3/4 bytes por píxel y valida el largo", () => {
    const size = 4; // 16 píxeles
    expect(Array.from(maskToSingleChannel(new Uint8Array(size * size).fill(9), size) ?? [])).toHaveLength(size * size);
    const rgbMask = new Uint8Array(size * size * 3);
    for (let i = 0; i < size * size; i++) {
      rgbMask[i * 3] = i;
      rgbMask[i * 3 + 1] = 200;
      rgbMask[i * 3 + 2] = 30;
    }
    const single = maskToSingleChannel(rgbMask, size);
    expect(single?.[0]).toBe(0);
    expect(single?.[15]).toBe(15); // se queda con el primer canal
    const rgbaMask = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) rgbaMask[i * 4] = 7 * i;
    expect(maskToSingleChannel(rgbaMask, size)?.[10]).toBe(70);
    expect(maskToSingleChannel(new Uint8Array(5), size)).toBeNull();
    expect(maskToSingleChannel(null, size)).toBeNull();
  });

  test("maskSubjectBounds: caja exacta, umbral y mínimo de píxeles", () => {
    expect(maskSubjectBounds(flatMask(320), 320)).toBeNull();
    expect(maskSubjectBounds(withBlock(320, 5, 5, 3, 3), 320)).toBeNull(); // 9 px < mínimo
    expect(maskSubjectBounds(withBlock(320, 10, 20, 30, 40), 320)).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    expect(maskSubjectBounds(withBlock(320, 0, 0, 20, 20, 100), 320)).toBeNull(); // bajo el umbral
    expect(maskSubjectBounds(withBlock(320, 0, 0, 20, 20, 200), 320)).toEqual({ x: 0, y: 0, w: 20, h: 20 });
  });

  test("maskCoverage cuenta la fracción de sujeto", () => {
    expect(maskCoverage(flatMask(320))).toBe(0);
    expect(maskCoverage(withBlock(320, 16, 16, 24, 24))).toBeCloseTo(576 / (320 * 320), 8);
  });
});

describe("product_photo_assist: bounds y encuadre", () => {
  test("normalizeAssistBounds: píxeles, fracciones 0–1, clamp e inválidos", () => {
    expect(normalizeAssistBounds({ x: 8.4, y: 9.6, w: 100, h: 50 }, 320)).toEqual({ x: 8, y: 10, w: 100, h: 50 });
    expect(normalizeAssistBounds({ x: 0.1, y: 0.2, w: 0.5, h: 0.5 }, 320)).toEqual({ x: 32, y: 64, w: 160, h: 160 }); // fracciones
    expect(normalizeAssistBounds({ x: -10, y: 0, w: 400, h: 20 }, 320)).toEqual({ x: 0, y: 0, w: 320, h: 20 }); // clamp al lienzo
    expect(normalizeAssistBounds({ x: 0, y: 0, w: -1, h: 5 }, 320)).toBeNull();
    expect(normalizeAssistBounds({ x: "a", y: 0, w: 5, h: 5 }, 320)).toBeNull();
    expect(normalizeAssistBounds(null, 320)).toBeNull();
  });

  test("scaleBox des-estira el cuadro asistido eje por eje", () => {
    expect(scaleBox({ x: 32, y: 64, w: 160, h: 160 }, 320, 320, 3000, 2000)).toEqual({ x: 300, y: 400, w: 1500, h: 1000 });
  });

  test("suggestPhotoFrame sigue la convención de product_photo (zoom 1–2.5, x/y %)", () => {
    const k = 1 - 2 * (ASSIST_MARGIN ?? 0.08); // 0.84 con el margen por omisión
    // Sujeto pequeño y centrado: el zoom ideal se topa en 2.5×.
    const small = suggestPhotoFrame(3000, 3000, { x: 1200, y: 1200, w: 600, h: 600 });
    expect(small.frame.zoom).toBe(2.5);
    expect(small.frame.x).toBeCloseTo(50, 6);
    expect(small.capped).toBe(true);
    expect(small.fitsFully).toBe(true);
    expect(small.snapped).toBe(false);
    // Sujeto descentrado: el centro del sujeto cae en el centro del lienzo.
    const off = suggestPhotoFrame(3000, 3000, { x: 1200, y: 300, w: 600, h: 600 });
    expect(off.frame.zoom).toBe(2.5);
    expect(off.frame.x).toBeCloseTo(50, 6);
    expect(off.frame.y).toBeCloseTo(20, 6);
    // Sujeto grande que sí cabe con margen: zoom fraccionario 1–2.5.
    const fits = suggestPhotoFrame(3000, 3000, { x: 300, y: 300, w: 1800, h: 1800 });
    expect(fits.frame.zoom).toBeCloseTo((k * 3000) / 1800, 6);
    expect(fits.frame.x).toBeCloseTo(40, 6);
    expect(fits.fitsFully).toBe(true);
    expect(fits.capped).toBe(false);
    expect(fits.snapped).toBe(false);
    // Sujeto más grande que el encuadre: zoom mínimo 1, centrado, reportado.
    const huge = suggestPhotoFrame(3000, 3000, { x: 0, y: 0, w: 3000, h: 2000 });
    expect(huge.frame.zoom).toBe(1);
    expect(huge.frame.x).toBeCloseTo(50, 6);
    expect(huge.frame.y).toBeCloseTo(33.3333, 3);
    expect(huge.fitsFully).toBe(false);
    // Ya bien encuadrado: se ajusta al encuadre por omisión (snapped).
    const edge = k * 3000; // raw = 1 exacto
    const snapped = suggestPhotoFrame(3000, 3000, { x: (3000 - edge) / 2, y: (3000 - edge) / 2, w: edge, h: edge });
    expect(snapped.snapped).toBe(true);
    expect(snapped.frame).toEqual({ zoom: 1, x: 50, y: 50 });
  });
});

describe("product_photo_assist: plan de la respuesta del servidor", () => {
  const info = { sourceW: 3000, sourceH: 2000 };

  test("respuesta completa: máscara válida + bounds → encuadre y cajas normalizadas", () => {
    const json = { mask_base64: b64(withBlock(ASSIST_SIZE, 16, 16, 24, 24)), bounds: { x: 100, y: 120, w: 60, h: 40 } };
    const r = planAssistFromResponse(json, info);
    expect(r.detected).toBe(true);
    expect(r.mask?.data.length).toBe(ASSIST_SIZE * ASSIST_SIZE);
    expect(r.boundsAssist).toEqual({ x: 100, y: 120, w: 60, h: 40 });
    expect(r.boundsSource).toEqual({ x: 937.5, y: 750, w: 562.5, h: 250 });
    expect(r.bounds).toEqual({ x: 0.3125, y: 0.375, w: 0.1875, h: 0.125 }); // fracciones 0–1
    expect(r.frame.zoom).toBe(2.5); // sujeto pequeño: tope de zoom
    expect(r.frame.x).toBeCloseTo(40.625, 4);
    expect(r.frame.y).toBeCloseTo(43.75, 4);
    expect(r.coverage).toBeCloseTo(576 / (ASSIST_SIZE * ASSIST_SIZE), 8);
    expect(r.note).toContain("zoom máximo");
  });

  test("bounds tal cual el servidor real (fracciones [0..1]) dan el mismo plan que en px", () => {
    const json = {
      mask_base64: b64(withBlock(ASSIST_SIZE, 16, 16, 24, 24)),
      bounds: { x: 0.3125, y: 0.375, w: 0.1875, h: 0.125 }, // CatalogPhotoBounds normalizados
    };
    const fraction = planAssistFromResponse(json, info);
    const pixel = planAssistFromResponse(
      { mask_base64: json.mask_base64, bounds: { x: 100, y: 120, w: 60, h: 40 } },
      info,
    );
    expect(fraction.boundsAssist).toEqual(pixel.boundsAssist);
    expect(fraction.frame).toEqual(pixel.frame);
    expect(fraction.detected).toBe(true);
  });

  test("bounds null: la caja se deriva de la máscara", () => {
    const json = { mask_base64: b64(withBlock(ASSIST_SIZE, 10, 10, 20, 20)), bounds: null };
    const r = planAssistFromResponse(json, info);
    expect(r.detected).toBe(true);
    expect(r.boundsAssist).toEqual({ x: 10, y: 10, w: 20, h: 20 });
    expect(r.bounds?.x).toBeCloseTo(10 / 320, 8);
  });

  test("sin sujeto: fallback útil, no error", () => {
    const r = planAssistFromResponse({ mask_base64: b64(flatMask(ASSIST_SIZE)), bounds: null }, info);
    expect(r.detected).toBe(false);
    expect(r.frame).toEqual({ zoom: 1, x: 50, y: 50 });
    expect(r.bounds).toBeNull();
    expect(r.mask).toBeNull(); // el fallback no lleva máscara: no recortes sin sujeto
    expect(r.note).toContain("sujeto");
    const empty = planAssistFromResponse({ mask_base64: null, bounds: null }, info);
    expect(empty.detected).toBe(false);
    expect(empty.mask).toBeNull();
  });

  test("máscara inválida con bounds válidos: la máscara se descarta, el encuadre se sugiere", () => {
    const json = { mask_base64: b64(new Uint8Array(17)), bounds: { x: 100, y: 120, w: 60, h: 40 } };
    const r = planAssistFromResponse(json, info);
    expect(r.detected).toBe(true);
    expect(r.mask).toBeNull();
    expect(r.coverage).toBe(0);
    expect(r.note).toContain("descartó");
  });

  test("respuesta sin objeto lanza", () => {
    expect(() => planAssistFromResponse("no", info)).toThrow();
    expect(() => planAssistFromResponse(null, info)).toThrow();
  });

  test("assistFallback: encuadre por omisión y nota propia", () => {
    const f = assistFallback();
    expect(f.detected).toBe(false);
    expect(f.frame).toEqual({ zoom: 1, x: 50, y: 50 });
    expect(f.coverage).toBe(0);
    expect(assistFallback("Nota mía").note).toBe("Nota mía");
  });
});

describe("product_photo_assist: octet-stream RGB", () => {
  test("imageDataToRgbBytes tira el alfa y ordena R,G,B por píxel", () => {
    const data = imageDataToRgbBytes({ width: 2, height: 1, data: new Uint8ClampedArray([255, 0, 0, 128, 0, 255, 0, 0]) });
    expect(Array.from(data)).toEqual([255, 0, 0, 0, 255, 0]);
  });
});
