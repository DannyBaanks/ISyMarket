// ---------- Aviso de privacidad de la DEMOSTRACIÓN ----------
// Fuente única del texto de la demo, sin duplicar: la capa inicial y el diálogo de
// preferencias (avisos.js) y privacidad.html del build de GitHub Pages lo sirven desde
// aquí. El aviso integral para OPERACIONES REALES (privacidad.html, de Dany) NO se
// duplica ni se modifica: sigue íntegro en el servidor (/privacidad) y en GitHub Pages
// con ?real=1. Reglas del Hackatón México 16.3/16.4: aviso propio y consentimientos;
// en ISyMarket recomendamos usar sólo datos ficticios.

export const DEMO_GUIDE = "Esta es una demostración. Las compras y los pagos son simulados. Usa datos ficticios. No ingreses datos personales, teléfonos ni cuentas bancarias de otras personas.";
// Pie de la demo estática (GitHub Pages): no hay servidor capturando datos bancarios.
export const DEMO_FOOTER_PAGES = "ISyMarket es un proyecto independiente. No tiene afiliación oficial con Pey ni con Banxico. En esta demostración no se realizan cobros, no se custodian fondos ni se guardan datos bancarios reales.";
// Pie de la demo con servidor: si el servidor pide CLABE, no se promete que no se guarde.
export const DEMO_FOOTER_SERVER = "ISyMarket es un proyecto independiente. No tiene afiliación oficial con Pey ni con Banxico. En esta demostración no se realizan cobros ni se custodian fondos.";
export const DEMO_RESPONSABLE = "Jose Daniel Mercado Reyes, integrante del equipo que desarrolla ISyMarket";
export const DEMO_DOMICILIO = "Nezahualcoyotl, Estado de México";
export const DEMO_CORREO = "isymarket.mx@gmail.com";
export const DEMO_NOTICE_DATE = "12 de diciembre de 2026";

// Partes de un bloque: texto plano, {b} negritas o {a} enlace (mailto o http).
/** Filas de la tarjeta inicial simplificada y del diálogo de preferencias en demo.
 *  Sólo datos reales de esta demo: responsable y domicilio publicados, dónde vive
 *  la información, datos técnicos, voz opcional, fines y cómo limitar. */
export function demoInfoRows(cfg) {
  const browser = !!(cfg && cfg.browser_demo === true);
  const rows = [
    { t: "Responsable", x: `${DEMO_RESPONSABLE}. Domicilio: ${DEMO_DOMICILIO}. Correo: ${DEMO_CORREO}.` },
    browser
      ? { t: "En tu navegador", x: "Las cuentas ficticias, la tienda, los pedidos, los borradores y tus preferencias se guardan en el almacenamiento local de tu navegador hasta que tú los borres. No hay copia: al borrarlos se pierde tu avance." }
      : { t: "Servidor y navegador", x: "Tu cuenta de prueba, tu tienda, tus pedidos y tus borradores se guardan en la base de datos de este servidor; tu navegador sólo conserva tu sesión y tus preferencias." },
    {
      t: "Datos técnicos",
      x: browser
        ? "Al visitar esta página, el alojamiento (GitHub Pages) registra tu IP de conexión por seguridad."
        : "Cuando se rechaza un acceso se guardan la hora y la ruta, con un resumen cifrado (hash) de la IP; nunca la IP completa.",
    },
    { t: "Voz (opcional)", x: "El dictado usa el reconocimiento de tu navegador y sólo funciona con tu permiso; el audio puede procesarlo el proveedor del navegador. Puedes escribir a mano y revocar el permiso del micrófono." },
    { t: "Fines", x: "Sólo para que pruebes ISyMarket: tiendas, pedidos, pagos simulados, borradores y preferencias. Sin publicidad ni venta de datos." },
    { t: "Cómo limitar", x: "Usa sólo datos ficticios y nada de terceros; escribe en lugar de dictar; revoca el permiso del micrófono y borra los datos del navegador en su configuración cuando quieras." },
    { t: "Contacto", x: `Si nos escribes a ${DEMO_CORREO}, usamos lo que envíes sólo para responder tu mensaje.` },
  ];
  return rows;
}

// ---------- Aviso integral de la demo, en español sencillo (LFPDPPP arts. 14–16 y 22, 28–31):
// responsable, dónde viven los datos, otros datos, finalidad, retención, limitación y
// revocación, ARCO con procedimiento, cambios y fecha. Modelo en bloques puros (probable
// sin DOM); demoNoticeNodes los convierte en nodos con NLO: sólo texto y enlaces.
const P = (...parts) => ({ t: "p", parts });
const S = (s) => ({ b: s });
const A = (href, text, ext = true) => ({ a: href, text, ext });

