// ISyMarket store page: /tienda/<slug> (choose products, order) and /pedido/<order id> (pay, status).
// Everything from the server is inserted as text. The order token lives only in this browser.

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
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 3500); }
const tokenFor = (id) => localStorage.getItem("ism.order." + id) || "";

async function api(method, path, body, orderId) {
  const headers = { "content-type": "application/json" };
  if (orderId && tokenFor(orderId)) headers["x-order-token"] = tokenFor(orderId);
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  return j;
}
const safe = (fn) => async (e) => { e?.preventDefault?.(); try { await fn(e); } catch (err) { toast("⚠ " + err.message); } };

let config = { payments_mode: "off" };

function variantKey(sku, variant) {
  if (!variant || !Object.keys(variant).length) return sku;
  const entries = Object.entries(variant).sort(([a], [b]) => (a < b ? -1 : 1));
  return sku + "::" + JSON.stringify(entries);
}

function formatVariant(variant) {
  if (!variant || !Object.keys(variant).length) return "";
  return Object.entries(variant).map(([k, v]) => `${k}: ${v}`).join(", ");
}

async function store(slug) {
  const cat = await api("GET", `/v1/public/stores/${encodeURIComponent(slug)}`);
  document.title = cat.name + " · Pedido";
  $("#site-link").textContent = cat.name;
  $("#site-link").href = cat.site_url;
  $("#shop-sub").textContent = cat.tagline || "Haz tu pedido y paga con CoDi";
  const want = new URLSearchParams(location.search).get("sku");
  // cart: key -> { sku, product, qty, variant? }
  const cart = new Map();
  const bySku = new Map(cat.products.map((p) => [p.sku, p]));
  const defaultVariant = (p) => {
    if (!p.variants?.length) return undefined;
    const v = {};
    for (const g of p.variants) v[g.label] = g.options[0];
    return v;
  };
  if (want && bySku.has(want)) {
    const p = bySku.get(want);
    const v = defaultVariant(p);
    cart.set(variantKey(p.sku, v), { sku: p.sku, product: p, qty: 1, ...(v ? { variant: v } : {}) });
  }

  const shipping = cat.shipping || null;
  let deliveryMode = "PICKUP";
  const addrInput = h("input", { type: "text", placeholder: "Calle, número, colonia y referencias", maxlength: "240", "aria-label": "Dirección de entrega" });
  const deliveryWarn = h("p", { class: "delivery-note", hidden: true });
  const pickupBtn = h("button", { type: "button", class: "on" }, "Recoger en tienda");
  const deliveryBtn = h("button", { type: "button" }, "Envío a domicilio");
  const addrWrap = h("div", { hidden: true }, addrInput);

  const subLine = h("small", {});
  const total = h("strong", {}, mxn(0));
  const go = h("button", { class: "primary", disabled: true }, "Pedir y pagar");

  const refresh = () => {
    let subtotal = 0;
    let hasNonShippable = false;
    for (const item of cart.values()) {
      subtotal += item.qty * item.product.price_cents;
      if (item.product.shippable === false) hasNonShippable = true;
    }
    if (shipping?.delivery_enabled) {
      if (hasNonShippable && deliveryMode === "DELIVERY") deliveryMode = "PICKUP";
      deliveryBtn.disabled = hasNonShippable;
      pickupBtn.classList.toggle("on", deliveryMode === "PICKUP");
      deliveryBtn.classList.toggle("on", deliveryMode === "DELIVERY");
      addrWrap.hidden = deliveryMode !== "DELIVERY";
      if (hasNonShippable) {
        deliveryWarn.hidden = false;
        deliveryWarn.textContent = "Tu carrito incluye productos solo para recoger en tienda.";
      } else {
        deliveryWarn.hidden = !shipping.notes;
        deliveryWarn.textContent = shipping.notes || "";
      }
    }
    let shipCents = 0;
    if (shipping?.delivery_enabled && deliveryMode === "DELIVERY" && subtotal > 0) {
      shipCents = shipping.free_over_cents != null && subtotal >= shipping.free_over_cents ? 0 : (shipping.flat_fee_cents || 0);
    }
    const grand = subtotal + shipCents;
    total.textContent = mxn(grand);
    if (shipping?.delivery_enabled && deliveryMode === "DELIVERY" && subtotal > 0) {
      subLine.textContent = `Subtotal ${mxn(subtotal)} + Envío ${shipCents === 0 ? "Gratis" : mxn(shipCents)}`;
    } else if (subtotal > 0) {
      subLine.textContent = "Recoger en tienda · sin costo de envío";
    } else {
      subLine.textContent = "";
    }
    go.disabled = subtotal === 0;
  };

  pickupBtn.addEventListener("click", () => { deliveryMode = "PICKUP"; refresh(); });
  deliveryBtn.addEventListener("click", () => { if (!deliveryBtn.disabled) { deliveryMode = "DELIVERY"; refresh(); } });

  const rows = cat.products.map((p) => {
    const selected = defaultVariant(p);
    const currentKey = () => variantKey(p.sku, selected);
    const out = h("output", {}, String(cart.get(currentKey())?.qty || 0));
    const syncOut = () => { out.textContent = String(cart.get(currentKey())?.qty || 0); };
    const set = (d) => {
      const k = currentKey();
      const cur = cart.get(k)?.qty || 0;
      const n = Math.max(0, Math.min(99, cur + d));
      if (n) cart.set(k, { sku: p.sku, product: p, qty: n, ...(selected ? { variant: { ...selected } } : {}) });
      else cart.delete(k);
      syncOut();
      refresh();
    };
    const img = /^(\/media\/|https?:\/\/)/.test(p.image_url)
      ? h("img", { src: p.image_url, alt: "", loading: "lazy", referrerpolicy: "no-referrer" })
      : h("div", { class: "ph" }, p.name.slice(0, 1));
    const metaKids = [
      h("b", {}, p.name),
      h("small", {}, p.description || p.category || ""),
      h("span", {}, mxn(p.price_cents)),
    ];
    if (p.shippable === false) {
      metaKids.push(h("span", { class: "badge-pickup" }, "Solo en tienda"));
    }
    if (p.variants?.length) {
      const vRow = h("div", { class: "variants" }, ...p.variants.map((g) => {
        const sel = h("select", {
          "aria-label": `${p.name} ${g.label}`,
          onchange: (e) => { selected[g.label] = e.target.value; syncOut(); },
        }, ...g.options.map((opt) => h("option", { value: opt }, opt)));
        return h("label", {}, `${g.label}:`, sel);
      }));
      metaKids.push(vRow);
    }
    return h("div", { class: "prod" }, img,
      h("div", { class: "meta" }, ...metaKids),
      h("div", { class: "qty" }, h("button", { onclick: () => set(-1), "aria-label": "Quitar " + p.name }, "−"), out, h("button", { onclick: () => set(1), "aria-label": "Agregar " + p.name }, "+")));
  });

  const sections = [cat.products.length ? h("section", {}, ...rows) : h("p", {}, "Esta tienda aún no tiene productos.")];
  if (shipping?.delivery_enabled) {
    const feeDesc = shipping.flat_fee_cents === 0
      ? "Envío gratis"
      : shipping.free_over_cents != null
        ? `Envío ${mxn(shipping.flat_fee_cents)} (gratis desde ${mxn(shipping.free_over_cents)})`
        : `Envío ${mxn(shipping.flat_fee_cents)}`;
    deliveryBtn.textContent = `Envío a domicilio · ${feeDesc}`;
    const infoParts = [];
    if (shipping.zones?.length) infoParts.push(`Zonas: ${shipping.zones.join(", ")}`);
    if (shipping.pickup_address) infoParts.push(`Recolección: ${shipping.pickup_address}`);
    sections.push(h("div", { class: "delivery-box" },
      h("strong", {}, "Entrega"),
      h("div", { class: "delivery-modes" }, pickupBtn, deliveryBtn),
      infoParts.length ? h("p", { class: "delivery-note" }, infoParts.join(" · ")) : null,
      deliveryWarn,
      addrWrap,
    ));
  }

  go.addEventListener("click", safe(async () => {
    const items = [...cart.values()].map((it) => ({ sku: it.sku, qty: it.qty, ...(it.variant ? { variant: it.variant } : {}) }));
    const payload = { items };
    if (shipping?.delivery_enabled) {
      if (deliveryMode === "DELIVERY") {
        const addr = addrInput.value.trim();
        if (addr.length < 5) throw new Error("Escribe tu dirección de entrega (calle, número y colonia).");
        payload.delivery = { mode: "DELIVERY", address: addr };
      } else {
        payload.delivery = { mode: "PICKUP" };
      }
    }
    const r = await api("POST", `/v1/public/stores/${encodeURIComponent(slug)}/orders`, payload);
    localStorage.setItem("ism.order." + r.order.id, r.order_token);
    location.assign("/pedido/" + r.order.id);
  }));

  sections.push(h("div", { class: "cart" }, h("div", { class: "cart-summary" }, h("span", {}, "Total: ", total), subLine), go));
  main.replaceChildren(...sections);
  refresh();
}

