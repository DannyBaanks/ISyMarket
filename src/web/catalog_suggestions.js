// ISyMarket — sugerencias de listado de catálogo SIN modelo generativo.
// Heurística 100% local y determinista (misma entrada => misma salida), en
// español mexicano, pensada para el asistente de publicación de productos y
// servicios cuando no hay IA configurada. JS puro: sin DOM, sin red, sin
// imports (usar tal cual en el navegador de la demo o en Node/Bun).
//
// El vocabulario de salida son las ETIQUETAS EXACTAS de src/web/taxonomy.js
// (12 estantes, máx 2 niveles), así la propuesta encaja en el vocabulario ya
// existente; no se inventan subcategorías. La papelería escolar/office nunca
// se proponen como artes gráficas ni impresiones: son estantes distintos.
//
// Contrato de suggestCatalogListing({...}):
//   SIEMPRE devuelve { title, category, subcategory, delivery, tip }:
//   - title:       propuesta de título para buscador, máx 80 caracteres.
//   - category:    etiqueta de taxonomía (máx 40) o "" si no hay certeza.
//   - subcategory: etiqueta de subcategoría (máx 40) o "" (solo categoría).
//   - delivery:    tokens HOME y/o MEET (modos de entrega POSIBLES según lo
//                   escrito; nunca una promesa — la UI decide qué ofrecer).
//   - tip:         aviso corto sobre la foto o el dato que falta, o "".
//   Ante clasificación incierta NO se propone: category/subcategory quedan "".

const MAX_TITLE = 80;
const MAX_LABEL = 40;

// Igual normalización que taxonomy.js: minúsculas, sin acentos ni signos.
const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/[-\s]+/g, " ")
    .trim();

const clampLabel = (label) => String(label || "").slice(0, MAX_LABEL);

// (categoría, subcategoría, palabras clave) — primera regla que coincide gana,
// por eso los estantes específicos van antes que los genéricos.
const rule = (category, subcategory, words) => ({ category, subcategory, words });

// Las palabras clave se normalizan igual que el texto: «piñata» llega como
// «pinata» al comparar; sin esto, toda clave con eñe nunca casaría.
const has = (text, words) => words.some((w) => new RegExp(`\\b${norm(w)}\\b`).test(text));