export function demoNoticeBlocks(cfg, realHref = "") {
  const browser = !!(cfg && cfg.browser_demo === true);
  // Sólo se menciona procesamiento externo si hay un proveedor de IA configurado de verdad.
  const extAi = !!(cfg && cfg.ai_editor && cfg.ai_editor.configured === true);
  return [
    { t: "h1", parts: ["Aviso de privacidad (demostración)"] },
    { t: "meta", parts: ["Versión de demostración · Última actualización: " + DEMO_NOTICE_DATE] },
    P(S(DEMO_GUIDE)),

    { t: "h2", parts: ["1. Quién es responsable de tus datos"] },
    P(DEMO_RESPONSABLE + ", con domicilio para oír y recibir notificaciones en " + DEMO_DOMICILIO + " y correo ",
      A("mailto:" + DEMO_CORREO, DEMO_CORREO, false),
      ", es responsable del tratamiento de los datos de esta demostración, en términos de la Ley Federal de Protección de Datos Personales en Posesión de los Particulares."),
    P("ISyMarket es un proyecto independiente para el Hackatón México 2026."),

    { t: "h2", parts: ["2. Dónde se guardan tus datos"] },
    browser
      ? P("Las cuentas ficticias, la tienda, los pedidos, los borradores y tus preferencias se guardan en el almacenamiento local (localStorage) de tu navegador; se conservan hasta que tú los borres y no hay copia: al borrarlos se pierde tu avance y no se puede recuperar.")
      : P("Tu cuenta de prueba, tu tienda, tus pedidos y tus borradores se guardan en la base de datos de este servidor, no en tu navegador; tu navegador conserva tu sesión y tus preferencias. Lo del servidor puedes pedir que lo borremos por correo, y lo del navegador lo borras tú cuando quieras."),
    P("El almacenamiento de la pestaña (sessionStorage) —por ejemplo, tu último pedido en esa tienda— desaparece al cerrar la pestaña."),
    !browser
      ? P("Si este servidor te pide una cuenta de cobro, los últimos 4 dígitos de la CLABE y el nombre del titular se guardan en ese servidor.")
      : null,

    { t: "h2", parts: ["3. Qué otros datos se usan"] },
    {
      t: "ul",
      items: [
        [browser
          ? "Al visitar esta página, el alojamiento (GitHub Pages) registra tu IP de conexión por seguridad."
          : "Cuando se rechaza un acceso se guardan la hora y la ruta, con un resumen cifrado (hash) de la IP; nunca la IP completa."],
        ["El dictado es opcional y sólo funciona si le das permiso al micrófono. El audio puede procesarlo el proveedor de tu navegador en sus servidores; puedes escribir a mano y revocar el permiso cuando quieras."],
        ["Si nos escribes a " + DEMO_CORREO + ", usamos lo que envíes sólo para atender tu mensaje."],
        browser
          ? ["Esta demo estática no tiene medición ni analítica, no reproduce video y no usa inteligencia artificial externa de Studio."]
          : null,
        !browser && extAi
          ? ["Si usas el asistente con inteligencia artificial de este servidor, el texto que escribes puede procesarse fuera de tu navegador conforme al aviso de ese servidor."]
          : null,
      ].filter(Boolean),
    },

    { t: "h2", parts: ["4. Para qué usamos los datos"] },
    {
      t: "ul",
      items: [
        ["Que pruebes ISyMarket: crear tiendas, recibir pedidos y simular pagos."],
        ["Guardar tus borradores y tus preferencias."],
        ["Responder si nos escribes."],
      ],
    },
    P("Las compras y los pagos son simulados: no se mueve dinero. No usamos los datos para publicidad, ni los vendemos, ni los rentamos."),

    { t: "h2", parts: ["5. Cuánto tiempo los guardamos"] },
    P(browser
      ? "Sólo en tu navegador, hasta que tú los borres. No hay copia: al borrar los datos del navegador, tu avance no se puede recuperar."
      : "Los del servidor, mientras tu cuenta de prueba siga activa (puedes pedir que se borren antes por correo). Los del navegador, hasta que tú los borres."),

    { t: "h2", parts: ["6. Cómo limitar su uso y retirar tu consentimiento"] },
    {
      t: "ul",
      items: [
        ["Usa sólo datos ficticios; no ingreses datos personales, teléfonos ni cuentas bancarias de otras personas."],
        ["Escribe en lugar de dictar y revoca el permiso del micrófono en tu navegador."],
        ["Borra los datos del navegador desde su configuración cuando quieras."],
        ["Retira tu consentimiento escribiendo a " + DEMO_CORREO + "."],
      ],
    },

    { t: "h2", parts: ["7. Tus derechos (ARCO) y cómo ejercerlos"] },
    P("Puedes acceder a los datos, pedir que se rectifiquen, que se cancelen u oponerte a su uso, así como limitarlo y revocar tu consentimiento."),
    P("Escribe a " + DEMO_CORREO + " con tu nombre, una forma de contactarte, qué datos y qué derecho quieres ejercer, y algo que acredite tu identidad o la de tu representante. Respondemos en un máximo de 20 días hábiles y, si procede, lo hacemos efectivo en los 15 días hábiles siguientes. Si no estás de acuerdo con la respuesta, puedes acudir a la autoridad de protección de datos personales."),

    { t: "h2", parts: ["8. Cambios a este aviso"] },
    P("Si cambiamos este aviso, publicaremos la nueva versión en esta misma página con su fecha y número de versión."),

    { t: "h2", parts: ["9. Aviso para operaciones reales"] },
    P("Este aviso cubre sólo la demostración. Para operaciones con datos reales, ISyMarket publica su aviso integral para operaciones reales."),
    realHref ? P(A(realHref, "Abrir el aviso para operaciones reales")) : null,

    { t: "foot", parts: [browser ? DEMO_FOOTER_PAGES : DEMO_FOOTER_SERVER] },
  ].filter(Boolean);
}

