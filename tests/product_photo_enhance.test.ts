// Verificación acotada de las acciones de mejora de CoDIA (src/web/product_photo_enhance.js):
// sólo la lógica pura (sin DOM), como en product_photo_assist.test.ts. Los pasos de canvas
// corren en el navegador y se integran en app.js; aquí se prueban las matemáticas:
// niveles conservadores, nitidez consciente del alfa (sin halos) y plan de sombra.

import { describe, expect, test } from "bun:test";
import {
  ENHANCE_WORK_MAX,
  LEVELS_HIGH_Q,
  LEVELS_LOW_Q,
  applyLutInPlace,
  boxBlurPremultiplied,
  buildLevelsLut,
  computeLumaStats,
  hasTransparency,
  histogramPercentile,
  planLevelsCorrection,
  planSharpen,
  planStudioShadow,
  planWorkingSize,
  sharpenImageData,
} from "../src/web/product_photo_enhance.js";

type Img = { width: number; height: number; data: Uint8ClampedArray };

function px(w: number, h: number, fill: [number, number, number, number]): Img {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(fill, i * 4);
  return { width: w, height: h, data };
}

describe("product_photo_enhance: tamaño de trabajo", () => {
  test("planWorkingSize no re-escala fotos chicas y tapa el lado mayor en 1440", () => {
    expect(planWorkingSize(800, 600)).toEqual({ width: 800, height: 600, scaled: false });
    expect(planWorkingSize(1440, 1440)).toEqual({ width: 1440, height: 1440, scaled: false });
    expect(planWorkingSize(2880, 1620)).toEqual({ width: 1440, height: 810, scaled: true });
    expect(planWorkingSize(1000, 3000)).toEqual({ width: 480, height: 1440, scaled: true });
    expect(ENHANCE_WORK_MAX).toBe(1440);
  });

  test("planWorkingSize tolera maxSide propio y entradas inválidas sin reventar", () => {
    expect(planWorkingSize(2000, 1000, 500)).toEqual({ width: 500, height: 250, scaled: true });
    expect(planWorkingSize(2000, 1000, 0)).toEqual({ width: 1440, height: 720, scaled: true }); // 0 = tope por omisión
    expect(planWorkingSize(0, 0)).toEqual({ width: 1, height: 1, scaled: false }); // sin foto: 1×1, no NaN
  });
});

describe("product_photo_enhance: estadística de luma", () => {
  test("histogramPercentile: cuantil exacto, clamps y vacío", () => {
    const hist = new Float64Array(256);
    hist[0] = 1;
    hist[1] = 1;
    hist[10] = 1;
    expect(histogramPercentile(hist, 3, 0)).toBe(0);
    expect(histogramPercentile(hist, 3, 0.5)).toBe(1); // acc 2 ≥ 1.5 en v=1
    expect(histogramPercentile(hist, 3, 1)).toBe(10);
    expect(histogramPercentile(hist, 3, -5)).toBe(0); // clamped
    expect(histogramPercentile(hist, 0, 0.5)).toBe(0); // sin píxeles
    expect(histogramPercentile(null, 0, 0.5)).toBe(0);
  });

  test("computeLumaStats: gris uniforme y ponderación por alfa", () => {
    const gray = computeLumaStats(px(4, 4, [128, 128, 128, 255]));
    expect(gray.total).toBe(16);
    expect(gray.mean).toBeCloseTo(128, 6);
    expect(gray.pLow).toBe(128);
    expect(gray.pHigh).toBe(128);
    // El píxel transparente no pesa: la media sigue siendo la del sujeto.
    const half = px(2, 1, [255, 255, 255, 255]);
    half.data.set([255, 255, 255, 0], 4);
    const s = computeLumaStats(half);
    expect(s.total).toBe(1);
    expect(s.mean).toBe(255); // el negro transparente NO arrastra la media
    expect(computeLumaStats({ width: 0, height: 0, data: new Uint8ClampedArray(0) }).total).toBe(0);
  });

  test("computeLumaStats: gradiente 0–255 da percentiles en los extremos sanos", () => {
    const grad = px(256, 1, [0, 0, 0, 255]);
    for (let v = 0; v < 256; v++) {
      const j = v * 4;
      grad.data[j] = v;
      grad.data[j + 1] = v;
      grad.data[j + 2] = v;
    }
    const s = computeLumaStats(grad);
    expect(LEVELS_LOW_Q).toBe(0.005);
    expect(LEVELS_HIGH_Q).toBe(0.995);
    expect(s.pLow).toBe(1);
    expect(s.pHigh).toBe(254);
  });
});

