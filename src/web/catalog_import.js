// Carga masiva del catálogo (#carga): «Cargar varios» en Mi negocio > Abrir editor > Catálogo.
// Módulo dedicado: helpers puros (probables sin DOM) + el bloque que app.js (catalogTab)
// incrusta. Es el ÚNICO camino de importación: sustituyó a los <details> viejos (CSV sin
// plantilla y «importar varios con plecas»); esas listas viejas se aceptan aquí y se
// convierten a CSV (normalizeImportText). Flujo: archivo CSV o pegado → plantilla UTF-8 →
// previsualización honesta (nuevos/actualizados + errores por fila en español sencillo) →
// confirmación explícita → verificación real de lo que quedó en el catálogo (nunca éxito falso).
//
// Contrato con app.js: este archivo NO lo importa (evita el círculo); todo llega en `deps`.
// Sin DOM en el nivel superior (sólo dentro de funciones), para que bun pruebe los helpers.
//
// Auditoría de doCommit (2026-12-12), todos cubiertos:
//  · UNA idempotency_key por previsualización (previewed.key): si el servidor ya guardó pero
//    la verificación falló (red), el reintento repite la respuesta del servidor en vez de
//    duplicar la importación (commitCsvImport es idempotente por (key, site_id)).
//  · `revisado` inmutable { csv, r, key }: el commit SIEMPRE manda el CSV revisado; si el
//    textarea cambió, se invalida antes de abrir el diálogo — nada sale sin revisar.
//  · `confirmando` + phase: nunca dos diálogos ni dos commits a la vez.
//  · El GET «before» vive dentro del try: si falla, phase vuelve a «ready» y se reintenta.
//  · `gen` (generación de contenido) descarta respuestas viejas: ninguna preview o lectura
//    lenta puede pisar el CSV nuevo ni su estado en pantalla.
//  · La verificación es consciente de `replayed` (reintento): el delta de productos sólo se
//    exige cuando el servidor no estaba repitiendo la respuesta.

export const TEMPLATE_FILENAME = "isymarket-plantilla-catalogo.csv";

/** Plantilla CSV UTF-8, una fila por producto. Encabezados que el servidor ya reconoce
 *  (sku/nombre/precio/costo/codigo_barras/existencia/categoria/descripcion/unidad).
 *  El ejemplo 3 lleva GTIN con ceros iniciales y opcionales vacíos; la descripción con
 *  coma va entrecomillada. */
export function buildImportTemplateCsv() {
  return [
    "sku,nombre,precio,costo,codigo_barras,existencia,categoria,descripcion,unidad",
    "CONCHA,Concha de coco,16.00,8.00,,30,Pan dulce,\"Concha grande de coco, recién horneada.\",pza",
    "REF-600,Refresco original 600 ml,18.50,12.00,7501031311309,24,Bebidas,Refresco original,pza",
    "QUESO-500,Queso Oaxaca 500 g,95.00,,0012345678905,,Lácteos,Queso Oaxaca ahumado,",
  ].join("\n");
}

/** Excel necesita el BOM UTF-8 para no romper acentos/ñ al abrir un CSV. */
export const withUtf8Bom = (text) => "\uFEFF" + String(text ?? "");

/** Al leer un archivo: quita el BOM UTF-8 (rompería el encabezado «sku») y acepta el
 *  separador «;» de los Excel en español: sólo se convierte a «,» cuando no hay comas
 *  ni comillas (si las hay, el CSV de comas ya es válido: los errores van por fila). */
