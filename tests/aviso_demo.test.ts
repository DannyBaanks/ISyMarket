// Pruebas focalizadas del aviso de privacidad de la DEMOSTRACIÓN (aviso_demo.js),
// del modo demo en avisos.js y de la inyección en el build de GitHub Pages.
// El aviso de operaciones reales (privacidad.html) no se toca: tests/privacidad.test.ts
// sigue exigiéndolo íntegro (Pey, proveedor de IA).
import { describe, expect, test } from "bun:test";
import {
  DEMO_FOOTER_PAGES,
  DEMO_FOOTER_SERVER,
  DEMO_GUIDE,
  DEMO_DOMICILIO,
  DEMO_CORREO,
  DEMO_NOTICE_DATE,
  DEMO_RESPONSABLE,
  demoInfoRows,
  demoNoticeBlocks,
  demoNoticeText,
  mountPagesDemoNotice,
} from "../src/web/aviso_demo.js";
import { CONSENT_VERSION, isDemoMode } from "../src/web/avisos.js";
import { applyPagesDemoNotice } from "../scripts/aviso_demo_pages";

const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("textos oficiales de la demo", () => {
  test("texto guía exacto (regla 16.3/16.4: datos ficticios)", () => {
    expect(DEMO_GUIDE).toBe("Esta es una demostración. Las compras y los pagos son simulados. Usa datos ficticios. No ingreses datos personales, teléfonos ni cuentas bancarias de otras personas.");
  });

  test("pie de independencia exacto para la demo estática de Pages", () => {
    expect(DEMO_FOOTER_PAGES).toBe("ISyMarket es un proyecto independiente. No tiene afiliación oficial con Pey ni con Banxico. En esta demostración no se realizan cobros, no se custodian fondos ni se guardan datos bancarios reales.");
    // Con servidor que puede pedir CLABE no se promete que no se guarden datos bancarios.
    expect(DEMO_FOOTER_SERVER).not.toContain("datos bancarios reales");
  });

  test("responsable existente de /privacidad, sin domicilios inventados", () => {
    expect(DEMO_RESPONSABLE).toBe("Jose Daniel Mercado Reyes, integrante del equipo que desarrolla ISyMarket");
    expect(DEMO_DOMICILIO).toBe("Nezahualcoyotl, Estado de México");
    expect(DEMO_CORREO).toBe("isymarket.mx@gmail.com");
  });

  test("la versión de aceptación sube para volver a mostrar el aviso una vez", () => {
    expect(CONSENT_VERSION).toBe("2026-12-12");
  });
});

describe("tarjeta inicial simplificada (demoInfoRows)", () => {
  test("demo en el navegador (Pages): almacenamiento local, sin atribuir al backend", () => {
    const rows = demoInfoRows({ browser_demo: true });
    const joined = rows.map((r) => r.t + ": " + r.x).join("\n");
    const first = rows[0]!;
    expect(first.x).toContain(DEMO_RESPONSABLE);
    expect(first.x).toContain(DEMO_DOMICILIO);
    expect(first.x).toContain(DEMO_CORREO);
    expect(joined).toContain("almacenamiento local de tu navegador");
    expect(joined).toContain("GitHub Pages");
    expect(joined).not.toContain("base de datos de este servidor");
    expect(joined).toContain("El dictado usa el reconocimiento de tu navegador");
    expect(joined).toContain("revocar el permiso");
  });

  test("demo con servidor (fixture/off): atribuye al backend lo que el backend guarda", () => {
    const rows = demoInfoRows({ browser_demo: false, payments_mode: "fixture" });
    const joined = rows.map((r) => r.t + ": " + r.x).join("\n");
    expect(joined).toContain("base de datos de este servidor");
    expect(joined).not.toContain("almacenamiento local de tu navegador");
    expect(joined).toContain("hash");
  });
});

