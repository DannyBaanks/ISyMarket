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

async function store(slug) {
  const cat = await api("GET", `/v1/public/stores/${encodeURIComponent(slug)}`);
  document.title = cat.name + " · Pedido";
  $("#site-link").textContent = cat.name;
  $("#site-link").href = cat.site_url;
  $("#shop-sub").textContent = cat.tagline || "Haz tu pedido y paga con CoDi";
  const want = new URLSearchParams(location.search).get("sku");
  const cart = new Map();
  if (want && cat.products.some((p) => p.sku === want)) cart.set(want, 1);
  const total = h("strong", {}, mxn(0));
  const go = h("button", { class: "primary", disabled: true }, "Pedir y pagar");
  const refresh = () => {
    let t = 0;
    for (const p of cat.products) t += (cart.get(p.sku) || 0) * p.price_cents;
    total.textContent = mxn(t);
    go.disabled = t === 0;
  };
  const rows = cat.products.map((p) => {
    const out = h("output", {}, String(cart.get(p.sku) || 0));
    const set = (d) => { const n = Math.max(0, Math.min(99, (cart.get(p.sku) || 0) + d)); n ? cart.set(p.sku, n) : cart.delete(p.sku); out.textContent = String(n); refresh(); };
    const img = /^https?:\/\//.test(p.image_url) ? h("img", { src: p.image_url, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : h("div", { class: "ph" }, p.name.slice(0, 1));
    return h("div", { class: "prod" }, img,
      h("div", { class: "meta" }, h("b", {}, p.name), h("small", {}, p.description || p.category || ""), h("span", {}, mxn(p.price_cents))),
      h("div", { class: "qty" }, h("button", { onclick: () => set(-1), "aria-label": "Quitar " + p.name }, "−"), out, h("button", { onclick: () => set(1), "aria-label": "Agregar " + p.name }, "+")));
  });
  go.addEventListener("click", safe(async () => {
    const items = [...cart].map(([sku, qty]) => ({ sku, qty }));
    const r = await api("POST", `/v1/public/stores/${encodeURIComponent(slug)}/orders`, { items });
    localStorage.setItem("ism.order." + r.order.id, r.order_token);
    location.assign("/pedido/" + r.order.id);
  }));
  main.replaceChildren(
    cat.products.length ? h("section", {}, ...rows) : h("p", {}, "Esta tienda aún no tiene productos."),
    h("div", { class: "cart" }, h("span", {}, "Total: ", total), go),
  );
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
  const lines = h("table", { class: "lines" }, ...o.items.map((it) => h("tr", {}, h("td", {}, `${it.qty} × ${it.name}`), h("td", {}, mxn(it.line_cents)))),
    h("tr", {}, h("td", {}, h("b", {}, "Total")), h("td", {}, h("b", {}, mxn(o.total_cents)))));
  const pill = h("span", { class: "status-pill " + o.status }, { OPEN: "Pendiente de pago", PAID: "Pagado (confirmado por pey)", CANCELLED: "Cancelado" }[o.status] || o.status);
  const parts = [h("p", {}, pill), lines];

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