export function normalizeUploadedCsv(raw) {
  if (typeof raw !== "string") return "";
  let t = raw;
  while (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  if (t.length && !t.includes(",") && !t.includes('"') && t.includes(";")) t = t.split(";").join(",");
  return t;
}

/** Divide las filas válidas de la previsualización en nuevas y actualizadas según
 *  las claves que ya viven en el catálogo. */
export function splitPreviewRows(validPreview, knownSkus) {
  const known = knownSkus instanceof Set ? knownSkus : new Set(knownSkus || []);
  const has = (o) => known.has(String(o.sku || "").toUpperCase());
  const rows = Array.isArray(validPreview) ? validPreview : [];
  return {
    rows: rows.map((o) => ({ ...o, isNew: !has(o) })),
    nuevos: rows.filter((o) => !has(o)).length,
    actualizados: rows.length - rows.filter((o) => !has(o)).length,
  };
}

/** Cuenta aproximada de renglones (incluye encabezado), sólo para el estado
 *  «archivo cargado»; el número que manda es el del servidor. */
export const countCsvRows = (csv) => (csv ? csv.split(/\r\n|\r|\n/).filter((l) => l.trim()).length : 0);

// ------------------------------------------------- compat con el formato viejo --
//
// El importador VIEJO (retirado de app.js) era un textarea de plecas: una línea por
// producto «CLAVE | nombre | precio | categoría | imagen https» (los campos, menos la
// clave, opcionales; sin clave se derivaba del nombre). Para que quien lo usaba no
// quede varado, el ÚNICO camino CSV acepta también esas líneas: al previsualizar se
// detectan (líneas con «|» y SIN comas ni comillas — si trae coma, es CSV y se respeta)
// y se convierten al CSV del servidor. Los campos de la imagen NO se inventan como
// columna: /catalog/import no trae imagen (commitCsvImport escribe image_url ''), así
// que se cuentan (imagenes) y la UI lo dice; la foto se sube por producto.

/** Alias de encabezados, en el MISMO orden que acepta el servidor (evaluateCsvRows):
 *  la conversión aterriza los campos en las columnas que el servidor va a leer. */
const PIPE_FIELD_ALIASES = [
  ["sku", ["sku", "clave", "codigo"], "sku"],
  ["name", ["nombre", "name", "producto"], "nombre"],
  ["price", ["precio", "price", "price_mxn"], "precio"],
  ["category", ["categoria", "category"], "categoria"],
];

/** ¿Línea de la lista vieja? Trae «|» y ni coma ni comilla (con coma o comilla es CSV
 *  y se respeta tal cual). Vacía no cuenta. */
export function isPipeLine(line) {
  const l = String(line ?? "");
  return !!l.trim() && l.includes("|") && !l.includes(",") && !l.includes('"');
}

/** Clave derivada del nombre, igual que el editor de app.js (slugify → MAYÚSCULAS → 32). */
const pipeSkuFromName = (name) =>
  String(name || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 40).toUpperCase().slice(0, 32);

/** Parte una línea CSV respetando comillas (para leer el encabezado mezclado). */
function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const csvCell = (v) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

/** ¿Parece un renglón de encabezados? Algún campo con nombre conocido del servidor. */
function looksLikeHeader(cells) {
  const low = cells.map((c) => c.toLowerCase());
  return PIPE_FIELD_ALIASES.some(([, aliases]) => aliases.some((a) => low.includes(a))) ||
    low.some((c) => ["cost", "costo", "gtin", "ean", "upc", "barcode", "codigo_barras", "stock_qty", "stock", "existencia", "inventario", "unidad", "stock_unit", "descripcion", "description", "iva_bps"].includes(c));
}

/** Acepta lo que se pegue: CSV (se respeta tal cual) y/o líneas viejas con plecas.
 *  Devuelve { csv, convertidas, imagenes }:
 *   · csv: texto listo para el servidor (idéntico a la entrada si no había plecas);
 *   · convertidas: cuántas líneas de plecas se convirtieron;
 *   · imagenes: cuántas traían imagen (el CSV del servidor no la guarda: se avisa).
 *  Con plecas mezcladas en un CSV con encabezado, cada campo aterriza en la columna
 *  que el servidor lee para ese dato; si falta alguna columna (sku/nombre/precio/
 *  categoría) se agrega al final, sin tocar las filas CSV existentes. */
export function normalizeImportText(raw) {
  let text = String(raw ?? "");
  while (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const lines = text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter((l) => l !== "");
  if (!lines.some(isPipeLine)) return { csv: text, convertidas: 0, imagenes: 0 };

  // Encabezado real del CSV mezclado: primera línea con comas que se reconozca.
  const headerIdx = lines.findIndex((l) => !isPipeLine(l) && l.includes(",") && looksLikeHeader(splitCsvLine(l)));

  let headerCells;
  let headerLine;
  if (headerIdx >= 0) {
    headerCells = splitCsvLine(lines[headerIdx]);
    // Columnas que hagan falta para las plecas: se agregan AL FINAL (las filas CSV
    // ya escritas no cambian; el servidor lee las que existan y las ausentes van "").
    for (const [key, aliases, label] of PIPE_FIELD_ALIASES) {
      if (!aliases.some((a) => headerCells.map((c) => c.toLowerCase()).includes(a))) headerCells.push(label);
    }
    headerLine = headerCells.join(","); // puede traer columnas nuevas; nombres simples
  } else {
    headerCells = ["sku", "nombre", "precio", "categoria"];
    headerLine = headerCells.join(",");
  }

  // Índice de columna por campo, con el mismo orden de alias que el servidor.
  const low = headerCells.map((c) => c.toLowerCase());
  const col = (aliases) => {
    for (const a of aliases) {
      const i = low.indexOf(a);
      if (i >= 0) return i;
    }
    return -1;
  };

  let imagenes = 0;
  const out = [headerLine];
  lines.forEach((line, i) => {
    if (i === headerIdx) return; // ya va primero
    if (!isPipeLine(line)) { out.push(line); return; } // CSV: tal cual
    const f = line.split("|").map((x) => (x || "").trim());
    if ((f[4] ?? "") !== "") imagenes++;
    const name = f[1] ?? "";
    const row = new Array(headerCells.length).fill("");
    const put = (idx, v) => { if (idx >= 0) row[idx] = v; };
    put(col(["sku", "clave", "codigo"]), (f[0] ?? "") || pipeSkuFromName(name));
    put(col(["nombre", "name", "producto"]), name);
    put(col(["precio", "price", "price_mxn"]), f[2] ?? "");
    put(col(["categoria", "category"]), f[3] ?? "");
    out.push(row.map(csvCell).join(","));
  });

  const convertidas = lines.filter(isPipeLine).length;
  return { csv: out.join("\n"), convertidas, imagenes };
}


/** Traduce los mensajes crudos del validador (inglés, técnicos) a una frase sencilla
 *  en español. Devuelve { msg, tech }: msg es lo que ve el usuario; si no hay regla,
 *  msg es null y la UI muestra el texto genérico guardando `tech` bajo «detalle».
 *  Los patrones corresponden a parseMoneyToCents / evaluateCsvRows / validateOfferInput /
 *  validateGtin / siteText en src/commerce/catalog_engine.ts y sitegen.ts. */
const CSV_ERROR_RULES = [
  [/^price is missing$/i, "Falta el precio."],
  [/^price must be a non-negative MXN amount/i, "Escribe el precio en pesos con hasta dos decimales (ej. 18.50)."],
  [/^price overflow$/i, "El precio es demasiado grande."],
  [/^cost must be a non-negative MXN amount/i, "Escribe el costo en pesos con hasta dos decimales (ej. 12.00)."],
  [/^cost overflow$/i, "El costo es demasiado grande."],
  [/^sku is missing$/i, "Falta la clave (sku): escribe la primera columna."],
  [/^duplicate sku .* in csv$/i, "Esa clave está repetida en el archivo: déjala una sola vez."],
  [/^stock_qty must be a non-negative integer$/i, "La existencia debe ser un número entero (ej. 24), sin decimales."],
  [/\.sku: 1-32 of /i, "La clave admite sólo letras y números, guion (-) y guion bajo (_); hasta 32 caracteres."],
  [/\.name must be a string/i, "Escribe el nombre como texto."],
  [/\.name must be 1-80 characters/i, "Falta el nombre, o es muy largo (máximo 80)."],
  [/\.name must not contain /i, "El nombre trae un texto no permitido."],
  [/\.description must be 0-600 characters/i, "La descripción es muy larga (máximo 600)."],
  [/\.category must be 0-40 characters/i, "La categoría es muy larga (máximo 40)."],
  [/\.stock_unit must be 1-16 characters/i, "El nombre de la unidad es muy largo (máximo 16)."],
  [/gtin must be a string \(to preserve leading zeros\)/i, "El código de barras debe llevar sólo dígitos (en Excel, deja la celda como Texto)."],
  [/gtin must contain digits only/i, "El código de barras debe llevar sólo dígitos (en Excel, deja la celda como Texto)."],
  [/gtin must be 8, 12, 13 or 14 digits/i, "El código de barras debe tener 8, 12, 13 o 14 dígitos."],
  [/gtin checksum is invalid/i, "El código de barras no es válido: revisa los dígitos."],
  [/price_cents must be an integer 1\.\./i, "El precio debe ir de $0.01 a $100,000.00."],
  [/cost_cents must be an integer 1\.\./i, "El costo debe ir de $0.01 a $100,000.00."],
  [/tax_rate_bps must be an integer 0\.\.10000/i, "El IVA (iva_bps) debe ser un número entre 0 y 10000."],
  [/^csv text is required$/i, "Pega el contenido o elige un archivo antes de continuar."],
  [/^csv exceeds 1 MB limit$/i, "El archivo pasa de 1 MB: divídelo en partes más pequeñas."],
  [/^csv must include a header row/i, "Falta el renglón de encabezados (sku, nombre, precio…)."],
  [/^csv exceeds \d+ data rows$/i, "Son demasiadas filas: divídelo en archivos de hasta 1000."],
  [/^idempotency_key is required$/i, "La confirmación no llegó completa: inténtalo de nuevo."],
];

export function explainCsvError(raw) {
  const tech = String(raw ?? "");
  for (const [re, msg] of CSV_ERROR_RULES) if (re.test(tech)) return { msg, tech };
  return { msg: null, tech };
}

// ---------------------------------------------------------------- UI ----------

/** Inyecta el CSS del bloque una sola vez (archivo nuevo; no toca index.html ni app.css). */
function ensureCss() {
  if (document.getElementById("ism-carga-css")) return;
  const link = document.createElement("link");
  link.id = "ism-carga-css";
  link.rel = "stylesheet";
  link.href = new URL("./catalog_import.css", import.meta.url).href;
  document.head.append(link);
}

/** Descarga la plantilla como CSV UTF-8 con BOM (Excel la abre con acentos y ñ intactos). */
function downloadTemplate(h) {
  const blob = new Blob([withUtf8Bom(buildImportTemplateCsv())], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const a = h("a", { href: url, download: TEMPLATE_FILENAME });
    document.body.append(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export function catalogImportBlock(deps) {
  const { siteId, existingSkus, dirtyCount, reload, api, h, fill, icon, toast, run, confirmDialog, fmtMoney } = deps;
  ensureCss();

  // Estado del bloque:
  //  · phase: «idle» → «ready» (previsualizado) → «busy» (confirmado, en vuelo) → «done».
  //  · revisado: { csv, r, key } — la previsualización VIGENTE; csv y key son inmutables.
  //    csv = texto exacto que el usuario revisó; key = idempotencia de esta previsualización:
  //    todos los reintentos de la misma confirmación la reutilizan (nunca duplican).
  //  · gen: avanza con cada cambio de contenido o acción nueva; una respuesta cuyo gen
  //    quedó atrás se descarta: no pisa el CSV nuevo ni su previsualización.
  let phase = "idle";
  let revisado = null;
  let confirmando = false;
  let gen = 0;

  const csvBox = h("textarea", {
    rows: 5, "aria-label": "CSV de catálogo",
    placeholder: "sku,nombre,precio,costo,codigo_barras,existencia,categoria,descripcion,unidad\nREF-600,Refresco original 600 ml,18.50,12.00,7501031311309,24,Bebidas,Refresco original,pza",
    spellcheck: "false",
  });
  const fileOut = h("p", { class: "meta", style: "margin:0", role: "status" });
  const previewOut = h("div", { class: "cargar-prev", role: "status", "aria-live": "polite" });

  const invalidate = (why) => {
    revisado = null;
    if (phase !== "busy") phase = "idle";
    fill(previewOut, h("div", { class: "notice stale" }, icon("alert"), h("span", {}, why)));
  };
  csvBox.addEventListener("input", () => {
    gen++; // el contenido cambió: cualquier respuesta en vuelo quedó vieja
    if (revisado && phase !== "busy") invalidate("Cambiaste los datos: la previsualización ya no vale.");
  });

  let fileInput = null;
  const readFile = run(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite recargar el mismo archivo
    if (!file) return;
    const myGen = ++gen; // invalida previews anteriores en vuelo
    const text = await file.text();
    if (myGen !== gen) return; // el usuario ya cambió el contenido mientras se leía
    if (text.length > 1_000_000) { toast("El archivo pasa de 1 MB: divídelo en partes", "error"); return; }
    csvBox.value = normalizeUploadedCsv(text);
    fill(fileOut, `${file.name} · ${Math.max(0, countCsvRows(csvBox.value) - 1)} filas de productos.`);
    invalidate("Archivo cargado: previsualiza antes de confirmar.");
  });
  fileInput = h("input", { type: "file", class: "sr", accept: ".csv,text/csv,text/plain", "aria-label": "Elegir archivo CSV con el catálogo", onchange: readFile });

  const panel = h("div", { class: "cargar-panel", hidden: true, id: "cargar-panel" },
    h("p", { class: "meta", style: "margin:0" }, "Una fila por producto. Nada se guarda hasta que confirmes."),
    h("label", { class: "cargar-file" }, icon("doc"), h("span", {}, "Elegir archivo CSV (teléfono o PC)"), fileInput),
    h("label", { class: "cargar-paste" }, h("span", { class: "eyebrow" }, "…o pégalo aquí"), csvBox),
    fileOut,
    h("div", { class: "row" }, h("button", { type: "button", class: "primary", onclick: run(doPreview) }, icon("eye"), "Previsualizar")),
    previewOut,
    h("details", { class: "cargar-help" }, h("summary", {}, "¿Cómo hago la carga?"),
      h("ol", {},
        h("li", {}, h("b", {}, "Descarga la plantilla"), ", ábrela en Excel o Sheets y llena una fila por producto; sku y precio son obligatorios."),
        h("li", {}, "Guarda como CSV UTF-8, elige el archivo aquí o pega el texto; no borres los encabezados."),
        h("li", {}, "¿Tenías la lista vieja con plecas (", h("b", {}, "CLAVE | nombre | precio | categoría"), ")? Pégala igual: la convierto a CSV al previsualizar. Las fotos van por producto («Foto con IA»), no en el CSV."),
        h("li", {}, h("b", {}, "Previsualizar"), " te dice qué es nuevo o actualización, y los errores por fila."),
        h("li", {}, h("b", {}, "Confirmar"), " guarda y verifica lo que quedó en tu catálogo; las filas con error no se importan."),
        h("li", {}, "Claves y códigos de barras ", h("b", {}, "conservan los ceros iniciales"), " (en Excel, esas celdas como Texto)."))),
    h("p", { class: "meta", style: "margin:0" }, "Se validan precios, existencia y códigos de barras; nada se inventa."));

  const toggle = h("button", {
    type: "button", class: "primary compact", "aria-expanded": "false", "aria-controls": "cargar-panel",
    onclick: () => { const open = panel.hidden; panel.hidden = !open; toggle.setAttribute("aria-expanded", String(open)); if (open) panel.querySelector(".cargar-file")?.focus(); },
  }, icon("box"), "Cargar varios");

  const tplBtn = h("button", { type: "button", class: "ghost", onclick: () => { downloadTemplate(h); toast("Plantilla descargada (CSV UTF-8, compatible con Excel)"); } }, icon("doc"), "Plantilla");

  async function doPreview() {
    const csv = csvBox.value;
    if (!csv.trim()) { toast("Elige un archivo CSV o pega el texto primero", "error"); csvBox.focus(); return; }
    const myGen = ++gen; // invalida cualquier preview o lectura anterior en vuelo
    // Compat con la lista vieja de plecas: se convierte a CSV ANTES de mandar, así el
    // usuario revisa y confirma exactamente lo que viaja al servidor. El pegado se
    // actualiza en el textarea (asignación programática: no dispara «input», no
    // invalida nada) y revisado.csv sigue siendo el mismo texto que csvBox.value.
    const norm = normalizeImportText(csv);
    if (norm.convertidas) {
      csvBox.value = norm.csv;
      fill(fileOut, norm.imagenes
        ? `${norm.convertidas} ${norm.convertidas === 1 ? "línea" : "líneas"} de la lista vieja convertidas a CSV. La imagen no se puede importar así: sube la foto por producto con «Foto con IA».`
        : `${norm.convertidas} ${norm.convertidas === 1 ? "línea" : "líneas"} de la lista vieja convertidas a CSV; revisa la previsualización.`);
    }
    let r;
    try {
      r = await api("POST", `/v1/sites/${siteId}/catalog/import/preview`, { csv: norm.csv });
    } catch (err) {
      if (myGen !== gen) return; // ya hay una acción más reciente
      const x = explainCsvError(err?.message ?? err);
      if (x.msg) { toast(x.msg, "error"); return; }
      throw err; // run() enseña el error original
    }
    if (myGen !== gen) return; // respuesta vieja: el contenido ya cambió
    revisado = { csv: norm.csv, r, key: "ui-" + crypto.randomUUID() }; // key: UNA por previsualización
    phase = "ready";
    renderPreview(r);
  }

  function renderPreview(r) {
    const { rows, nuevos, actualizados } = splitPreviewRows(r.valid_preview, existingSkus());
    const sampled = rows.length < r.valid_count;
    const kids = [
      h("div", { class: "notice" },
        h("span", {}, `${r.valid_count} ${r.valid_count === 1 ? "fila lista" : "filas listas"} · ${r.exception_count} ${r.exception_count === 1 ? "con error" : "con errores"} · ${r.total_rows} en total.`),
        sampled
          ? h("span", { class: "meta" }, ` Muestro las primeras ${rows.length}: ${nuevos} ${nuevos === 1 ? "nuevo" : "nuevos"} y ${actualizados} ${actualizados === 1 ? "actualizado" : "actualizados"} en la muestra.`)
          : h("span", {}, ` ${nuevos} ${nuevos === 1 ? "nuevo" : "nuevos"} · ${actualizados} ${actualizados === 1 ? "actualizado" : "actualizados"}.`)),
    ];
    if (rows.length) {
      kids.push(h("ol", { class: "cargar-rows" }, rows.map((o) => h("li", {},
        h("span", { class: `badge ${o.isNew ? "badge-new" : "badge-upd"}` }, o.isNew ? "nuevo" : "actualiza"),
        h("b", {}, o.name || o.sku),
        h("span", { class: "money" }, fmtMoney(o.price_cents)),
        o.gtin ? h("span", { class: "meta" }, `código ${o.gtin}`) : null))));
    }
    if (r.exception_count) {
      // Errores por fila, en español sencillo y con su fila; el texto crudo del sistema
      // queda oculto bajo «detalle», sólo para lo que no sabemos explicar.
      const explained = (r.exceptions || []).map((ex) => ({ ex, x: explainCsvError(ex.error) }));
      const desconocidos = explained.filter((e) => !e.x.msg);
      kids.push(h("details", { class: "cargar-err", open: "" },
        h("summary", {}, `Filas con error (${r.exception_count}) — no se importan`),
        h("ul", { class: "cargar-err-list" }, explained.map(({ ex, x }) => h("li", {},
          h("b", {}, `Fila ${ex.row}${ex.sku ? ` · ${ex.sku}` : ""}: `),
          h("span", {}, x.msg ?? "Esta fila tiene un error que no reconozco: quítala o corrígela.")))),
        desconocidos.length ? h("details", { class: "cargar-err-tech" }, h("summary", {}, "Detalle del sistema"),
          h("ul", {}, desconocidos.map(({ ex }) => h("li", {}, h("code", {}, `Fila ${ex.row}: ${ex.x.tech}`))))) : null));
    }
    kids.push(r.valid_count > 0
      ? h("button", { type: "button", class: "primary", onclick: run(doCommit) }, icon("check"), `Confirmar e importar ${r.valid_count} ${r.valid_count === 1 ? "fila" : "filas"}`)
      : h("p", { class: "meta", style: "margin:0" }, "Corrige los errores y vuelve a previsualizar; todavía no hay nada que importar."));
    fill(previewOut, kids);
  }

  async function doCommit() {
    if (!revisado || phase !== "ready") { if (!revisado) toast("Previsualiza antes de confirmar", "error"); return; }
    if (confirmando) return; // nunca dos diálogos
    if (csvBox.value !== revisado.csv) { invalidate("Cambiaste los datos: vuelve a previsualizarlos antes de confirmar."); return; }
    if (dirtyCount() > 0) { toast("Guarda o descarta primero los cambios del editor", "error"); return; }

    const obj = revisado; // copia inmutable durante TODO el commit
    const myGen = gen;
    const r = obj.r;
    const { nuevos, actualizados } = splitPreviewRows(r.valid_preview, existingSkus());

    confirmando = true;
    let ok = false;
    try {
      ok = await confirmDialog({
        title: `¿Importar ${r.valid_count} ${r.valid_count === 1 ? "producto" : "productos"}?`,
        body: `Se agregarán ${nuevos} ${nuevos === 1 ? "nuevo" : "nuevos"} y se actualizarán ${actualizados}.${r.exception_count ? ` Las ${r.exception_count} ${r.exception_count === 1 ? "fila con error se queda" : "filas con error se quedan"} fuera.` : ""} Al final verificaré lo que quedó en tu catálogo.`,
        confirm: `Importar ${r.valid_count} ${r.valid_count === 1 ? "fila" : "filas"}`,
      });
    } finally {
      confirmando = false;
    }
    if (!ok) return; // rechazo: no pasó nada, la previsualización sigue vigente
    if (revisado !== obj) return; // invalidaron durante el diálogo: nada sin revisar

    phase = "busy";
    try {
      // «before» dentro del try: si este GET falla, el catch devuelve phase a «ready» y el
      // reintento reusa la misma key (el servidor aún no guardó nada por esta confirmación).
      const before = await api("GET", `/v1/sites/${siteId}`);
      const c = await api("POST", `/v1/sites/${siteId}/catalog/import/commit`, {
        csv: obj.csv, // el CSV inmutable que el usuario revisó
        idempotency_key: obj.key, // la MISMA key en cada reintento de esta previsualización
        allow_partial: true,
      });
      // Verificación real contra el borrador que lee el editor; nunca éxito de boca.
      // Es POR RENGLÓN: cada sku de la previsualización debe estar en el catálogo con el
      // nombre y precio que el usuario revisó. (El delta de productos contra c.created NO
      // sirve: c.created cuenta OFERTAS nuevas, y un producto que ya existía del editor
      // no cambia el total de productos aunque su oferta sea nueva — el e2e de carga-qa
      // destapó ese falso negativo.)
      const after = await api("GET", `/v1/sites/${siteId}`);
      const bySku = new Map((after.products || []).map((p) => [String(p.sku).toUpperCase(), p]));
      const filas = r.valid_preview || [];
      const missing = filas
        .filter((o) => { const p = bySku.get(String(o.sku || "").toUpperCase()); return !p || p.price_cents !== o.price_cents || p.name !== o.name; })
        .map((o) => o.sku || "?");
      // Con el «before» también vigilamos la invariante de la importación: JAMÁS borra
      // lo que ya tenías. Todo producto previo (activo) debe seguir en el catálogo.
      const eliminados = (before.products || [])
        .map((p) => String(p.sku || "").toUpperCase())
        .filter((s) => s && !bySku.has(s));
      const verified = !missing.length && !eliminados.length;

      revisado = null;
      phase = "done";
      // El resumen habla en PRODUCTOS (mismos números que la previsualización y el
      // diálogo: 1 nuevo · 1 actualizado), no en ofertas del servidor.
      const resumen = c.replayed
        ? `Reintento sin duplicar: esa importación ya estaba aplicada en tu catálogo; nada se duplicó.`
        : `Importación verificada: ${nuevos} ${nuevos === 1 ? "nuevo" : "nuevos"} y ${actualizados} ${actualizados === 1 ? "actualizado" : "actualizados"} ya están en tu catálogo${filas.length < r.valid_count ? ` (verifiqué las primeras ${filas.length})` : ""}.`;
      if (myGen === gen) fill(previewOut, h("div", { class: verified ? "notice ok" : "notice" }, icon(verified ? "check" : "alert"), h("span", {},
        verified ? resumen : `No pude confirmar${missing.length ? `: ${missing.join(", ")} ${missing.length === 1 ? "no aparece" : "no aparecen"} en tu catálogo` : ""}${eliminados.length ? `${missing.length ? " y" : ":"} ${eliminados.join(", ")} ${eliminados.length === 1 ? "desapareció" : "desaparecieron"}` : ""}${!missing.length && !eliminados.length ? " que todo quedó" : ""} (el servidor reportó ${c.created} y ${c.updated}). Revisa tu lista y vuelve a previsualizar lo que falte.`)));
      toast(verified ? resumen : "La importación quedó incompleta: revisa tu catálogo", verified ? undefined : "error");
      if (verified) reload(); // re-render con los datos realmente persistidos
    } catch (err) {
      // Falló el GET before, el commit o la verificación: la previsualización SIGUE vigente
      // y la key es la misma → el reintento no duplica (el servidor repite su respuesta).
      if (revisado === obj) phase = "ready";
      throw err; // run() lo convierte en toast
    }
  }

  return h("div", { class: "cargar" },
    h("div", { class: "cargar-bar" }, toggle, tplBtn),
    panel);
}