// --- Reglas de ARTÍCULO (confianza alta: describen lo que se vende) ---
const ITEM_RULES = [
  // Comida y bebidas (servicio de alimentos, no despensa)
  rule("Comida y bebidas", "Antojitos y tacos", ["taco", "tacos", "torta", "tortas", "tamal", "tamales", "quesadilla", "quesadillas", "sope", "sopes", "gordita", "gorditas", "flautas", "birria", "barbacoa", "mulita", "mulitas", "gringa", "gringas", "chilaquiles", "nachos", "alambre", "pozole", "menudo", "tostadas", "enchiladas", "antojito", "antojitos"]),
  rule("Comida y bebidas", "Pan dulce y pasteles", ["pan dulce", "pastel", "pasteles", "tres leches", "concha", "conchas", "panque", "donas", "pan de muerto", "empanadas"]),
  rule("Comida y bebidas", "Postres y helados", ["postre", "postres", "helado", "helados", "nieve", "nieves", "paleta", "paletas", "gelatina", "gelatinas", "flan", "flanes"]),
  rule("Comida y bebidas", "Café y bebidas preparadas", ["cafe", "capuchino", "latte", "espresso", "moca", "smoothie", "smoothies", "licuado", "licuados", "jugo", "jugo natural", "jugos", "agua fresca", "horchata", "jamaica", "limonada", "chocolate caliente", "cafe de olla"]),
  rule("Comida y bebidas", "", ["hamburguesa", "hamburguesas", "pizza", "pizzas", "sushi", "comida corrida", "pollo rostizado", "pollo asado", "parrillada", "hamburgueseria"]),
  // Abarrotes y despensa
  rule("Abarrotes y despensa", "Frutas y verduras", ["fruta", "frutas", "verdura", "verduras", "jicama", "guayaba", "guayabas"]),
  rule("Abarrotes y despensa", "Lácteos y huevo", ["leche", "leche entera", "yogurt", "yoghurt", "yogur", "queso", "quesos", "huevo", "huevos"]),
  rule("Abarrotes y despensa", "Panadería y tortillas", ["bolillo", "bolillos", "telera", "teleras", "tortilla", "tortillas", "masa", "masa de maiz"]),
  rule("Abarrotes y despensa", "Botanas y dulces", ["botana", "botanas", "dulce", "dulces", "caramelo", "caramelos", "papitas", "chicharrones"]),
  rule("Abarrotes y despensa", "Bebidas sin alcohol", ["refresco", "refrescos", "gaseosa", "gaseosas", "agua embotellada", "soda", "sodas"]),
  // Tecnología y accesorios
  rule("Tecnología y accesorios", "Accesorios para celular", ["funda", "fundas", "mica", "micas", "protector de pantalla", "quita rayones"]),
  rule("Tecnología y accesorios", "Cables y cargadores", ["cable", "cables", "cargador", "cargadores", "cable usb", "fuente de poder"]),
  rule("Tecnología y accesorios", "Audio", ["audifonos", "audifono", "bocina", "bocinas", "diadema", "diademas", "altavoces", "barras de sonido"]),
  rule("Tecnología y accesorios", "Cómputo y periféricos", ["computadora", "computadoras", "laptop", "laptops", "teclado", "teclados", "mouse", "monitor", "monitores", "tablet", "tablets"]),
  rule("Tecnología y accesorios", "Cámaras", ["camara", "camaras", "camara de seguridad", "camaras de seguridad", "webcam"]),
  rule("Tecnología y accesorios", "Reparación de equipos", ["cambio de pantalla", "reparacion de celular", "reparacion de telefono", "reparacion de computadora", "reparacion de laptop", "liberacion de celular"]),
  rule("Tecnología y accesorios", "", ["celular", "celulares", "smartphone", "telefono", "telefonos"]),
  // Moda y accesorios (la subcategoría de ropa se afina por la palabra de género)
  rule("Moda y accesorios", "__ROPA__", ["playera", "playeras", "camiseta", "camisetas", "blusa", "blusas", "vestido", "vestidos", "falda", "faldas", "pantalon", "pantalones", "jeans", "pants", "sueter", "sueteres", "sudadera", "sudaderas", "chamarra", "chamarras", "abrigo", "abrigos", "camisa", "camisas", "shorts", "conjunto deportivo"]),
  rule("Moda y accesorios", "Calzado", ["zapato", "zapatos", "tenis", "bota", "botas", "sandalia", "sandalias", "huarache", "huaraches", "mocasines", "botas de trabajo"]),
  rule("Moda y accesorios", "Bolsos y mochilas", ["bolso", "bolsos", "mochila", "mochilas", "cartera", "carteras", "portafolios"]),
  rule("Moda y accesorios", "Joyería y relojes", ["joyeria", "collar", "collares", "arete", "aretes", "anillo", "anillos", "pulsera", "pulseras", "reloj", "relojes"]),
  // Deportes
  rule("Deportes y aire libre", "Bicicletas", ["bicicleta", "bicicletas", "bici", "bicis", "bmx", "bici de montaña", "bicicleta de montaña"]),
  rule("Deportes y aire libre", "Accesorios de ejercicio", ["pesas", "mancuernas", "bandas elasticas", "resistencia", "cinta para correr"]),
  rule("Deportes y aire libre", "Balones y juegos", ["balon", "balones", "futbol", "bola de futbol", "guantes de box"]),
  rule("Deportes y aire libre", "Ropa y calzado deportivo", ["jersey", "playera deportiva", "pants deportivo", "short deportivo"]),
  // Papelería, arte y regalos. OJO: lo escolar/oficina NUNCA se propone como
  // artes gráficas; las impresiones solo con palabras de imprenta explícitas.
  rule("Papelería, arte y regalos", "Escolar y oficina", ["cuaderno", "cuadernos", "libreta", "libretas", "lapiz", "lapices", "plumas", "pluma estilografica", "plumones", "lapicero", "lapiceros", "boligrafo", "boligrafos", "marcador", "marcadores", "goma", "gomas", "sacapuntas", "regla", "tijeras", "colores escolares", "engrapadora", "clips", "resistol", "pegamento", "folder", "folders"]),
  rule("Papelería, arte y regalos", "Impresiones y copias", ["invitacion", "invitaciones", "tarjeta de presentacion", "tarjetas de presentacion", "imprenta", "imprentas", "serigrafia", "serigrafia en gorra", "impresiones", "banner", "banners", "lona", "lonas", "pendon", "pendones", "flyer", "flyers", "tarjeta de felicitacion", "menus impresos"]),
  rule("Papelería, arte y regalos", "Artesanía", ["artesania", "artesanias", "alebrije", "alebrijes", "talavera", "piñata", "piñatas", "barro", "figuras de barro"]),
  rule("Papelería, arte y regalos", "Regalos personalizados", ["personalizado", "personalizados", "personalizada", "personalizadas"]),
  rule("Papelería, arte y regalos", "Flores y arreglos", ["flor", "flores", "ramo", "ramos", "arreglo floral", "arreglos florales", "rosas"]),
  // Mascotas y bellez­a / hogar (palabras claras, sin inventar atributos)
  rule("Mascotas", "Alimento y snacks", ["croquetas", "alimento para perro", "alimento para gato", "alimento para mascota"]),
  rule("Belleza y cuidado", "Perfumes y aromas", ["perfume", "perfumes", "colonia", "colonias", "fragancia"]),
  rule("Belleza y cuidado", "Uñas y maquillaje", ["maquillaje", "labial", "labiales", "rimel", "sombra de ojos", "esmalte de unas"]),
  rule("Belleza y cuidado", "Higiene personal", ["shampoo", "acondicionador", "jabon", "jabones", "crema corporal", "desodorante"]),
  rule("Hogar y muebles", "Limpieza y lavandería", ["detergente", "detergentes", "suavitel", "cloro", "jabon de barra", "trapo", "trapeador"]),
  rule("Hogar y muebles", "Muebles y colchones", ["colchon", "colchones", "sillon", "base de cama", "ropero"]),
  rule("Hogar y muebles", "Decoración y textiles", ["cobija", "cobijas", "sabana", "sabanas", "cortina", "cortinas", "almohada", "almohadas", "cuadro", "cuadros", "tapete", "tapetes"]),
];