let poll = null;
async function orderPage(id) {
  if (!tokenFor(id)) {
    main.replaceChildren(h("p", {}, "Este pedido se abrió en otro dispositivo. Por seguridad sólo se puede ver desde el navegador donde se creó."));
    return;
  }
  const o = await api("GET", `/v1/orders/${id}`, null, id);
  document.title = o.store.name + " · Pedido";
  $("#site-link").textContent = o.store.name;
  $("#site-link").href = `/s/${o.store.slug}/`;
  $("#shop-sub").textContent = "Pedido " + o.id.slice(-8);
  const itemRows = o.items.map((it) => {
    const vText = formatVariant(it.variant);
    return h("tr", {}, h("td", {}, `${it.qty} × ${it.name}${vText ? ` (${vText})` : ""}`), h("td", {}, mxn(it.line_cents)));
  });
  if (o.delivery?.mode === "DELIVERY") {
    itemRows.push(h("tr", {}, h("td", {}, "Envío a domicilio"), h("td", {}, o.shipping_cents ? mxn(o.shipping_cents) : "Gratis")));
  }
  const lines = h("table", { class: "lines" }, ...itemRows,
    h("tr", {}, h("td", {}, h("b", {}, "Total")), h("td", {}, h("b", {}, mxn(o.total_cents)))));
  const pill = h("span", { class: "status-pill " + o.status }, { OPEN: "Pendiente de pago", PAID: "Pagado (confirmado por pey)", CANCELLED: "Cancelado" }[o.status] || o.status);
  const parts = [h("p", {}, pill)];
  if (o.delivery?.mode === "DELIVERY" && o.delivery?.address) {
    parts.push(h("p", { class: "delivery-note" }, `Entrega en: ${o.delivery.address}`));
  } else if (o.delivery?.mode === "PICKUP" && o.delivery?.pickup_address) {
    parts.push(h("p", { class: "delivery-note" }, `Recoger en tienda: ${o.delivery.pickup_address}`));
  }
  parts.push(lines);

  if (o.status === "PAID") {
    const s = o.payment?.settlement;
    parts.push(h("p", {}, `Pago ${s?.payment_method === "CARD" ? "con tarjeta" : "CoDi"} verificado. Transacción pey ${s?.transaction_id || ""}.`));
    parts.push(h("button", { onclick: safe(async () => {
      const r = await api("GET", `/v1/orders/${id}/receipt`, null, id);
      const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
      const a = h("a", { href: URL.createObjectURL(blob), download: `recibo-${id}.json` }); a.click();
    }) }, "Descargar recibo"));
    if (poll) clearInterval(poll);
  } else if (o.status === "OPEN") {
    const p = o.payment;
    const open = p && ["REQUESTED", "AWAITING_BANK", "UNKNOWN", "CREATING"].includes(p.status);
    if (!open) {
      if (config.payments_mode === "off") parts.push(h("p", {}, "Los cobros no están activos en este servidor."));
      else {
        const phone = h("input", { inputmode: "numeric", maxlength: "10", placeholder: "Celular a 10 dígitos", "aria-label": "Celular" });
        parts.push(h("div", { class: "pay-options" },
          h("button", { class: "primary", onclick: safe(async () => { await api("POST", `/v1/orders/${id}/pay`, { method: "QR" }, id); render(); }) }, h("span", { class: "i i-qr", "aria-hidden": "true" }), "Pagar con CoDi (QR para escanear con la app de tu banco)"),
          h("div", { class: "pn" }, phone, h("button", { onclick: safe(async () => { await api("POST", `/v1/orders/${id}/pay`, { method: "PN", phone_number: phone.value.replace(/\D/g, "") }, id); render(); }) }, h("span", { class: "i i-phone", "aria-hidden": "true" }), "Enviar cobro CoDi a mi celular")),
          h("button", { onclick: safe(async () => { await api("POST", `/v1/orders/${id}/pay`, { method: "LINK" }, id); render(); }) }, h("span", { class: "i i-card", "aria-hidden": "true" }), "Pagar con tarjeta (página segura de pey)"),
        ));
      }
    } else {
      if (p.method === "QR" && p.qr_image) parts.push(h("div", { class: "qr-box" }, h("img", { src: p.qr_image, alt: "Código QR CoDi" }), h("p", {}, "Escanéalo con la app de tu banco (CoDi). Vence: " + new Date(p.expires_at).toLocaleTimeString("es-MX"))));
      if (p.method === "PN") parts.push(h("p", {}, "Te enviamos una solicitud de cobro CoDi. Ábrela en la app de tu banco y apruébala."));
      if (p.method === "LINK") {
        if (/^https:\/\//.test(p.link_url)) parts.push(h("p", {}, h("a", { class: "button primary", href: p.link_url, rel: "noopener" }, "Ir a pagar con tarjeta")));
        else parts.push(h("p", {}, "Link de pago de prueba (fixture): " + p.link_url));
      }
      if (!p.live) parts.push(h("p", { class: "banner" }, "Modo prueba (fixture): ningún banco cobra de verdad."),
        h("button", { onclick: safe(async () => { await api("POST", `/v1/dev/fixture/orders/${id}/pay`, {}, id); render(); }) }, "Simular pago (fixture)"));
      parts.push(h("button", { class: "ghost", onclick: safe(async () => { await api("POST", `/v1/orders/${id}/refresh`, {}, id); render(); }) }, "Ya pagué: verificar con pey"));
      if (!poll) poll = setInterval(() => render().catch(() => {}), 5000);
    }
  }
  main.replaceChildren(...parts);
}

let render = async () => {};
(async () => {
  try { config = await api("GET", "/v1/config"); } catch {}
  if (config.payments_mode === "fixture") { const b = $("#mode-banner"); b.hidden = false; b.textContent = "Modo prueba: pagos simulados con el fixture de pey."; }
  const m = location.pathname.match(/^\/(tienda|pedido)\/([A-Za-z0-9_-]+)$/);
  if (!m) { main.textContent = "Página no encontrada"; return; }
  render = safe(m[1] === "tienda" ? () => store(m[2]) : () => orderPage(m[2]));
  await render();
})();