describe("product_photo_enhance: niveles conservadores", () => {
  test("planLevelsCorrection: null cuando la foto ya está bien, plan cuando hay velo", () => {
    expect(planLevelsCorrection(null)).toBeNull();
    expect(planLevelsCorrection({ total: 0, mean: 0, pLow: 0, pHigh: 0 })).toBeNull(); // nada visible
    expect(planLevelsCorrection({ total: 16, mean: 0, pLow: 0, pHigh: 255 })).toBeNull(); // rango sano
    expect(planLevelsCorrection({ total: 16, mean: 0, pLow: 10, pHigh: 250 })).toBeNull(); // suficiente
    expect(planLevelsCorrection({ total: 16, mean: 128, pLow: 128, pHigh: 128 })).toBeNull(); // plano: amplificar = ruido
    expect(planLevelsCorrection({ total: 16, mean: 0, pLow: 100, pHigh: 108 })).toBeNull(); // rango < 12 niveles
  });

  test("planLevelsCorrection: corre la mitad de la sombra y el 40 % de la luz faltante", () => {
    // Sombras turbias + luces lavadas: 40 → 20 (mitad), 200 → 222 (40 % de lo que faltaba).
    expect(planLevelsCorrection({ total: 16, mean: 0, pLow: 40, pHigh: 200 })).toEqual({
      inLow: 40,
      inHigh: 200,
      outLow: 20,
      outHigh: 222,
    });
    // Sólo sombras: las luces ya llegan a 255.
    expect(planLevelsCorrection({ total: 16, mean: 0, pLow: 30, pHigh: 255 })).toEqual({
      inLow: 30,
      inHigh: 255,
      outLow: 15,
      outHigh: 255,
    });
    // Sólo luces, y el piso de 208 manda (no se fuerza más allá de lo conservador).
    expect(planLevelsCorrection({ total: 16, mean: 0, pLow: 30, pHigh: 170 })).toEqual({
      inLow: 30,
      inHigh: 170,
      outLow: 15,
      outHigh: 208, // 170 + 40 % de 85 = 204 < piso 208: el piso protege
    });
  });

  test("buildLevelsLut: identidad sin plan; con plan, mapea extremos y es monótona", () => {
    const id = buildLevelsLut(null);
    for (let v = 0; v < 256; v++) expect(id[v]).toBe(v);
    const lut = buildLevelsLut({ inLow: 40, inHigh: 200, outLow: 20, outHigh: 222 });
    expect(lut[0]).toBe(20); // por debajo de inLow: se satura contra outLow
    expect(lut[40]).toBe(20);
    expect(lut[120]).toBe(121); // el punto medio cae en el medio
    expect(lut[200]).toBe(222);
    expect(lut[255]).toBe(222); // por encima de inHigh: outHigh
    for (let v = 1; v < 256; v++) expect(lut[v]! >= lut[v - 1]!).toBe(true); // monótona, sin banding raro
  });

  test("applyLutInPlace: toca RGB, respeta alfa y exige LUT de 256", () => {
    const img = px(2, 1, [10, 20, 30, 255]);
    img.data.set([200, 210, 220, 128], 4);
    const lut = buildLevelsLut({ inLow: 40, inHigh: 200, outLow: 20, outHigh: 222 });
    applyLutInPlace(img, lut);
    expect(Array.from(img.data)).toEqual([20, 20, 20, 255, 222, 222, 222, 128]);
    // LUT malformada o null: no-op (la foto queda como estaba).
    applyLutInPlace(img, null);
    applyLutInPlace(img, new Uint8Array(255));
    expect(Array.from(img.data)).toEqual([20, 20, 20, 255, 222, 222, 222, 128]);
  });
});