// ___ROPA___ se afina con la palabra de género que aparezca en el artículo.
const GENDER_SUBS = [
  { words: ["mujer", "mujeres", "dama", "damas", "senora", "senoras"], sub: "Ropa de mujer" },
  { words: ["hombre", "hombres", "caballero", "caballeros"], sub: "Ropa de hombre" },
  { words: ["nino", "ninos", "nina", "ninas", "bebe"], sub: "Ropa de niños" },
];

// --- Reglas de SERVICIO (kind "SERVICE" o texto que hable de servicio) ---
const SERVICE_RULES = [
  rule("Servicios locales", "Reparaciones del hogar", ["plomero", "plomeria", "electricista", "carpintero", "albanil", "destape", "desazolve", "fuga", "fugas", "jardinero", "cerrajero"]),
  rule("Servicios locales", "Limpieza", ["limpieza", "lavanderia", "tintoreria", "lavado de casa", "deep clean"]),
  rule("Servicios locales", "Diseño y marketing", ["diseno", "diseno grafico", "logo", "logotipo", "marketing", "publicidad", "branding", "identidad", "redes sociales"]),
  rule("Servicios locales", "Web y tecnología", ["pagina web", "sitio web", "desarrollo web", "desarrollo de pagina", "programacion", "programador", "seo", "hosting"]),
  rule("Servicios locales", "Clases y tutorías", ["clase", "clases", "tutoria", "tutorias", "curso", "cursos", "capacitacion", "capacitaciones"]),
  rule("Servicios locales", "Eventos y fotografía", ["evento", "eventos", "fotografia", "fotografo", "foto", "fotos", "video", "video de eventos", "sonido", "dj", "karaoke", "animacion", "fiesta", "bodas"]),
  rule("Servicios locales", "Trámites y contabilidad", ["contabilidad", "contador", "tramite", "tramites", "facturacion", "declaracion", "impuestos", "asesoria contable", "seguro social"]),
  rule("Servicios locales", "Transporte y entregas", ["entrega", "entregas", "paqueteria", "mensajeria", "mudanza", "mudanzas", "flete", "fletes", "transporte"]),
  rule("Servicios locales", "", []),
];