describe("aviso integral de la demo (demoNoticeBlocks)", () => {
  const pagesText = demoNoticeText(demoNoticeBlocks({ browser_demo: true }));

  test("estructura completa en español sencillo, con fecha y ARCO con procedimiento", () => {
    expect(pagesText).toContain("Aviso de privacidad (demostración)");
    expect(pagesText).toContain("Última actualización: " + DEMO_NOTICE_DATE);
    for (const s of ["1. Quién es responsable de tus datos", "2. Dónde se guardan tus datos", "3. Qué otros datos se usan", "4. Para qué usamos los datos", "5. Cuánto tiempo los guardamos", "6. Cómo limitar su uso y retirar tu consentimiento", "7. Tus derechos (ARCO) y cómo ejercerlos", "8. Cambios a este aviso", "9. Aviso para operaciones reales"]) {
      expect(pagesText).toContain(s);
    }
    expect(pagesText).toContain("20 días hábiles");
    expect(pagesText).toContain("15 días hábiles siguientes");
    expect(pagesText).toContain(DEMO_GUIDE);
    expect(pagesText).toContain("sessionStorage");
    expect(pagesText).toContain("localStorage");
  });

  test("sin cláusulas de producción: nada de «En corto», CoDi ni Pey como procesador", () => {
    expect(pagesText).not.toContain("En corto");
    expect(pagesText).not.toContain("CoDi");
    expect(pagesText).not.toContain("respaldo");
    expect(pagesText).not.toContain("integradora de pagos");
    // Pey y Banxico aparecen una sola vez: en el pie de independencia exacto.
    expect(count(pagesText, "Pey")).toBe(1);
    expect(count(pagesText, "Banxico")).toBe(1);
    expect(pagesText.endsWith(DEMO_FOOTER_PAGES)).toBe(true);
  });

  test("con realHref enlaza el aviso de operaciones reales; sin él, no inventa destino", () => {
    const linksOf = (blocks: ReturnType<typeof demoNoticeBlocks>) =>
      blocks.flatMap((b) => [...(b.parts || [])]).filter((p): p is { a: string; text: string } => typeof p === "object" && "a" in p);
    const withHref = demoNoticeBlocks({ browser_demo: true }, "./privacidad.html?real=1");
    expect(linksOf(withHref).map((l) => l.a)).toEqual(["mailto:" + DEMO_CORREO, "./privacidad.html?real=1"]);
    expect(demoNoticeText(withHref)).toContain("Abrir el aviso para operaciones reales");
    expect(linksOf(demoNoticeBlocks({ browser_demo: true })).map((l) => l.a)).toEqual(["mailto:" + DEMO_CORREO]);
  });

  test("demo con servidor: declara la CLABE que sí se guarda y no promete lo contrario", () => {
    const serverText = demoNoticeText(demoNoticeBlocks({ browser_demo: false, payments_mode: "fixture" }));
    expect(serverText).toContain("últimos 4 dígitos de la CLABE");
    expect(serverText.endsWith(DEMO_FOOTER_SERVER)).toBe(true);
    expect(serverText).not.toContain("no se guardan datos bancarios reales");
    expect(serverText).not.toContain("GitHub Pages");
  });

  test("IA externa sólo se menciona si hay proveedor configurado de verdad", () => {
    const local = demoNoticeText(demoNoticeBlocks({ browser_demo: false, payments_mode: "fixture", ai_editor: { configured: false, provider: "local-parser" } }));
    expect(local).not.toContain("puede procesarse fuera de tu navegador");
    const ext = demoNoticeText(demoNoticeBlocks({ browser_demo: false, payments_mode: "fixture", ai_editor: { configured: true, provider: "x", model: "y" } }));
    expect(ext).toContain("puede procesarse fuera de tu navegador");
  });

  test("demo estática de Pages: sin analítica, video ni IA externa activa", () => {
    expect(pagesText).toContain("no tiene medición ni analítica, no reproduce video");
  });
});

describe("modo demo en avisos.js", () => {
  test("sólo es demo lo confirmado por /v1/config: fixture/off o browser_demo", () => {
    expect(isDemoMode("fixture")).toBe(true);
    expect(isDemoMode("off")).toBe(true);
    expect(isDemoMode({ payments_mode: "fixture" })).toBe(true);
    expect(isDemoMode({ payments_mode: "off" })).toBe(true);
    expect(isDemoMode({ browser_demo: true })).toBe(true);
    expect(isDemoMode({ payments_mode: "live" })).toBe(false);
    expect(isDemoMode({ payments_mode: "live", browser_demo: true })).toBe(false);
    expect(isDemoMode(null)).toBe(false);
    expect(isDemoMode(undefined)).toBe(false);
    expect(isDemoMode("desconocido")).toBe(false);
    expect(isDemoMode({})).toBe(false);
  });
});

describe("GitHub Pages (aviso_demo_pages)", () => {
  const productionHtml = `<!doctype html><html><head><title>Aviso de privacidad</title></head><body><main class="pv-main"><h1>Aviso de privacidad</h1><p>1. Quién es responsable…</p></main></body></html>`;

  test("inyecta el módulo de la demo antes de </body>, sin tocar el aviso real", () => {
    const out = applyPagesDemoNotice(productionHtml);
    expect(out).toContain('<script type="module">import { mountPagesDemoNotice } from "./aviso_demo.js"');
    expect(out).toContain("mountPagesDemoNotice();");
    expect(out).toContain("<h1>Aviso de privacidad</h1>");
    expect(out.indexOf("mountPagesDemoNotice();")).toBeLessThan(out.indexOf("</body>"));
  });

  test("idempotente: no inyecta dos veces", () => {
    const once = applyPagesDemoNotice(productionHtml);
    expect(applyPagesDemoNotice(once)).toBe(once);
  });

  test("sin </body> no rompe el documento", () => {
    expect(applyPagesDemoNotice("<p>hola</p>")).toBe("<p>hola</p>");
  });

  test("sin DOM (Bun), mountPagesDemoNotice no toca nada y devuelve false", () => {
    expect(mountPagesDemoNotice()).toBe(false);
  });
});