describe("product_photo_enhance: blur premultiplicado", () => {
  test("boxBlurPremultiplied: foto uniforme queda exactamente igual", () => {
    const flat = px(4, 4, [100, 150, 200, 255]);
    const out = boxBlurPremultiplied(flat, 1, 2);
    expect(Array.from(out)).toEqual(Array.from(flat.data));
  });

  test("boxBlurPremultiplied: impulso de un píxel se reparte sin teñir de negro", () => {
    // Sujeto rojo de 1 px sobre transparencia: el blur premultiplicado conserva el
    // COLOR del píxel (des-premultiplicado), sólo diluye su alfa. Sin premultiplicar,
    // el negro transparente arrastraría el rojo hacia negro.
    const imp = px(3, 3, [0, 0, 0, 0]);
    imp.data.set([255, 0, 0, 255], 16); // centro
    const out = boxBlurPremultiplied(imp, 1, 1);
    for (let i = 0; i < 9; i++) {
      const j = i * 4;
      expect(out[j + 3]).toBe(28); // 255/9: la silueta se difumina…
      expect(out[j]).toBe(255); // …pero el color sigue siendo el del píxel original
      expect(out[j + 1]).toBe(0);
      expect(out[j + 2]).toBe(0);
    }
  });

  test("boxBlurPremultiplied: radio inválido devuelve copia sin tocar", () => {
    const img = px(2, 2, [10, 20, 30, 255]);
    const out = boxBlurPremultiplied(img, 0, 2);
    expect(out).not.toBe(img.data); // es copia
    expect(Array.from(out)).toEqual(Array.from(img.data));
  });
});