// Servicios que ocurren en la casa del cliente (token HOME, no una promesa).
const HOME_SERVICE_WORDS = [
  "plomero", "plomeria", "electricista", "albanil", "destape", "desazolve", "jardinero",
  "limpieza", "lavanderia", "tintoreria", "mudanza", "mudanzas", "entrega", "entregas",
  "paqueteria", "mensajeria", "flete", "fletes", "transporte", "cerrajero", "carpintero",
];

// --- Contexto del NEGOCIO (señal débil: solo categoría, casi nunca sub) ---
const STORE_HINTS = [
  rule("Comida y bebidas", "", ["taqueria", "torteria", "cocina economica", "fonda", "cafeteria", "pizzeria", "rostiseria", "polleria", "comida", "antojitos", "birrieria"]),
  rule("Abarrotes y despensa", "", ["abarrotes", "miscelanea", "tiendita", "fruteria", "carniceria", "cremeria", "panaderia", "tortilleria", "dulceria", "semillas", "dulces"]),
  rule("Moda y accesorios", "Calzado", ["zapateria"]),
  rule("Moda y accesorios", "", ["boutique", "ropa", "vestidos", "sastreria"]),
  rule("Tecnología y accesorios", "", ["celulares", "telefonia", "telefono", "computacion", "electronica", "ciber", "taller de celulares"]),
  rule("Papelería, arte y regalos", "Impresiones y copias", ["imprenta", "serigrafia", "copias", "impresiones"]),
  rule("Papelería, arte y regalos", "", ["papeleria", "escolar", "libreria", "artes graficas", "arte", "regalos"]),
  rule("Belleza y cuidado", "", ["estetica", "barberia", "salon", "unas", "spa", "naturista"]),
  rule("Ferretería y jardín", "", ["ferreteria", "herramientas", "vivero", "jardineria", "pinturas"]),
  rule("Mascotas", "", ["veterinaria", "mascotas", "pet shop", "acuario"]),
  rule("Deportes y aire libre", "", ["bicicleteria", "deportes", "ciclismo", "gimnasio"]),
  rule("Servicios locales", "", ["servicios", "plomero", "plomeria", "electricista", "limpieza", "fotografia", "estudio", "academia", "clases", "asesoria", "taller"]),
  rule("Hogar y muebles", "", ["muebleria", "muebles", "colchones", "decoracion", "blancos"]),
  rule("Bebés y juguetes", "", ["juguetes", "bebes", "papa y bebe"]),
];

const SERVICE_HINT_RES = /\bservici(o|os)\b/;
const SHIP_HINT_RES = /\b(envio|envios|enviar|a domicilio|domicilio|paqueteria)\b/;

