// ISyMarket store page: /tienda/<slug> and /pedido/<order id>.
// Every server value is inserted as text or a validated attribute; no innerHTML anywhere.
// The buyer is on a phone and the merchant is not technical: states are never faked.

const $ = (s) => document.querySelector(s);
const main = $("#shop");
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const icon = (name) => h("span", { class: "i i-" + name, "aria-hidden": "true" });
const mxn = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const folio = (id) => String(id || "").slice(-8).toUpperCase();

let toastTimer = null;
function toast(msg, error = false) {
  const t = $("#toast");
  if (!t) return;
  if (toastTimer) clearTimeout(toastTimer);
  t.replaceChildren(...(error ? [icon("alert"), document.createTextNode(" " + msg)] : [document.createTextNode(msg)]));
  t.classList.toggle("error", error);
  t.classList.add("show");
  toastTimer = setTimeout(() => { t.classList.remove("show"); t.classList.remove("error"); }, 5000);
}
function tokenFor(id) { try { return localStorage.getItem("ism.order." + id) || ""; } catch { return ""; } }
function saveToken(id, token) { try { localStorage.setItem("ism.order." + id, token); } catch {} }

async function api(method, path, body, orderId) {
  const headers = { "content-type": "application/json" };
  const token = orderId ? tokenFor(orderId) : "";
  if (token) headers["x-order-token"] = token;
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j.error?.message || r.statusText || "No se pudo completar la solicitud");
    err.status = r.status;
    err.code = j.error?.code;
    throw err;
  }
  return j;
}
const safe = (fn) => async (e) => { e?.preventDefault?.(); try { await fn(e); } catch (err) { if (!err?.silent) toast(err?.message || "No se pudo completar la acción.", true); } };
const setBusy = (button, busy) => { button.disabled = busy; button.setAttribute("aria-busy", busy ? "true" : "false"); };
const validSiteUrl = (value) => { try { const u = new URL(value, location.href); return ["http:", "https:"].includes(u.protocol) ? u.toString() : ""; } catch { return ""; } };
const validRemoteImage = (value) => typeof value === "string" && /^(\/media\/|https?:\/\/)/.test(value) ? value : "";
const validQrImage = (value) => typeof value === "string" && /^(\/media\/|https?:\/\/|data:image\/(png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+)$/.test(value) ? value : "";

let config = { payments_mode: "off" };
const PROMISE = "El dinero va de tu banco a la cuenta del negocio. ISyMarket no lo recibe ni lo guarda.";

/* ---------- shared chrome ---------------------------------------------------------------- */

function setBack(href, label, iconName) {
  const a = $("#back-link");
  if (!a) return;
  if (!href) { a.hidden = true; return; }
  a.hidden = false;
  a.href = href;
  const i = a.querySelector(".i");
  if (i) i.className = "i i-" + iconName;
  const l = $("#back-label");
  if (l) l.textContent = label;
}

function setTitle(el, text) {
  const a = $("#site-link");
  if (!a) return;
  a.textContent = text;
  if (el) a.href = el; else a.removeAttribute("href");
}

function applyMode() {
  const b = $("#mode-banner");
  if (!b) return;
  if (config.payments_mode === "fixture") {
    b.hidden = false;
    b.className = "";
    b.textContent = "Modo prueba: este pago es simulado";
  } else if (config.payments_mode === "off") {
    b.hidden = false;
    b.className = "off";
    b.textContent = "Los cobros están desactivados en esta tienda";
  } else {
    b.hidden = true;
    b.textContent = "";
  }
}

/* ---------- states: never a blank page, never a fake success ----------------------------- */

function stateView({ heading, body, hint, actions = [] }) {
  return h("div", { class: "state-block" },
    h("h2", {}, heading),
    ...body.map((p) => h("p", {}, p)),
    hint ? h("p", { class: "state-hint" }, hint) : null,
    actions.length ? h("div", { class: "state-actions" }, ...actions) : null);
}

function notFoundState() {
  document.title = "Página no encontrada · ISyMarket";
  setTitle(null, "Tienda");
  setBack(null);
  const sub = $("#shop-sub");
  if (sub) sub.textContent = "Esta dirección no abre ninguna tienda.";
  main.replaceChildren(stateView({
    heading: "Página no encontrada",
    body: [
      "Este enlace no corresponde a una tienda publicada. Puede estar mal escrito, o el negocio todavía no la publicó.",
    ],
    hint: "Si el enlace te lo mandó un negocio, pídele que te comparta el suyo de nuevo.",
    actions: [
      h("a", { class: "btn primary", href: "/" }, "Ir a ISyMarket"),
      h("button", { type: "button", class: "ghost", onclick: () => location.reload() }, "Volver a intentar"),
    ],
  }));
  finish();
}

function errorState(isOrder) {
  main.replaceChildren(stateView({
    heading: isOrder ? "No pudimos consultar tu pedido" : "No pudimos cargar la tienda",
    body: ["Revisa tu conexión y vuelve a intentar. Si el problema sigue, avísale al negocio."],
    actions: [h("button", { type: "button", class: "primary", onclick: () => location.reload() }, "Reintentar")],
  }));
  finish();
}

function finish() { main.setAttribute("aria-busy", "false"); }

function orderSkeleton() {
  return h("div", { "aria-hidden": "true" },
    h("p", { class: "skel sk-pill" }),
    h("div", { class: "pay-facts sk-block" },
      h("span", { class: "skel line" }),
      h("span", { class: "skel line big" }),
      h("span", { class: "skel line sm" })),
    h("div", { class: "skel lines-sk" }),
    h("span", { class: "skel sk-cta wide" }));
}

/* ---------- store ----------------------------------------------------------------------- */

function variantKey(sku, variant) {
  if (!variant || !Object.keys(variant).length) return sku;
  return sku + "::" + JSON.stringify(Object.entries(variant).sort(([a], [b]) => a < b ? -1 : 1));
}
function formatVariant(variant) { return variant && Object.keys(variant).length ? Object.entries(variant).map(([k, v]) => `${k}: ${v}`).join(", ") : ""; }
function fieldError(input, message, id) {
  let error = document.getElementById(id);
  if (!error) { error = h("p", { id, class: "field-error" }); input.insertAdjacentElement("afterend", error); }
  error.textContent = message;
  input.classList.add("is-invalid"); input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", id);
}
function clearFieldError(input, id) {
  input.classList.remove("is-invalid"); input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby");
  document.getElementById(id)?.remove();
}

async function store(slug) {
  const cat = await api("GET", `/v1/public/stores/${encodeURIComponent(slug)}`);
  const products = cat.products || [];
  const siteUrl = validSiteUrl(cat.site_url);
  document.title = cat.name + " · Pedido";
  setTitle(siteUrl || null, cat.name);
  if (siteUrl) setBack(siteUrl, "Ver la tienda publicada", "ext");
  const sub = $("#shop-sub");
  if (sub) sub.textContent = cat.tagline || "Haz tu pedido y paga con CoDi";

  const want = new URLSearchParams(location.search).get("sku");
  const cart = new Map();
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const defaultVariant = (p) => { if (!p.variants?.length) return undefined; const v = {}; for (const g of p.variants) v[g.label] = g.options[0]; return v; };
  if (want && bySku.has(want)) { const p = bySku.get(want); const v = defaultVariant(p); cart.set(variantKey(p.sku, v), { sku: p.sku, product: p, qty: 1, ...(v ? { variant: v } : {}) }); }
  const shipping = cat.shipping || null;
  let deliveryMode = "PICKUP";

  const addrInput = h("input", { type: "text", placeholder: "Calle, número, colonia y referencias", maxlength: "240", autocomplete: "street-address", id: "delivery-address" });
  const deliveryWarn = h("p", { class: "delivery-note", hidden: true });
  const pickupBtn = h("button", { type: "button", "aria-pressed": "true" }, "Recoger en tienda");
  const deliveryBtn = h("button", { type: "button", "aria-pressed": "false" }, "Envío a domicilio");
  const addrWrap = h("div", { hidden: true }, h("label", { for: "delivery-address" }, "Dirección de entrega"), addrInput);
  const subLine = h("small", {});
  const total = h("strong", {}, mxn(0));
  const go = h("button", { class: "primary", disabled: true, type: "button" }, "Pedir y pagar");

  const deliveryLabel = (shipCents) => {
    if (!shipping?.delivery_enabled || deliveryMode !== "DELIVERY") return "Recoger en tienda";
    return shipCents ? `Envío ${mxn(shipCents)}` : "Envío gratis";
  };
  const refresh = () => {
    let subtotal = 0, count = 0, hasNonShippable = false;
    for (const item of cart.values()) { subtotal += item.qty * item.product.price_cents; count += item.qty; if (item.product.shippable === false) hasNonShippable = true; }
    if (shipping?.delivery_enabled) {
      if (hasNonShippable && deliveryMode === "DELIVERY") deliveryMode = "PICKUP";
      deliveryBtn.disabled = hasNonShippable;
      pickupBtn.setAttribute("aria-pressed", String(deliveryMode === "PICKUP")); deliveryBtn.setAttribute("aria-pressed", String(deliveryMode === "DELIVERY"));
      addrWrap.hidden = deliveryMode !== "DELIVERY";
      deliveryWarn.hidden = !(hasNonShippable || shipping.notes);
      deliveryWarn.textContent = hasNonShippable ? "Tu carrito incluye productos que solo se recogen en tienda." : (shipping.notes || "");
    }
    const shipCents = shipping?.delivery_enabled && deliveryMode === "DELIVERY" && subtotal > 0 ? (shipping.free_over_cents != null && subtotal >= shipping.free_over_cents ? 0 : (shipping.flat_fee_cents || 0)) : 0;
    total.textContent = mxn(subtotal + shipCents);
    subLine.textContent = count
      ? `${count} artículo${count === 1 ? "" : "s"} · ${deliveryLabel(shipCents)}`
      : "Elige un producto del catálogo para pagar.";
    go.disabled = subtotal === 0;
  };
  pickupBtn.addEventListener("click", () => { deliveryMode = "PICKUP"; refresh(); });
  deliveryBtn.addEventListener("click", () => { if (!deliveryBtn.disabled) { deliveryMode = "DELIVERY"; refresh(); } });

  const rows = products.map((p) => {
    const selected = defaultVariant(p);
    const currentKey = () => variantKey(p.sku, selected);
    const out = h("output", {}, String(cart.get(currentKey())?.qty || 0));
    const sync = () => { const qty = cart.get(currentKey())?.qty || 0; out.textContent = String(qty); minus.disabled = qty <= 0; plus.disabled = qty >= 99; };
    const set = (d) => { const k = currentKey(), cur = cart.get(k)?.qty || 0, n = Math.max(0, Math.min(99, cur + d)); if (n) cart.set(k, { sku: p.sku, product: p, qty: n, ...(selected ? { variant: { ...selected } } : {}) }); else cart.delete(k); sync(); refresh(); };
    const img = validRemoteImage(p.image_url) ? h("img", { src: validRemoteImage(p.image_url), alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : h("div", { class: "ph", "aria-hidden": "true" }, p.name.slice(0, 1));
    const meta = [h("b", {}, p.name), p.description || p.category ? h("small", {}, p.description || p.category) : null, h("span", {}, mxn(p.price_cents))];
    if (p.shippable === false) meta.push(h("span", { class: "badge-pickup" }, "Solo en tienda"));
    if (p.variants?.length) meta.push(h("div", { class: "variants" }, ...p.variants.map((g) => h("label", {}, g.label, h("select", { "aria-label": `${p.name}, ${g.label}`, onchange: (e) => { selected[g.label] = e.target.value; sync(); refresh(); } }, ...g.options.map((opt) => h("option", { value: opt }, opt)))))));
    const minus = h("button", { type: "button", class: "icon-only", onclick: () => set(-1), "aria-label": "Quitar " + p.name }, icon("minus"));
    const plus = h("button", { type: "button", class: "icon-only", onclick: () => set(1), "aria-label": "Agregar " + p.name }, icon("plus"));
    sync();
    return h("div", { class: "prod" }, img, h("div", { class: "meta" }, ...meta), h("div", { class: "qty" }, minus, out, plus));
  });

  go.addEventListener("click", safe(async () => {
    const items = [...cart.values()].map((it) => ({ sku: it.sku, qty: it.qty, ...(it.variant ? { variant: it.variant } : {}) }));
    const payload = { items };
    if (shipping?.delivery_enabled && deliveryMode === "DELIVERY") {
      const addr = addrInput.value.trim();
      if (addr.length < 5) { fieldError(addrInput, "Escribe una dirección de al menos 5 caracteres.", "delivery-address-error"); addrInput.focus(); return; }
      clearFieldError(addrInput, "delivery-address-error"); payload.delivery = { mode: "DELIVERY", address: addr };
    } else if (shipping?.delivery_enabled) payload.delivery = { mode: "PICKUP" };
    setBusy(go, true);
    try {
      const r = await api("POST", `/v1/public/stores/${encodeURIComponent(slug)}/orders`, payload);
      saveToken(r.order.id, r.order_token);
      location.assign("/pedido/" + encodeURIComponent(r.order.id));
    } finally { setBusy(go, false); }
  }));

  const sections = [];
  if (products.length) {
    sections.push(h("section", { "aria-label": "Catálogo" }, ...rows));
  } else {
    sections.push(stateView({
      heading: "Esta tienda todavía no tiene productos",
      body: [`${cat.name} aún no cargó su catálogo aquí.`],
      hint: "Puedes ver su tienda publicada o escribirle directamente.",
      actions: siteUrl ? [h("a", { class: "btn", href: siteUrl }, "Ver la tienda publicada")] : [],
    }));
  }
  if (shipping?.delivery_enabled) sections.push(h("div", { class: "delivery-box" }, h("strong", {}, "Entrega"), h("div", { class: "delivery-modes" }, pickupBtn, deliveryBtn), deliveryWarn, addrWrap));
  if (products.length) sections.push(h("div", { class: "cart" }, h("div", { class: "cart-summary" }, h("span", { class: "cart-label" }, "Total"), total), go, subLine));
  main.replaceChildren(...sections);
  refresh();
  finish();
}

/* ---------- order ----------------------------------------------------------------------- */

let pollTimer = null, pollDelay = 3000, pollStopped = false, pollTick = 0, currentOrderId = "", currentStatus = "", currentHasOpenPayment = false;
let payBlocker = null;
function stopPolling() { pollStopped = true; if (pollTimer) clearTimeout(pollTimer); pollTimer = null; }
function expiryText(expiresAt) {
  const time = Date.parse(expiresAt || "");
  if (!Number.isFinite(time)) return null;
  return { time, label: () => { const left = Math.max(0, time - Date.now()); return left ? `Vence en ${String(Math.floor(left / 60000)).padStart(2, "0")}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}` : "El código venció"; } };
}
function schedulePoll() {
  if (pollStopped || document.hidden || !currentOrderId) return;
  if (pollTimer) clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    if (document.hidden || pollStopped) return;
    try {
      pollTick += 1;
      let next;
      // Auto-reconcile with pey (GET /transaction/codi/qr/{id} via /refresh) every 2nd tick (~6s) when a payment is open
      if (currentHasOpenPayment && pollTick % 2 === 0) {
        try { next = await api("POST", `/v1/orders/${encodeURIComponent(currentOrderId)}/refresh`, {}, currentOrderId); }
        catch { next = await api("GET", `/v1/orders/${encodeURIComponent(currentOrderId)}`, null, currentOrderId); }
      } else {
        next = await api("GET", `/v1/orders/${encodeURIComponent(currentOrderId)}`, null, currentOrderId);
      }
      pollDelay = 3000;
      const p = next.payment;
      currentHasOpenPayment = Boolean(next.status === "OPEN" && p && ["REQUESTED", "AWAITING_BANK", "UNKNOWN", "CREATING"].includes(p.status));
      if (next.status !== currentStatus) { currentStatus = next.status; await orderPage(currentOrderId); }
      else { updateOrderLive(next); schedulePoll(); }
    } catch { pollDelay = Math.min(10000, pollDelay + 2000); schedulePoll(); }
  }, pollDelay);
}
function updateOrderLive(o) {
  const pill = $("#order-status");
  if (pill) { pill.className = "status-pill " + o.status; pill.textContent = ({ OPEN: "Pendiente de pago", PAID: "Pagado · confirmado por pey", CANCELLED: "Cancelado" }[o.status] || o.status); }
  const expiry = $("#qr-expiry");
  if (expiry) {
    const e = expiryText(o.payment?.expires_at);
    expiry.textContent = e ? e.label() : "Sin fecha de vencimiento";
    const frame = document.querySelector(".qr-frame");
    if (frame && e && e.time <= Date.now()) {
      frame.replaceWith(h("p", { class: "notice notice-warn" }, icon("alert"), h("div", {}, h("b", {}, "Este código QR ya venció."), " Genera uno nuevo para pagar.")));
    }
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (pollTimer) clearTimeout(pollTimer); pollTimer = null; } else if (currentStatus === "OPEN") schedulePoll(); });

function wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) cur = test;
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

async function renderReceiptPng(order, receiptData) {
  const scale = 2;
  const width = 420;
  const pad = 28;
  const inner = width - pad * 2;
  const settlement = order.payment?.settlement || {};
  const paidAt = settlement.verified_at || order.updated_at || new Date().toISOString();
  const dateStr = new Date(paidAt).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
  const methodLabel = settlement.payment_method === "CARD" ? "Tarjeta (pey)" : "CoDi directo (pey)";
  const txId = settlement.transaction_id || receiptData?.receipt?.pey?.transaction_id || "—";
  const hash = String(receiptData?.receipt_sha256 || receiptData?.sha256 || "").slice(0, 16);
  const rows = (order.items || []).map((it) => {
    const v = formatVariant(it.variant);
    return { left: `${it.qty} × ${it.name}${v ? ` (${v})` : ""}`, right: mxn(it.line_cents) };
  });
  if (order.delivery?.mode === "DELIVERY") rows.push({ left: "Envío a domicilio", right: order.shipping_cents ? mxn(order.shipping_cents) : "Gratis" });

  const probe = document.createElement("canvas").getContext("2d");
  probe.font = "400 13px Inter, system-ui, sans-serif";
  const measured = rows.map((r) => ({ ...r, lines: wrapCanvasText(probe, r.left, inner - 92) }));
  const rowsHeight = measured.reduce((acc, r) => acc + r.lines.length * 18 + 10, 0);
  const height = 276 + rowsHeight + 118;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, width, 98);
  ctx.fillStyle = "#34d399";
  ctx.font = "600 11px Inter, system-ui, sans-serif";
  ctx.fillText("COMPROBANTE DE PAGO VERIFICADO", pad, 34);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px Inter, system-ui, sans-serif";
  ctx.fillText(String(order.store?.name || "ISyMarket").slice(0, 28), pad, 64);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "400 12px Inter, system-ui, sans-serif";
  ctx.fillText(`Folio ${folio(order.id)} · ${dateStr}`, pad, 84);

  let y = 122;
  ctx.fillStyle = "#ecfdf5";
  ctx.fillRect(pad, y - 16, inner, 34);
  ctx.strokeStyle = "#047857";
  ctx.fillStyle = "#047857";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(pad + 12, y + 3); ctx.lineTo(pad + 16, y + 7); ctx.lineTo(pad + 23, y - 3); ctx.stroke();
  ctx.font = "600 12px Inter, system-ui, sans-serif";
  ctx.fillText("Pago confirmado por pey · directo al comercio", pad + 30, y + 5);

  y += 42;
  ctx.fillStyle = "#64748b";
  ctx.font = "500 11px Inter, system-ui, sans-serif";
  ctx.fillText("MÉTODO", pad, y);
  ctx.fillText("TRANSACCIÓN PEY", pad + 170, y);
  y += 18;
  ctx.fillStyle = "#0f172a";
  ctx.font = "600 13px Inter, system-ui, sans-serif";
  ctx.fillText(methodLabel, pad, y);
  ctx.fillText(String(txId).slice(0, 24), pad + 170, y);

  y += 20;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width - pad, y); ctx.stroke();

  y += 22;
  ctx.fillStyle = "#64748b";
  ctx.font = "600 11px Inter, system-ui, sans-serif";
  ctx.fillText("DETALLE DEL PEDIDO", pad, y);
  y += 20;
  for (const r of measured) {
    ctx.fillStyle = "#1e293b";
    ctx.font = "400 13px Inter, system-ui, sans-serif";
    r.lines.forEach((line, idx) => ctx.fillText(line, pad, y + idx * 18));
    ctx.font = "600 13px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(r.right, width - pad, y);
    ctx.textAlign = "left";
    y += r.lines.length * 18 + 10;
  }

  y += 4;
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width - pad, y); ctx.stroke();

  y += 28;
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 16px Inter, system-ui, sans-serif";
  ctx.fillText("Total pagado", pad, y);
  ctx.textAlign = "right";
  ctx.font = "700 20px Inter, system-ui, sans-serif";
  ctx.fillText(mxn(order.total_cents), width - pad, y);
  ctx.textAlign = "left";

  y += 34;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, y - 14, width, height - (y - 14));
  ctx.fillStyle = "#64748b";
  ctx.font = "400 11px Inter, system-ui, sans-serif";
  ctx.fillText(hash ? `Verificación SHA-256: ${hash}…` : "Emitido con ISyMarket · CoDi / Pey", pad, y + 8);
  ctx.fillText("0% custodia · El dinero llega directo a la cuenta del comercio", pad, y + 26);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No se pudo generar el comprobante"))), "image/png");
  });
}

