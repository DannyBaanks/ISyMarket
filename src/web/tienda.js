// ISyMarket store page: /tienda/<slug> and /pedido/<order id>.
// All server values are inserted as text or validated attributes; no innerHTML.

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
const mxn = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
let toastTimer = null;
function toast(msg, error = false) {
  const t = $("#toast");
  if (!t) return;
  if (toastTimer) clearTimeout(toastTimer);
  t.textContent = msg;
  t.classList.toggle("error", error);
  t.classList.add("show");
  toastTimer = setTimeout(() => { t.classList.remove("show"); t.classList.remove("error"); }, 3500);
}
function tokenFor(id) { try { return localStorage.getItem("ism.order." + id) || ""; } catch { return ""; } }
function saveToken(id, token) { try { localStorage.setItem("ism.order." + id, token); } catch {} }

async function api(method, path, body, orderId) {
  const headers = { "content-type": "application/json" };
  const token = orderId ? tokenFor(orderId) : "";
  if (token) headers["x-order-token"] = token;
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || r.statusText || "No se pudo completar la solicitud");
  return j;
}
const safe = (fn) => async (e) => { e?.preventDefault?.(); try { await fn(e); } catch (err) { toast("⚠ " + (err?.message || "Error inesperado"), true); } };
const setBusy = (button, busy) => { button.disabled = busy; button.setAttribute("aria-busy", busy ? "true" : "false"); };
const validSiteUrl = (value) => { try { const u = new URL(value); return ["http:", "https:"].includes(u.protocol) ? u.toString() : "#"; } catch { return "#"; } };
const validRemoteImage = (value) => typeof value === "string" && /^(\/media\/|https?:\/\/)/.test(value) ? value : "";
const validQrImage = (value) => typeof value === "string" && /^(\/media\/|https?:\/\/|data:image\/(png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+)$/.test(value) ? value : "";

let config = { payments_mode: "off" };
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
  document.title = cat.name + " · Pedido";
  $("#site-link").textContent = cat.name;
  $("#site-link").href = validSiteUrl(cat.site_url);
  $("#shop-sub").textContent = cat.tagline || "Haz tu pedido y paga con CoDi";
  const want = new URLSearchParams(location.search).get("sku");
  const cart = new Map();
  const bySku = new Map((cat.products || []).map((p) => [p.sku, p]));
  const defaultVariant = (p) => { if (!p.variants?.length) return undefined; const v = {}; for (const g of p.variants) v[g.label] = g.options[0]; return v; };
  if (want && bySku.has(want)) { const p = bySku.get(want); const v = defaultVariant(p); cart.set(variantKey(p.sku, v), { sku: p.sku, product: p, qty: 1, ...(v ? { variant: v } : {}) }); }
  const shipping = cat.shipping || null;
  let deliveryMode = "PICKUP";
  const addrInput = h("input", { type: "text", placeholder: "Calle, número, colonia y referencias", maxlength: "240", autocomplete: "street-address", id: "delivery-address" });
  const deliveryWarn = h("p", { class: "delivery-note", hidden: true });
  const pickupBtn = h("button", { type: "button", class: "on", "aria-pressed": "true" }, "Recoger en tienda");
  const deliveryBtn = h("button", { type: "button", "aria-pressed": "false" }, "Envío a domicilio");
  const addrWrap = h("div", { hidden: true }, h("label", { for: "delivery-address" }, "Dirección de entrega"), addrInput);
  const subLine = h("small", {}), total = h("strong", {}, mxn(0));
  const go = h("button", { class: "primary", disabled: true, type: "button" }, "Pedir y pagar");
  const refresh = () => {
    let subtotal = 0, count = 0, hasNonShippable = false;
    for (const item of cart.values()) { subtotal += item.qty * item.product.price_cents; count += item.qty; if (item.product.shippable === false) hasNonShippable = true; }
    if (shipping?.delivery_enabled) {
      if (hasNonShippable && deliveryMode === "DELIVERY") deliveryMode = "PICKUP";
      deliveryBtn.disabled = hasNonShippable;
      pickupBtn.classList.toggle("on", deliveryMode === "PICKUP"); deliveryBtn.classList.toggle("on", deliveryMode === "DELIVERY");
      pickupBtn.setAttribute("aria-pressed", String(deliveryMode === "PICKUP")); deliveryBtn.setAttribute("aria-pressed", String(deliveryMode === "DELIVERY"));
      addrWrap.hidden = deliveryMode !== "DELIVERY";
      deliveryWarn.hidden = !(hasNonShippable || shipping.notes); deliveryWarn.textContent = hasNonShippable ? "Tu carrito incluye productos solo para recoger en tienda." : (shipping.notes || "");
    }
    const shipCents = shipping?.delivery_enabled && deliveryMode === "DELIVERY" && subtotal > 0 ? (shipping.free_over_cents != null && subtotal >= shipping.free_over_cents ? 0 : (shipping.flat_fee_cents || 0)) : 0;
    total.textContent = mxn(subtotal + shipCents);
    subLine.textContent = count ? `${count} artículo${count === 1 ? "" : "s"} · ${cart.size} variante${cart.size === 1 ? "" : "s"} seleccionada${cart.size === 1 ? "" : "s"} · ${shipping?.delivery_enabled && deliveryMode === "DELIVERY" ? `Envío ${shipCents ? mxn(shipCents) : "gratis"}` : "Recoger en tienda"}` : "";
    go.disabled = subtotal === 0;
  };
  pickupBtn.addEventListener("click", () => { deliveryMode = "PICKUP"; refresh(); });
  deliveryBtn.addEventListener("click", () => { if (!deliveryBtn.disabled) { deliveryMode = "DELIVERY"; refresh(); } });
  const rows = (cat.products || []).map((p) => {
    const selected = defaultVariant(p), currentKey = () => variantKey(p.sku, selected);
    const out = h("output", {}, String(cart.get(currentKey())?.qty || 0));
    const sync = () => { const qty = cart.get(currentKey())?.qty || 0; out.textContent = String(qty); minus.disabled = qty <= 0; plus.disabled = qty >= 99; };
    const set = (d) => { const k = currentKey(), cur = cart.get(k)?.qty || 0, n = Math.max(0, Math.min(99, cur + d)); if (n) cart.set(k, { sku: p.sku, product: p, qty: n, ...(selected ? { variant: { ...selected } } : {}) }); else cart.delete(k); sync(); refresh(); };
    const img = validRemoteImage(p.image_url) ? h("img", { src: validRemoteImage(p.image_url), alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : h("div", { class: "ph", "aria-hidden": "true" }, p.name.slice(0, 1));
    const meta = [h("b", {}, p.name), h("small", {}, p.description || p.category || ""), h("span", {}, mxn(p.price_cents))];
    if (p.shippable === false) meta.push(h("span", { class: "badge-pickup" }, "Solo en tienda"));
    if (p.variants?.length) meta.push(h("div", { class: "variants" }, ...p.variants.map((g) => h("label", {}, `${g.label}:`, h("select", { "aria-label": `${p.name} ${g.label}`, onchange: (e) => { selected[g.label] = e.target.value; sync(); refresh(); } }, ...g.options.map((opt) => h("option", { value: opt }, opt)))))));
    const minus = h("button", { type: "button", onclick: () => set(-1), "aria-label": "Quitar " + p.name }, "−");
    const plus = h("button", { type: "button", onclick: () => set(1), "aria-label": "Agregar " + p.name }, "+");
    sync();
    return h("div", { class: "prod" }, img, h("div", { class: "meta" }, ...meta), h("div", { class: "qty" }, minus, out, plus));
  });
  go.addEventListener("click", safe(async () => {
    const items = [...cart.values()].map((it) => ({ sku: it.sku, qty: it.qty, ...(it.variant ? { variant: it.variant } : {}) }));
    const payload = { items };
    if (shipping?.delivery_enabled && deliveryMode === "DELIVERY") { const addr = addrInput.value.trim(); if (addr.length < 5) { fieldError(addrInput, "Escribe una dirección de al menos 5 caracteres.", "delivery-address-error"); addrInput.focus(); return; } clearFieldError(addrInput, "delivery-address-error"); payload.delivery = { mode: "DELIVERY", address: addr }; }
    else if (shipping?.delivery_enabled) payload.delivery = { mode: "PICKUP" };
    setBusy(go, true); try { const r = await api("POST", `/v1/public/stores/${encodeURIComponent(slug)}/orders`, payload); saveToken(r.order.id, r.order_token); location.assign("/pedido/" + encodeURIComponent(r.order.id)); } finally { setBusy(go, false); }
  }));
  const sections = [(cat.products || []).length ? h("section", {}, ...rows) : h("p", {}, "Esta tienda aún no tiene productos.")];
  if (shipping?.delivery_enabled) sections.push(h("div", { class: "delivery-box" }, h("strong", {}, "Entrega"), h("div", { class: "delivery-modes" }, pickupBtn, deliveryBtn), deliveryWarn, addrWrap));
  sections.push(h("div", { class: "cart" }, h("div", { class: "cart-summary" }, h("span", {}, "Total: ", total), subLine), go));
  main.replaceChildren(...sections); refresh();
}

let pollTimer = null, pollDelay = 3000, pollStopped = false, pollTick = 0, currentOrderId = "", currentStatus = "", currentHasOpenPayment = false;
function stopPolling() { pollStopped = true; if (pollTimer) clearTimeout(pollTimer); pollTimer = null; }
function expiryText(expiresAt) { const time = Date.parse(expiresAt || ""); return Number.isFinite(time) ? { time, label: () => { const left = Math.max(0, time - Date.now()); return left ? `Vence en ${String(Math.floor(left / 60000)).padStart(2, "0")}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}` : "QR expirado"; } } : null; }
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
function updateOrderLive(o) { const pill = $("#order-status"); if (pill) { pill.className = "status-pill " + o.status; pill.textContent = ({ OPEN: "Pendiente de pago", PAID: "Pagado (confirmado por pey)", CANCELLED: "Cancelado" }[o.status] || o.status); } const expiry = $("#qr-expiry"); if (expiry) { const e = expiryText(o.payment?.expires_at); expiry.textContent = e ? e.label() : "Tiempo de vencimiento no disponible"; } }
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

  // Card background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Header band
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
  ctx.fillText(`Folio ${order.id.slice(-8)} · ${dateStr}`, pad, 84);

  // Confirmed pill
  let y = 122;
  ctx.fillStyle = "#ecfdf5";
  ctx.fillRect(pad, y - 16, inner, 34);
  ctx.fillStyle = "#047857";
  ctx.font = "600 12px Inter, system-ui, sans-serif";
  ctx.fillText("✓ Pago confirmado por pey · directo al comercio", pad + 12, y + 5);

  // Meta grid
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

  // Divider
  y += 20;
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(width - pad, y); ctx.stroke();

  // Items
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

  // Total divider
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

  // Footer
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
  const items = (order.items || []).map((it) => `• ${it.qty} × ${it.name} (${mxn(it.line_cents)})`).join("\n");
  return [
    `✅ Comprobante de pago — ${order.store?.name || "ISyMarket"}`,
    `Folio: ${order.id.slice(-8)}`,
    `Total: ${mxn(order.total_cents)} (${s.payment_method === "CARD" ? "Tarjeta" : "CoDi / Pey"})`,
    s.transaction_id ? `Transacción pey: ${s.transaction_id}` : "",
    hash ? `SHA-256: ${hash}…` : "",
    items ? `\nDetalle:\n${items}` : "",
  ].filter(Boolean).join("\n");
}

async function orderPage(id) {
  stopPolling(); currentOrderId = id; pollStopped = false; pollTick = 0;
  if (!tokenFor(id)) { main.replaceChildren(h("p", {}, "Este pedido se abrió en otro dispositivo. Por seguridad sólo se puede ver desde el navegador donde se creó.")); return; }
  const o = await api("GET", `/v1/orders/${encodeURIComponent(id)}`, null, id); currentStatus = o.status;
  currentHasOpenPayment = Boolean(o.status === "OPEN" && o.payment && ["REQUESTED", "AWAITING_BANK", "UNKNOWN", "CREATING"].includes(o.payment.status));
  document.title = o.store.name + " · Pedido"; $("#site-link").textContent = o.store.name; $("#site-link").href = `/s/${encodeURIComponent(o.store.slug)}/`; $("#shop-sub").textContent = "Pedido " + o.id.slice(-8);
  const itemRows = o.items.map((it) => { const v = formatVariant(it.variant); return h("tr", {}, h("td", {}, `${it.qty} × ${it.name}${v ? ` (${v})` : ""}`), h("td", {}, mxn(it.line_cents))); });
  if (o.delivery?.mode === "DELIVERY") itemRows.push(h("tr", {}, h("td", {}, "Envío a domicilio"), h("td", {}, o.shipping_cents ? mxn(o.shipping_cents) : "Gratis")));
  const lines = h("table", { class: "lines" }, h("caption", { class: "sr" }, "Resumen del pedido"), h("thead", { class: "sr" }, h("tr", {}, h("th", { scope: "col" }, "Producto"), h("th", { scope: "col" }, "Importe"))), h("tbody", {}, ...itemRows, h("tr", {}, h("td", {}, h("b", {}, "Total")), h("td", {}, h("b", {}, mxn(o.total_cents))))));
  const pill = h("span", { id: "order-status", class: "status-pill " + o.status, "aria-live": "polite" }, ({ OPEN: "Pendiente de pago", PAID: "Pagado (confirmado por pey)", CANCELLED: "Cancelado" }[o.status] || o.status));
  const parts = [h("p", {}, pill)];
  if (o.delivery?.mode === "DELIVERY" && o.delivery.address) parts.push(h("p", { class: "delivery-note" }, `Entrega en: ${o.delivery.address}`));
  else if (o.delivery?.mode === "PICKUP" && o.delivery.pickup_address) parts.push(h("p", { class: "delivery-note" }, `Recoger en tienda: ${o.delivery.pickup_address}`));
  parts.push(lines);
  if (o.status === "PAID") {
    const s = o.payment?.settlement; parts.push(h("p", {}, `Pago ${s?.payment_method === "CARD" ? "con tarjeta" : "CoDi"} verificado. Transacción pey ${s?.transaction_id || ""}.`));
    const slug = (o.store?.slug || "tienda").replace(/[^a-z0-9-]/gi, "");
    const folio = o.id.slice(-8);
    const getReceipt = () => api("GET", `/v1/orders/${encodeURIComponent(id)}/receipt`, null, id).catch(() => null);
    const dlPng = h("button", {
      type: "button",
      class: "primary",
      onclick: safe(async (e) => {
        setBusy(e.currentTarget, true);
        try {
          const r = await getReceipt();
          const blob = await renderReceiptPng(o, r);
          const url = URL.createObjectURL(blob);
          const a = h("a", { href: url, download: `comprobante-${slug}-${folio}.png` });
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
          const file = new File([blob], `comprobante-${slug}-${folio}.png`, { type: "image/png" });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: `Comprobante ${o.store.name}`, text });
          } else {
            const url = URL.createObjectURL(blob);
            const a = h("a", { href: url, download: `comprobante-${slug}-${folio}.png` });
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
            toast("Comprobante descargado y listo para enviar por WhatsApp");
          }
        } finally { setBusy(e.currentTarget, false); }
      }),
    }, "Compartir por WhatsApp");
    const dlJson = h("button", {
      type: "button",
      class: "ghost",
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
      if (config.payments_mode === "off") parts.push(h("p", {}, "Los cobros no están activos en este servidor."));
      else {
        const phone = h("input", { inputmode: "numeric", maxlength: "10", placeholder: "Celular a 10 dígitos", autocomplete: "tel", id: "codi-phone" });
        const withPayment = (button, fn) => { button.addEventListener("click", safe(async (e) => { setBusy(e.currentTarget, true); try { await fn(); await orderPage(id); } finally { setBusy(e.currentTarget, false); } })); return button; };
        const qr = withPayment(h("button", { type: "button", class: "primary" }, h("span", { class: "i i-qr", "aria-hidden": "true" }), "Pagar con CoDi (QR para escanear con la app de tu banco)"), () => api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "QR" }, id));
        const pn = withPayment(h("button", { type: "button" }, h("span", { class: "i i-phone", "aria-hidden": "true" }), "Enviar cobro CoDi a mi celular"), () => { const value = phone.value.trim(); if (!/^\d{10}$/.test(value)) { fieldError(phone, "Escribe un celular de exactamente 10 dígitos.", "codi-phone-error"); phone.focus(); return Promise.reject(new Error("Corrige el celular para continuar.")); } clearFieldError(phone, "codi-phone-error"); return api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "PN", phone_number: value }, id); });
        const link = withPayment(h("button", { type: "button", class: "btn primary" }, h("span", { class: "i i-card", "aria-hidden": "true" }), "Pagar con tarjeta (página segura de pey)"), async () => { await api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "LINK" }, id); });
        parts.push(h("div", { class: "pay-options" }, qr, h("div", { class: "pn" }, h("label", { for: "codi-phone" }, "Celular"), phone, pn), link));
      }
    } else {
      const expiry = expiryText(p.expires_at);
      if (p.method === "QR" && validQrImage(p.qr_image)) parts.push(h("div", { class: "qr-box" }, h("img", { class: "qr", src: p.qr_image, alt: `Código QR CoDi de ${o.store.name} por ${mxn(o.total_cents)}` }), h("p", { id: "qr-expiry", "aria-live": "polite" }, expiry ? expiry.label() : "Tiempo de vencimiento no disponible"), h("p", { class: "delivery-note" }, "Verificando automáticamente con pey cada pocos segundos…")));
      if (p.method === "QR" && (!expiry || expiry.time <= Date.now())) parts.push(h("p", { class: "banner" }, "Este QR expiró."), h("button", { type: "button", onclick: safe(async (e) => { setBusy(e.currentTarget, true); try { await api("POST", `/v1/orders/${encodeURIComponent(id)}/pay`, { method: "QR" }, id); await orderPage(id); } finally { setBusy(e.currentTarget, false); } }) }, "Generar nuevo QR"));
      if (p.method === "PN") parts.push(h("p", {}, "Te enviamos una solicitud de cobro CoDi. Ábrela en la app de tu banco y apruébala."));
      if (p.method === "LINK") { if (/^https:\/\//.test(p.link_url || "")) parts.push(h("p", {}, h("a", { class: "btn primary", href: p.link_url, rel: "noopener" }, "Ir a pagar con tarjeta"))); else parts.push(h("p", {}, "Link de pago de prueba (fixture): ", p.link_url || "")); }
      if (!p.live) parts.push(h("p", { class: "banner" }, "Modo prueba (fixture): ningún banco cobra de verdad."), h("button", { type: "button", onclick: safe(async (e) => { setBusy(e.currentTarget, true); try { await api("POST", `/v1/dev/fixture/orders/${encodeURIComponent(id)}/pay`, {}, id); await orderPage(id); } finally { setBusy(e.currentTarget, false); } }) }, "Simular pago (fixture)"));
      parts.push(h("button", { type: "button", class: "ghost", onclick: safe(async (e) => { setBusy(e.currentTarget, true); try { await api("POST", `/v1/orders/${encodeURIComponent(id)}/refresh`, {}, id); await orderPage(id); } finally { setBusy(e.currentTarget, false); } }) }, "Ya pagué: verificar con pey"));
    }
  }
  main.replaceChildren(...parts);
  if (o.status === "OPEN") schedulePoll(); else stopPolling();
}

let render = async () => {};
(async () => {
  try { config = await api("GET", "/v1/config"); } catch {}
  if (config.payments_mode === "fixture") { const b = $("#mode-banner"); b.hidden = false; b.textContent = "Modo prueba: pagos simulados con el fixture de pey."; }
  const m = location.pathname.match(/^\/(tienda|pedido)\/([A-Za-z0-9_-]+)$/);
  if (!m) { main.textContent = "Página no encontrada"; return; }
  render = safe(m[1] === "tienda" ? () => store(m[2]) : () => orderPage(m[2]));
  try { await render(); } catch { main.replaceChildren(h("div", { class: "banner error-card" }, h("strong", {}, "No se pudo cargar la tienda."), h("button", { type: "button", onclick: () => location.reload() }, "Reintentar"))); }
})();