function classifyItem(text) {
  for (const r of ITEM_RULES) {
    if (r.words.length && has(text, r.words)) {
      let sub = r.subcategory;
      if (sub === "__ROPA__") {
        const byGender = GENDER_SUBS.find((g) => has(text, g.words));
        sub = byGender ? byGender.sub : "";
      }
      return { category: r.category, subcategory: sub };
    }
  }
  return null;
}

function classifyService(text) {
  for (const r of SERVICE_RULES) if (r.words.length && has(text, r.words)) return { category: r.category, subcategory: r.subcategory };
  return null;
}

function storeHint(text) {
  for (const r of STORE_HINTS) if (r.words.length && has(text, r.words)) return { category: r.category, subcategory: r.subcategory };
  return null;
}

function buildTitle(name, description) {
  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  let title = clean(name);
  if (!title) title = clean(String(description ?? "").split(/\n|[.;]\s/)[0]);
  if (!title) return "";
  if (title.length <= MAX_TITLE) return title;
  const cut = title.slice(0, MAX_TITLE);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > MAX_TITLE / 2 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * Sugerencias deterministas para el listado de un artículo o servicio.
 * Devuelve SIEMPRE { title, category, subcategory, delivery, tip }.
 */
export function suggestCatalogListing({
  name, description, category, subcategory, kind, storeName, tagline, photoCount, shippable,
} = {}) {
  const itemText = norm([name, description, category, subcategory].filter(Boolean).join(" "));
  const storeText = norm([storeName, tagline].filter(Boolean).join(" "));
  const allText = `${itemText} ${storeText}`.trim();

  // 1) Clasificación. Incierto => propuesta vacía (""/"").
  let proposal = null;
  const isServiceKind = kind === "SERVICE" || SERVICE_HINT_RES.test(itemText);
  if (isServiceKind) {
    proposal = classifyService(itemText) || { category: "Servicios locales", subcategory: "" };
  } else {
    proposal = classifyItem(itemText) || classifyService(itemText) || null;
    // El negocio solo da contexto de estante, no de subcategoría del artículo.
    if (!proposal && storeText) {
      const hint = storeHint(storeText);
      if (hint) proposal = { category: hint.category, subcategory: hint.subcategory };
    }
  }
  const outCategory = proposal ? clampLabel(proposal.category) : "";
  const outSubcategory = proposal ? clampLabel(proposal.subcategory) : "";
  const isService = isServiceKind || outCategory === "Servicios locales";

  // 2) Título de búsqueda (solo con lo escrito: nada de inventar adornos).
  const title = buildTitle(name, description);

  // 3) Tokens de entrega: MODES posibles según el texto, nunca una promesa.
  let delivery = [];
  if (isService) {
    delivery = has(allText, HOME_SERVICE_WORDS) || /domicilio/.test(allText) ? ["HOME"] : ["MEET"];
  } else if (allText) {
    delivery = ["MEET"];
    if (shippable === true || SHIP_HINT_RES.test(allText)) delivery.push("HOME");
  }

  // 4) Aviso útil: la foto o el dato que falta (uno solo, el más importante).
  const descLength = norm(description).length;
  let tip = "";
  if (photoCount === 0) {
    tip = isService ? "Sube una foto de tu trabajo: es lo primero que miran." : "Falta la foto: sube una real del producto con buena luz.";
  } else if (photoCount === 1 && !isService) {
    tip = "Agrega una segunda foto: otro ángulo o un detalle cercano.";
  } else if (!outCategory) {
    tip = "No logré clasificarlo: elige tú la categoría y subcategoría.";
  } else if (descLength < 12) {
    tip = isService ? "Aclara qué incluye el servicio y hasta dónde llegas." : "Describe color, medida, sabor o modelo: ayuda a venderlo.";
  } else if (!isService && shippable == null) {
    tip = "Aclara si haces envíos o solo entrega en mano.";
  }

  return { title, category: outCategory, subcategory: outSubcategory, delivery, tip };
}