function receiptShareText(order, receiptData) {
  const s = order.payment?.settlement || {};
  const hash = String(receiptData?.receipt_sha256 || receiptData?.sha256 || "").slice(0, 12);
  const items = (order.items || []).map((it) => `- ${it.qty} × ${it.name} (${mxn(it.line_cents)})`).join("\n");
  return [
    `Comprobante de pago · ${order.store?.name || "ISyMarket"}`,
    `Folio: ${folio(order.id)}`,
    `Total: ${mxn(order.total_cents)} (${s.payment_method === "CARD" ? "Tarjeta" : "CoDi / Pey"})`,
    s.transaction_id ? `Transacción pey: ${s.transaction_id}` : "",
    hash ? `SHA-256: ${hash}…` : "",
    items ? `\nDetalle:\n${items}` : "",
  ].filter(Boolean).join("\n");
}

function payBlockerCopy(blocker) {
  if (blocker?.code === "PAYOUT_NOT_ELIGIBLE") {
    return {
      title: "Esta tienda todavía no puede recibir pagos con CoDi.",
      detail: "El negocio aún no registró su cuenta bancaria (CLABE) en ISyMarket. Puedes pagar en el mostrador o pedirle al negocio que la registre.",
    };
  }
  return { title: "No se pudo iniciar el pago.", detail: "Vuelve a intentarlo en un momento o paga en el mostrador." };
}