const partText = (p) => (typeof p === "string" ? p : p.b || p.text || "");

/** Texto plano de los bloques (pruebas y lectores sin DOM). */
export function demoNoticeText(blocks) {
  return blocks
    .map((b) => (b.t === "ul" ? b.items.map((li) => li.map(partText).join("")).join("\n") : (b.parts || []).map(partText).join("")))
    .join("\n");
}

function buildParts(el, parts) {
  for (const p of parts) {
    if (typeof p === "string") { el.append(document.createTextNode(p)); continue; }
    if (p.b) { const s = document.createElement("strong"); s.textContent = p.b; el.append(s); continue; }
    if (p.a) {
      const a = document.createElement("a");
      a.href = p.a;
      a.textContent = p.text || "";
      if (p.ext) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
      el.append(a);
    }
  }
  return el;
}

/** Convierte los bloques en nodos del DOM. `cls` adapta las clases al contenedor:
 *  tarjeta de consentimiento (avisos.css) o página /privacidad de Pages (pv-*). */
export function demoNoticeNodes(cfg, cls = { meta: "consent-doc-meta", foot: "consent-doc-foot" }, realHref = "") {
  const blocks = demoNoticeBlocks(cfg, realHref);
  const nodes = [];
  for (const b of blocks) {
    if (b.t === "ul") {
      const ul = document.createElement("ul");
      for (const li of b.items) ul.append(buildParts(document.createElement("li"), li));
      nodes.push(ul);
      continue;
    }
    const el = document.createElement(b.t === "meta" || b.t === "foot" ? "p" : b.t);
    const extra = b.t === "meta" ? cls.meta : b.t === "foot" ? cls.foot : "";
    if (extra) el.className = extra;
    buildParts(el, b.parts || []);
    nodes.push(el);
  }
  return nodes;
}

/** Aviso integral de la demo para la tarjeta de consentimiento (avisos.js). */
export function demoNoticeDoc(cfg, realHref = "") {
  const div = document.createElement("div");
  div.className = "consent-doc-main";
  div.append(...demoNoticeNodes(cfg, { meta: "consent-doc-meta", foot: "consent-doc-foot" }, realHref));
  return div;
}

/** Sustituye el aviso de privacidad.html SÓLO al abrirlo directo en el build de GitHub
 *  Pages (scripts/aviso_demo_pages.ts): con ?real=1 el documento de operaciones reales
 *  se muestra íntegro, sin cambios. */
export function mountPagesDemoNotice() {
  if (typeof document === "undefined") return false;
  try { if (new URLSearchParams(location.search).get("real") === "1") return false; } catch { return false; }
  const main = document.querySelector("main.pv-main");
  if (!main || !main.querySelector("h1") || main.dataset.avisoDemo === "1") return false;
  main.dataset.avisoDemo = "1";
  main.textContent = "";
  let realHref = "";
  try { realHref = new URL("privacidad.html", document.baseURI).href + "?real=1"; } catch {}
  main.append(...demoNoticeNodes({ browser_demo: true }, { meta: "pv-meta", foot: "pv-foot" }, realHref));
  document.title = "Aviso de privacidad (demostración) — ISyMarket";
  return true;
}