describe("product_photo_enhance: nitidez consciente del alfa", () => {
  test("planSharpen: moderada, radio según tamaño", () => {
    expect(planSharpen(1440, 900)).toEqual({ amount: 0.55, radius: 2, passes: 2 });
    expect(planSharpen(800, 600)).toEqual({ amount: 0.55, radius: 1, passes: 2 });
  });

  test("sharpenImageData: borde de paso gana contraste, interior intacto", () => {
    // Mitad gris 40 / mitad gris 200: el unsharp acentúa el borde QUE YA EXISTE.
    const edge = px(16, 16, [40, 40, 40, 255]);
    for (let y = 0; y < 16; y++) for (let x = 8; x < 16; x++) {
      const j = (y * 16 + x) * 4;
      edge.data[j] = 200;
      edge.data[j + 1] = 200;
      edge.data[j + 2] = 200;
    }
    const out = sharpenImageData(edge, { amount: 0.55, radius: 1, passes: 1 });
    const at = (x: number, y: number) => out[((y * 16 + x) * 4)] ?? 0;
    expect(at(3, 8)).toBe(40); // interior: nada que hacer
    expect(at(12, 8)).toBe(200);
    expect(at(7, 8)).toBe(11); // lado oscuro del borde: baja
    expect(at(8, 8)).toBe(229); // lado claro del borde: sube
  });

  test("sharpenImageData: píxeles transparentes y semitransparentes quedan intactos", () => {
    const img = px(16, 16, [40, 40, 40, 255]);
    img.data.set([66, 77, 88, 0], 0); // (0,0): transparente con restos de color
    img.data.set([90, 90, 90, 200], (2 * 16 + 2) * 4); // (2,2): semitransparente (borde de un recorte)
    const out = sharpenImageData(img, { amount: 0.55, radius: 1, passes: 1 });
    expect(Array.from(out.subarray(0, 4))).toEqual([66, 77, 88, 0]); // ni se limpia ni se afila
    expect(Array.from(out.subarray((2 * 16 + 2) * 4, (2 * 16 + 2) * 4 + 4))).toEqual([90, 90, 90, 200]);
  });

  test("sharpenImageData: vecino transparente no genera halo (premultiplicado)", () => {
    // Píxel opaco junto a uno transparente: sin premultiplicar, el «color» difuminado
    // se oscurecería y el unsharp aclararía el píxel (halo). Con premultiplicado,
    // el suave des-premultiplicado es exactamente su color → delta 0.
    const img = px(16, 16, [40, 40, 40, 255]);
    img.data.set([0, 0, 0, 0], 0); // (0,0) transparente
    const out = sharpenImageData(img, { amount: 0.55, radius: 1, passes: 1 });
    const j = (1 * 16 + 0) * 4; // (0,1): opaco, vecino del transparente
    expect(out[j]).toBe(40); // sin halo: el unsharp no «descubre» un borde falso
  });

  test("sharpenImageData: foto plana, amount 0 y lienzo diminuto → copia exacta", () => {
    const flat = px(16, 16, [100, 100, 100, 255]);
    const outs = sharpenImageData(flat, { amount: 0.55, radius: 1, passes: 2 });
    expect(Array.from(outs)).toEqual(Array.from(flat.data)); // constante: soft == orig, delta 0
    const zero = sharpenImageData(flat, { amount: 0, radius: 1, passes: 1 });
    expect(Array.from(zero)).toEqual(Array.from(flat.data));
    const tiny = px(6, 6, [100, 100, 100, 255]);
    tiny.data.set([250, 250, 250, 255], (2 * 6 + 2) * 4);
    const guard = sharpenImageData(tiny, { amount: 0.55, radius: 1, passes: 1 });
    expect(Array.from(guard)).toEqual(Array.from(tiny.data)); // no hay dónde difuminar: no se toca
  });
});

describe("product_photo_enhance: transparencia y sombra de estudio", () => {
  test("hasTransparency: detecta alfa < 250 y respeta el muestreo", () => {
    expect(hasTransparency(px(16, 16, [1, 2, 3, 255]))).toBe(false);
    expect(hasTransparency({ width: 0, height: 0, data: new Uint8ClampedArray(0) })).toBe(false);
    const semi = px(300, 300, [1, 2, 3, 255]); // 90 000 px > muestreo: paso 2
    semi.data.set([1, 2, 3, 249], (5 * 300 + 6) * 4); // índice global PAR: cae en el muestreo
    expect(hasTransparency(semi)).toBe(true);
    const brink = px(16, 16, [1, 2, 3, 255]);
    brink.data.set([1, 2, 3, 250], 4); // 250 = todavía "opaco" para el horneado
    expect(hasTransparency(brink)).toBe(false);
  });

  test("planStudioShadow: geometría proporcional y con topes", () => {
    // 1200 px de lado: blur ≈ 14, caída ≈ 17 (los valores del bake real).
    expect(planStudioShadow(1200, 1200)).toEqual({ blurPx: 14, downscale: 14, offsetY: 17, opacity: 0.22 });
    // Foto chica: mínimo de blur y la sombra pegada al sujeto.
    expect(planStudioShadow(100, 100)).toEqual({ blurPx: 4, downscale: 4, offsetY: 3, opacity: 0.22 });
    // No cuadrada: manda el lado MENOR.
    expect(planStudioShadow(4000, 1000)).toEqual({ blurPx: 12, downscale: 12, offsetY: 14, opacity: 0.22 });
    // Gigante: tope de 30 px de blur.
    expect(planStudioShadow(5000, 5000).blurPx).toBe(30);
  });
});