async function orderPage(id) {
  stopPolling(); currentOrderId = id; pollStopped = false; pollTick = 0;
  if (!tokenFor(id)) {
    main.replaceChildren(stateView({
      heading: "Este pedido se abrió en otro dispositivo",
      body: ["Por seguridad, un pedido solo se puede pagar y ver desde el navegador donde se creó."],
      hint: "Si quieres pagarlo, vuelve a la tienda y haz un pedido nuevo.",
      actions: [h("a", { class: "btn", href: "/" }, "Ir a ISyMarket")],
    }));
    finish();
    return;
  }
  const o = await api("GET", `/v1/orders/${encodeURIComponent(id)}`, null, id);
  currentStatus = o.status;
  currentHasOpenPayment = Boolean(o.status === "OPEN" && o.payment && ["REQUESTED", "AWAITING_BANK", "UNKNOWN", "CREATING"].includes(o.payment.status));

  document.title = o.store.name + " · Pedido";
  setTitle(`/s/${encodeURIComponent(o.store.slug)}/`, o.store.name);
  setBack(`/tienda/${encodeURIComponent(o.store.slug)}`, "Volver a la tienda", "back");
  const sub = $("#shop-sub");
  if (sub) sub.replaceChildren(h("span", {}, "Pedido ", h("span", { class: "folio" }, folio(o.id))));

  const itemRows = o.items.map((it) => { const v = formatVariant(it.variant); return h("tr", {}, h("td", {}, `${it.qty} × ${it.name}${v ? ` (${v})` : ""}`), h("td", {}, mxn(it.line_cents))); });
  if (o.delivery?.mode === "DELIVERY") itemRows.push(h("tr", {}, h("td", {}, "Envío a domicilio"), h("td", {}, o.shipping_cents ? mxn(o.shipping_cents) : "Gratis")));
  const lines = h("table", { class: "lines" },
    h("caption", { class: "sr" }, "Resumen del pedido"),
    h("thead", { class: "sr" }, h("tr", {}, h("th", { scope: "col" }, "Producto"), h("th", { scope: "col" }, "Importe"))),
    h("tbody", {}, ...itemRows, h("tr", {}, h("td", {}, h("b", {}, "Total")), h("td", {}, h("b", {}, mxn(o.total_cents))))));

  const statusText = { OPEN: "Pendiente de pago", PAID: "Pagado · confirmado por pey", CANCELLED: "Cancelado" }[o.status] || o.status;
  const pill = h("span", { id: "order-status", class: "status-pill " + o.status, "aria-live": "polite" }, statusText);
  const parts = [h("p", {}, pill)];

  if (o.delivery?.mode === "DELIVERY" && o.delivery.address) parts.push(h("p", { class: "delivery-note" }, `Entrega en: ${o.delivery.address}`));
  else if (o.delivery?.mode === "PICKUP" && o.delivery.pickup_address) parts.push(h("p", { class: "delivery-note" }, `Recoger en tienda: ${o.delivery.pickup_address}`));

  parts.push(lines);

  const payNow = Boolean(o.payment && ["REQUESTED", "AWAITING_BANK", "UNKNOWN", "CREATING"].includes(o.payment.status));
  if (o.status === "OPEN" && !payNow) {
    parts.push(h("div", { class: "pay-facts" },
      h("p", { class: "pay-store" }, "Le estás pagando a ", h("strong", {}, o.store.name)),
      h("p", { class: "pay-amount" }, mxn(o.total_cents)),
      h("p", { class: "pay-where" }, PROMISE)));
  }

  if (o.status === "PAID") {
    const s = o.payment?.settlement;
    parts.push(h("p", { class: "settle" }, `Pago ${s?.payment_method === "CARD" ? "con tarjeta" : "con CoDi"} verificado por pey. Transacción `, h("span", { class: "folio" }, s?.transaction_id || "sin registrar"), "."));
    const slug = (o.store?.slug || "tienda").replace(/[^a-z0-9-]/gi, "");
    const file = `comprobante-${slug}-${folio(o.id)}.png`;
    const getReceipt = () => api("GET", `/v1/orders/${encodeURIComponent(id)}/receipt`, null, id).catch(() => null);
    const dlPng = h("button", {
      type: "button", class: "primary",
      onclick: safe(async (e) => {
        setBusy(e.currentTarget, true);
        try {
          const r = await getReceipt();
          const blob = await renderReceiptPng(o, r);
          const url = URL.createObjectURL(blob);
          const a = h("a", { href: url, download: file });
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast("Comprobante PNG descargado");
        } finally { setBusy(e.currentTarget, false); }
      }),
    }, "Descargar comprobante (PNG)");
    const shareWa = h("button", {
      type: "button",
      onclick: safe(async (e) => {
        setBusy(e.currentTarget, true);
        try {
          const r = await getReceipt();
          const text = receiptShareText(o, r);
          const blob = await renderReceiptPng(o, r);
          const f = new File([blob], file, { type: "image/png" });
          if (navigator.canShare && navigator.canShare({ files: [f] })) {
            await navigator.share({ files: [f], title: `Comprobante ${o.store.name}`, text });
          } else {
            const url = URL.createObjectURL(blob);
            const a = h("a", { href: url, download: file });
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
            toast("Comprobante descargado y listo para enviar por WhatsApp");
          }
        } finally { setBusy(e.currentTarget, false); }
      }),
    }, "Compartir por WhatsApp");
    const dlJson = h("button", {
      type: "button", class: "ghost",
      onclick: safe(async (e) => {
        setBusy(e.currentTarget, true);
        try {
          const r = await api("GET", `/v1/orders/${encodeURIComponent(id)}/receipt`, null, id);
          const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = h("a", { href: url, download: `recibo-${id}.json` });
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 0);
        } finally { setBusy(e.currentTarget, false); }
      }),
    }, "Recibo verificable (JSON)");
    parts.push(h("div", { class: "receipt-actions" }, dlPng, shareWa, dlJson));
  } else if (o.status === "OPEN") {
    const p = o.payment, open = p && ["REQUESTED", "AWAITING_BANK", "UNKNOWN", "CREATING"].includes(p.status);
    if (!open) {
      if (payBlocker) {
        const copy = payBlockerCopy(payBlocker);
        parts.push(h("div", { class: "notice notice-warn" }, icon("alert"), h("div", {}, h("b", {}, copy.title), " ", copy.detail)));
        parts.push(h("div", { class: "pay-choices" }, h("button", { type: "button", class: "choice choice-retry", onclick: () => { payBlocker = null; orderPage(id).catch((err) => toast(err?.message || "No se pudo recargar el pedido.", true)); } }, h("span", { class: "choice-text" }, h("span", { class: "choice-title" }, "Intentar de nuevo"), h("span", { class: "choice-desc" }, "Volver a cargar las formas de pago")))));
      } else if (config.payments_mode === "off") {
        parts.push(h("div", { class: "notice notice-info" }, icon("alert"), h("div", {}, h("b", {}, "Los cobros con CoDi no están activos."), " Este pedido quedó registrado, pero no se puede cobrar desde aquí.")));
      } else {
        const phone = h("input", { inputmode: "numeric", maxlength: "10", placeholder: "10 dígitos", autocomplete: "tel", id: "codi-phone" });
        const withPayment = (button, fn) => {
          button.addEventListener("click", safe(async (e) => {
            const btn = e.currentTarget;
            setBusy(btn, true);
            try {
              await fn();
              payBlocker = null;
              await orderPage(id);
            } catch (err) {
              payBlocker = { code: err?.code, message: err?.message };
              await orderPage(id).catch(() => {});
              err.silent = true;
              throw err;
            } finally { setBusy(btn, false); }
          }));
          return button;
        };
        const qr = withPayment(h("button", { type: "button", class: "choice choice-on" }, icon("qr"), h("span", { class: "choice-text" }, h("span", { class: "choice-title" }, "Pagar con CoDi"), h("span", { class: "choice-desc" }, "Muestra un código QR para escanear con tu app del banco"))), () => api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "QR" }, id));
        const pnBtn = withPayment(h("button", { type: "button", "aria-label": "Enviar cobro CoDi a mi celular" }, "Enviar cobro"), () => {
          const value = phone.value.trim();
          if (!/^\d{10}$/.test(value)) { fieldError(phone, "Escribe un celular de exactamente 10 dígitos.", "codi-phone-error"); phone.focus(); const bad = new Error("Corrige el celular para continuar."); bad.silent = true; throw bad; }
          clearFieldError(phone, "codi-phone-error");
          return api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "PN", phone_number: value }, id);
        });
        const link = withPayment(h("button", { type: "button", class: "choice" }, icon("card"), h("span", { class: "choice-text" }, h("span", { class: "choice-title" }, "Pagar con tarjeta"), h("span", { class: "choice-desc" }, "Se abre el sitio seguro de pey"))), async () => { await api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "LINK" }, id); });
        parts.push(h("div", { class: "pay-choices" }, qr, h("div", { class: "choice-field" }, icon("phone"), h("div", { class: "choice-text" }, h("label", { for: "codi-phone" }, "Cobro CoDi a mi celular"), h("span", { class: "choice-desc" }, "Te llega una solicitud de cobro a tu app del banco."), h("div", { class: "pn" }, phone, pnBtn))), link));
      }
    } else {
      const expiry = expiryText(p.expires_at);
      const dead = !expiry || expiry.time <= Date.now();
      if (p.method === "QR" && validQrImage(p.qr_image) && !dead) {
        parts.push(h("div", { class: "qr-block" },
          h("p", { class: "qr-store" }, `CoDi · ${o.store.name}`),
          h("p", { class: "qr-amount" }, mxn(o.total_cents)),
          h("div", { class: "qr-frame" }, h("img", { class: "qr", src: p.qr_image, alt: `Código QR CoDi de ${o.store.name} por ${mxn(o.total_cents)}` })),
          h("p", { id: "qr-expiry", class: "qr-expiry", "aria-live": "polite" }, expiry ? expiry.label() : "Sin fecha de vencimiento"),
          h("p", { class: "qr-state" }, "Verificando el pago con pey cada pocos segundos. No cierres esta página."),
          h("p", { class: "qr-where" }, PROMISE)));
      }
      if (p.method === "QR" && dead) {
        parts.push(h("div", { class: "notice notice-warn" }, icon("alert"), h("div", {}, h("b", {}, "Este código QR ya venció."), " Ningún banco puede cobrarlo. Genera uno nuevo para pagar el pedido.")));
        parts.push(h("button", { type: "button", class: "primary", onclick: safe(async (e) => { setBusy(e.currentTarget, true); try { await api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "QR" }, id); await orderPage(id); } finally { setBusy(e.currentTarget, false); } }) }, "Generar un código nuevo"));
      }
      if (p.method === "PN") parts.push(h("p", {}, "Te mandamos una solicitud de cobro CoDi a tu celular. Ábrela en la app de tu banco y apruébala."), h("p", { class: "qr-where" }, PROMISE));
      if (p.method === "LINK") {
        if (/^https:\/\//.test(p.link_url || "")) parts.push(h("p", {}, h("a", { class: "btn primary", href: p.link_url, rel: "noopener" }, "Ir a pagar con tarjeta")));
        else parts.push(h("p", { class: "qr-state" }, "Link de pago en modo prueba: ", p.link_url || "sin link"));
        parts.push(h("p", { class: "qr-where" }, PROMISE));
      }
      if (!p.live) {
        parts.push(h("div", { class: "notice notice-warn" }, icon("alert"), h("div", {}, h("b", {}, "Modo prueba."), " Este pago es simulado: ningún banco cobra de verdad.")));
        parts.push(h("button", { type: "button", onclick: safe(async (e) => { setBusy(e.currentTarget, true); try { await api("POST", `/v1/dev/fixture/orders/${encodeURIComponent(id)}/pay`, {}, id); await orderPage(id); } finally { setBusy(e.currentTarget, false); } }) }, "Simular pago (fixture)"));
      }
      parts.push(h("button", { type: "button", class: "ghost", onclick: safe(async (e) => { setBusy(e.currentTarget, true); try { await api("POST", `/v1/orders/${encodeURIComponent(id)}/refresh`, {}, id); await orderPage(id); } finally { setBusy(e.currentTarget, false); } }) }, "Ya pagué: verificar con pey"));
    }
  } else if (o.status === "CANCELLED") {
    parts.push(h("div", { class: "notice notice-info" }, icon("alert"), h("div", {}, h("b", {}, "Este pedido se canceló."), " No se cobró nada. Puedes hacer un pedido nuevo cuando quieras.")));
    parts.push(h("div", { class: "state-actions" }, h("a", { class: "btn", href: `/tienda/${encodeURIComponent(o.store.slug)}` }, "Volver a la tienda")));
  }

  main.replaceChildren(...parts);
  finish();
  if (o.status === "OPEN") schedulePoll(); else stopPolling();
}

/* ---------- boot ------------------------------------------------------------------------ */

let isOrderPage = false;
(async () => {
  const m = location.pathname.match(/^\/(tienda|pedido)\/([A-Za-z0-9_-]+)$/);
  isOrderPage = m?.[1] === "pedido";
  if (!m) { notFoundState(); return; }
  if (isOrderPage) {
    main.replaceChildren(orderSkeleton());
  } else {
    setBack(`/s/${encodeURIComponent(m[2])}/`, "Ver la tienda publicada", "ext");
  }
  try { config = await api("GET", "/v1/config"); } catch {}
  applyMode();
  try {
    if (isOrderPage) await orderPage(m[2]); else await store(m[2]);
  } catch (err) {
    if (err?.status === 404) notFoundState();
    else errorState(isOrderPage);
  }
})();
