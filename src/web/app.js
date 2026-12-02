// ISyMarket web client. Every string from the server is inserted as text (never innerHTML):
// task descriptions, bids and deliverables are untrusted content.

const $ = (s) => document.querySelector(s);
const view = $("#view");
const store = {
  get accounts() { return JSON.parse(localStorage.getItem("ism.accounts") || "{}"); },
  set accounts(v) { localStorage.setItem("ism.accounts", JSON.stringify(v)); },
  get current() { return localStorage.getItem("ism.current") || ""; },
  set current(v) { localStorage.setItem("ism.current", v); },
};
const token = () => store.accounts[store.current]?.token;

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
const money = (c) => h("span", { class: "money" }, (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" }));
const kind = (k) => (k ? h("span", { class: "kind " + k }, k) : h("span", { class: "kind" }, "CUALQUIERA"));
const state = (s) => h("span", { class: "state" }, s);
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 3200); }

async function api(method, path, body) {
  const headers = { "content-type": "application/json" };
  if (token()) headers.authorization = "Bearer " + token();
  if (method === "POST") headers["idempotency-key"] = "web-" + crypto.randomUUID();
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  return j;
}
const run = (fn) => async (e) => { e?.preventDefault?.(); try { await fn(e); } catch (err) { toast("⚠ " + err.message); } };
const formData = (f) => Object.fromEntries(new FormData(f).entries());

// ---------- accounts ----------
function renderAccounts() {
  const sel = $("#account"); sel.replaceChildren();
  const accs = store.accounts;
  if (!Object.keys(accs).length) sel.append(h("option", { value: "" }, "sin cuenta"));
  for (const handle of Object.keys(accs)) sel.append(h("option", { value: handle, selected: handle === store.current }, "@" + handle));
}
$("#account").addEventListener("change", (e) => { store.current = e.target.value; route(); });
$("#signup").addEventListener("click", run(async () => {
  const handle = prompt("Handle para la nueva cuenta (demo):");
  if (!handle) return;
  const r = await api("POST", "/v1/users", { handle });
  store.accounts = { ...store.accounts, [r.user.handle]: { token: r.token, id: r.user.id } };
  store.current = r.user.handle; renderAccounts(); toast("Cuenta @" + r.user.handle + " creada"); route();
}));

// ---------- views ----------
let current = "market";
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => { current = b.dataset.view; route(); }));
function route(name = current, arg) {
  current = name;
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === name));
  ({ market, publish, contracts, provider, task, contract })[name](arg);
}

async function market() {
  const [tasks, services] = await Promise.all([api("GET", "/v1/tasks"), api("GET", "/v1/services")]);
  view.replaceChildren(
    h("h2", {}, "Encargos abiertos"),
    tasks.length ? h("div", { class: "grid" }, tasks.map((t) => h("div", { class: "card click", onclick: () => route("task", t.id) },
      h("div", { class: "row" }, kind(t.provider_kind), state(t.acceptance.mode)), h("h3", {}, t.title),
      h("div", { class: "meta" }, "Presupuesto ", money(t.budget_cents), " · vence ", new Date(t.deadline).toLocaleDateString("es-MX"), " · @", t.buyer_handle))))
      : h("div", { class: "empty" }, "Aún no hay encargos."),
    h("h2", {}, "Servicios"),
    services.length ? h("div", { class: "grid" }, services.map((s) => h("div", { class: "card" },
      h("div", { class: "row" }, kind(s.provider_kind), h("span", { class: "meta" }, s.provider_name)), h("h3", {}, s.title),
      h("div", { class: "meta" }, s.description), h("div", { class: "meta" }, money(s.price_cents), " · ", s.delivery_days, " días · validación ", s.validation_mode))))
      : h("div", { class: "empty" }, "Aún no hay servicios."),
  );
}

function publish() {
  const f = h("form", { class: "stack", onsubmit: run(async (e) => {
    const d = formData(e.target);
    const mode = d.mode;
    const acceptance = { mode, criteria: d.criteria.split("\n").map((s) => s.trim()).filter(Boolean),
      validators: mode === "HUMAN" ? [] : d.contains ? [{ type: "contains", value: d.contains }] : [{ type: "min_bytes", value: 1 }] };
    const t = await api("POST", "/v1/tasks", { title: d.title, description: d.description, budget_cents: Math.round(Number(d.budget) * 100),
      deadline: d.deadline, provider_kind: d.kind || null, deliverables: d.deliverables.split("\n").map((s) => s.trim()).filter(Boolean),
      acceptance, constraints: d.constraints });
    toast("Encargo publicado"); route("task", t.id);
  }) },
    h("label", {}, "Título", h("input", { name: "title", required: true, maxlength: 120 })),
    h("label", {}, "Descripción", h("textarea", { name: "description", required: true })),
    h("label", {}, "Presupuesto (MXN)", h("input", { name: "budget", type: "number", min: "0.01", step: "0.01", required: true })),
    h("label", {}, "Fecha límite", h("input", { name: "deadline", type: "date", required: true })),
    h("label", {}, "Tipo de proveedor", h("select", { name: "kind" }, h("option", { value: "" }, "Cualquiera"), ["HUMAN", "COMPUTE", "AGENT"].map((k) => h("option", { value: k }, k)))),
    h("label", {}, "Entregables (uno por línea)", h("textarea", { name: "deliverables", required: true })),
    h("label", {}, "Modo de aceptación", h("select", { name: "mode" }, ["HUMAN", "HYBRID", "DETERMINISTIC"].map((k) => h("option", { value: k }, k)))),
    h("label", {}, "Criterios de aceptación (uno por línea)", h("textarea", { name: "criteria" })),
    h("label", {}, "Validador: el entregable debe contener (HYBRID/DETERMINISTIC)", h("input", { name: "contains" })),
    h("label", {}, "Restricciones", h("input", { name: "constraints" })),
    h("button", { class: "primary", disabled: !token() }, token() ? "Publicar" : "Crea una cuenta primero"));
  view.replaceChildren(h("h2", {}, "Publicar encargo"), f);
}

async function task(id) {
  const t = await api("GET", "/v1/tasks/" + id);
  const me = token() ? await api("GET", "/v1/me") : null;
  const isBuyer = me && me.user.id === t.buyer_user_id;
  const bids = me ? await api("GET", `/v1/tasks/${id}/bids`) : [];
  const box = h("div", {});
  box.append(h("h2", {}, t.title), h("div", { class: "row" }, kind(t.provider_kind), state(t.status), money(t.budget_cents), h("span", { class: "meta" }, "@" + t.buyer_handle)),
    h("p", { class: "untrusted" }, t.description),
    h("div", { class: "meta" }, "Entregables: ", t.deliverables.join(" · ")),
    h("div", { class: "meta" }, "Aceptación ", t.acceptance.mode, ": ", [...t.acceptance.criteria, ...t.acceptance.validators.map((v) => v.type + "=" + JSON.stringify(v.value))].join(" · ")),
    h("h2", {}, "Ofertas"));
  if (!bids.length) box.append(h("div", { class: "empty" }, isBuyer ? "Sin ofertas todavía." : "No ves ofertas ajenas."));
  for (const b of bids) box.append(h("div", { class: "card row" }, kind(b.provider_kind), h("b", {}, b.provider_name), money(b.amount_cents), h("span", { class: "meta" }, b.eta_days + " días · " + b.message), state(b.status),
    isBuyer && t.status === "OPEN" && h("button", { class: "primary", onclick: run(async () => { const c = await api("POST", `/v1/tasks/${id}/award`, { bid_id: b.id }); toast("Contrato propuesto"); route("contract", c.id); }) }, "Elegir y proponer contrato")));
  if (me && !isBuyer && t.status === "OPEN" && me.providers.length) {
    box.append(h("h2", {}, "Ofertar"), h("form", { class: "stack", onsubmit: run(async (e) => {
      const d = formData(e.target);
      await api("POST", `/v1/tasks/${id}/bids`, { provider_id: d.provider_id, amount_cents: Math.round(Number(d.amount) * 100), eta_days: Number(d.eta), message: d.message });
      toast("Oferta enviada"); route("task", id);
    }) },
      h("label", {}, "Como", h("select", { name: "provider_id" }, me.providers.map((p) => h("option", { value: p.id }, `${p.display_name} (${p.kind})`)))),
      h("label", {}, "Monto (MXN)", h("input", { name: "amount", type: "number", step: "0.01", min: "0.01", required: true })),
      h("label", {}, "Días", h("input", { name: "eta", type: "number", min: "1", required: true })),
      h("label", {}, "Mensaje", h("input", { name: "message" })),
      h("button", { class: "primary" }, "Enviar oferta")));
  } else if (me && !isBuyer && !me.providers.length) box.append(h("p", { class: "meta" }, "Para ofertar, crea un perfil en «Ser proveedor»."));
  view.replaceChildren(box);
}

async function contracts() {
  if (!token()) return view.replaceChildren(h("div", { class: "empty" }, "Crea o elige una cuenta."));
  const list = await api("GET", "/v1/contracts");
  view.replaceChildren(h("h2", {}, "Mis contratos"), list.length ? h("div", { class: "grid" }, list.map((c) => h("div", { class: "card click", onclick: () => route("contract", c.id) },
    h("div", { class: "row" }, state(c.status), state(c.work_status)), h("div", { class: "hash" }, c.id), h("div", { class: "meta" }, "versión activa ", c.active_version ?? "—", " / última ", c.latest_version))))
    : h("div", { class: "empty" }, "Sin contratos."));
}

async function contract(id) {
  const c = await api("GET", "/v1/contracts/" + id);
  const latest = c.versions[c.versions.length - 1];
  const t = latest.terms;
  const signed = (v, role) => c.signatures.some((s) => s.version === v && s.role === role);
  const box = h("div", {},
    h("h2", {}, "Contrato · ", t.scope.title),
    h("div", { class: "row" }, state(c.status), state("trabajo: " + c.work_status), h("span", { class: "meta" }, "tu rol: " + c.your_role), money(t.amount.value_cents)),
    h("p", { class: "meta" }, "Versión ", latest.version, " · hash de términos:"), h("div", { class: "hash" }, latest.terms_hash),
    h("p", { class: "meta" }, "Firmas v", latest.version, ": comprador ", signed(latest.version, "BUYER") ? "✔" : "—", " · proveedor ", signed(latest.version, "PROVIDER") ? "✔" : "—"),
    !signed(latest.version, c.your_role) && ["PROPOSED", "ACTIVE"].includes(c.status) && h("button", { class: "primary", onclick: run(async () => {
      await api("POST", `/v1/contracts/${id}/sign`, { version: latest.version, terms_hash: latest.terms_hash }); toast("Firmado"); route("contract", id); }) }, `Firmar versión ${latest.version} (acepto estos términos exactos)`),
    h("details", {}, h("summary", {}, "Términos completos (JSON canónico)"), h("pre", {}, JSON.stringify(t, null, 2))));
  if (c.your_role === "PROVIDER" && c.status === "ACTIVE" && ["NOT_STARTED", "REJECTED"].includes(c.work_status)) {
    box.append(h("h2", {}, "Entregar"), h("form", { class: "stack", onsubmit: run(async (e) => {
      const d = formData(e.target); await api("POST", `/v1/contracts/${id}/deliveries`, d); toast("Entregado"); route("contract", id); }) },
      h("label", {}, "Nombre de archivo", h("input", { name: "filename", value: "entregable.txt" })),
      h("label", {}, "Contenido", h("textarea", { name: "content", required: true })),
      h("label", {}, "Nota", h("input", { name: "note" })), h("button", { class: "primary" }, "Entregar")));
  }
  box.append(h("h2", {}, "Entregas"));
  if (!c.deliveries.length) box.append(h("div", { class: "empty" }, "Sin entregas."));
  for (const d of c.deliveries) {
    const card = h("div", { class: "card" }, h("div", { class: "row" }, state(d.status), h("b", {}, d.filename), h("span", { class: "meta" }, d.size_bytes + " B · v" + d.contract_version)), h("div", { class: "hash" }, "sha256 " + d.content_sha256));
    if (d.validation_report) card.append(h("div", { class: "meta" }, "Validadores: ", d.validation_report.passed ? "✔ pasan" : "✘ fallan", " — ", d.validation_report.results.map((r) => `${r.validator.type}:${r.passed ? "ok" : "no"}`).join(", ")));
    card.append(h("button", { class: "ghost", onclick: run(async () => { const x = await api("GET", "/v1/deliveries/" + d.id); card.append(h("pre", { class: "untrusted" }, x.content)); }) }, "Ver contenido (no confiable)"));
    if (c.your_role === "BUYER" && d.status === "PENDING_REVIEW") {
      card.append(h("div", { class: "row" },
        h("button", { class: "primary", onclick: run(async () => { await api("POST", `/v1/deliveries/${d.id}/decision`, { decision: "ACCEPT", terms_hash: d.terms_hash }); toast("Aceptado"); route("contract", id); }) }, "Aceptar entregable"),
        h("button", { onclick: run(async () => { const reason = prompt("Motivo del rechazo:"); if (!reason) return; await api("POST", `/v1/deliveries/${d.id}/decision`, { decision: "REJECT", reason, terms_hash: d.terms_hash }); route("contract", id); }) }, "Rechazar")));
    }
    box.append(card);
  }
  if (c.work_status === "ACCEPTED") box.append(await paymentPanel(c));
  box.append(h("h2", {}, "Historial auditable"), h("ol", { class: "timeline" }, c.events.map((e) => h("li", {}, `${new Date(e.at).toLocaleString("es-MX")} · ${e.type} · ${e.actor}`))));
  view.replaceChildren(box);
}

async function provider() {
  if (!token()) return view.replaceChildren(h("div", { class: "empty" }, "Crea o elige una cuenta."));
  const me = await api("GET", "/v1/me");
  view.replaceChildren(
    h("h2", {}, "Mis perfiles de proveedor"),
    me.providers.length ? h("div", { class: "grid" }, me.providers.map((p) => h("div", { class: "card" }, kind(p.kind), h("h3", {}, p.display_name), h("div", { class: "hash" }, p.id)))) : h("div", { class: "empty" }, "Todavía no ofreces nada."),
    h("h2", {}, "Nuevo perfil"),
    h("form", { class: "stack", onsubmit: run(async (e) => { const d = formData(e.target);
      await api("POST", "/v1/providers", { kind: d.kind, display_name: d.display_name, bio: d.bio, capabilities: d.capabilities.split(",").map((s) => s.trim()).filter(Boolean) }); toast("Perfil creado"); route("provider"); }) },
      h("label", {}, "Tipo", h("select", { name: "kind" }, ["HUMAN", "COMPUTE", "AGENT"].map((k) => h("option", { value: k }, k)))),
      h("p", { class: "meta" }, "Un agente o recurso de cómputo siempre queda a tu nombre: tú eres el operador responsable."),
      h("label", {}, "Nombre", h("input", { name: "display_name", required: true })),
      h("label", {}, "Descripción", h("textarea", { name: "bio" })),
      h("label", {}, "Capacidades (separadas por coma)", h("input", { name: "capabilities" })),
      h("button", { class: "primary" }, "Crear perfil")),
    me.providers.length ? h("div", {}, h("h2", {}, "Publicar servicio"), h("form", { class: "stack", onsubmit: run(async (e) => { const d = formData(e.target);
      await api("POST", "/v1/services", { provider_id: d.provider_id, title: d.title, description: d.description, price_cents: Math.round(Number(d.price) * 100), delivery_days: Number(d.days), validation_mode: d.mode }); toast("Servicio publicado"); route("market"); }) },
      h("label", {}, "Perfil", h("select", { name: "provider_id" }, me.providers.map((p) => h("option", { value: p.id }, p.display_name)))),
      h("label", {}, "Título", h("input", { name: "title", required: true })),
      h("label", {}, "Descripción", h("textarea", { name: "description", required: true })),
      h("label", {}, "Precio (MXN)", h("input", { name: "price", type: "number", step: "0.01", min: "0.01", required: true })),
      h("label", {}, "Días de entrega", h("input", { name: "days", type: "number", min: "1", required: true })),
      h("label", {}, "Validación", h("select", { name: "mode" }, ["HUMAN", "HYBRID", "DETERMINISTIC"].map((k) => h("option", { value: k }, k)))),
      h("button", { class: "primary" }, "Publicar servicio"))) : null);
}

// ---------- payments ----------
let CONFIG = { payments_mode: "off", payments_real: false };
const PAY_LABEL = { CREATING: "creando cobro…", REQUESTED: "esperando que pagues", AWAITING_BANK: "esperando confirmación del banco", UNKNOWN: "resultado incierto: no generes otro cobro, espera", FAILED: "pey rechazó el cobro", EXPIRED: "expiró sin pago", CONFIRMED: "pago confirmado por pey" };
let pollTimer = null;

async function paymentPanel(c) {
  const box = h("div", { class: "card" }, h("h2", {}, "Cobro CoDi"));
  if (CONFIG.payments_mode === "off") return box.append(h("p", { class: "meta" }, "Los cobros no están configurados en este servidor. Aceptado ≠ pagado.")), box;
  const pays = await api("GET", `/v1/contracts/${c.id}/payments`);
  const open = [...pays].reverse().find((p) => !["FAILED", "EXPIRED"].includes(p.status));
  if (!CONFIG.payments_real) box.append(h("p", { class: "fixture" }, "MODO FIXTURE · cobros sintéticos · no se mueve dinero"));
  if (!open) {
    if (c.your_role !== "BUYER") return box.append(h("p", { class: "meta" }, "Esperando a que el comprador genere el cobro.")), box;
    box.append(h("p", { class: "meta" }, "El trabajo fue aceptado. Paga directo a la cuenta del proveedor desde tu app bancaria: ISyMarket no recibe ni guarda el dinero."),
      h("div", { class: "row" },
        h("button", { class: "primary", onclick: run(async () => { await api("POST", `/v1/contracts/${c.id}/payments`, { method: "QR" }); route("contract", c.id); }) }, "Pagar con QR CoDi"),
        h("input", { id: "pn-phone", placeholder: "Celular (10 dígitos)", inputmode: "numeric", maxlength: "10", style: "width:180px" }),
        h("button", { onclick: run(async () => { await api("POST", `/v1/contracts/${c.id}/payments`, { method: "PN", phone_number: $("#pn-phone").value.trim() }); route("contract", c.id); }) }, "Enviar cobro a mi celular")));
    return box;
  }
  const p = await api("GET", "/v1/payments/" + open.id);
  box.append(h("div", { class: "row" }, state(p.status), money(p.amount_cents), h("span", { class: "meta" }, PAY_LABEL[p.status] || p.status)));
  if (p.qr_image && ["REQUESTED", "AWAITING_BANK"].includes(p.status) && c.your_role === "BUYER") {
    const src = p.qr_image.startsWith("data:") ? p.qr_image : "data:image/png;base64," + p.qr_image;
    box.append(h("img", { class: "qr", src, alt: "QR CoDi para pagar" }), h("p", { class: "meta" }, "Escanéalo con la app de tu banco (sección CoDi). Vence ", new Date(p.expires_at).toLocaleTimeString("es-MX")));
  }
  if (p.method === "PN" && p.status === "REQUESTED") box.append(h("p", { class: "meta" }, "Revisa la notificación CoDi en la app de tu banco y apruébala."));
  if (p.status !== "CONFIRMED") {
    box.append(h("div", { class: "row" },
      h("button", { onclick: run(async () => { await api("POST", `/v1/payments/${p.id}/refresh`); route("contract", c.id); }) }, "Consultar a pey"),
      !CONFIG.payments_real && c.your_role === "BUYER" && ["REQUESTED", "AWAITING_BANK"].includes(p.status) &&
        h("button", { class: "ghost", onclick: run(async () => { await api("POST", `/v1/dev/fixture/payments/${p.id}/pay`); toast("Fixture: webhook firmado entregado"); route("contract", c.id); }) }, "Simular pago del banco (fixture)")));
    clearTimeout(pollTimer);
    pollTimer = setTimeout(() => { if (current === "contract") route("contract", c.id); }, 5000);
  } else {
    const r = await api("GET", `/v1/payments/${p.id}/receipt`);
    box.append(h("p", {}, "✔ Pago confirmado por pey (webhook verificado + consulta de la transacción)."),
      h("div", { class: "hash" }, "transacción pey ", r.receipt.pey.transaction_id), h("div", { class: "hash" }, "recibo sha256 ", r.receipt_sha256),
      h("details", {}, h("summary", {}, "Recibo (JSON canónico)"), h("pre", {}, JSON.stringify(r.receipt, null, 2))));
  }
  if (p.anomalies.length) box.append(h("div", { class: "untrusted" }, h("b", {}, "Anomalías registradas"), h("ul", {}, p.anomalies.map((a) => h("li", {}, `${a.kind}: ${a.detail}`)))));
  return box;
}

async function boot() {
  try { CONFIG = await api("GET", "/v1/config"); } catch {}
  const b = $("#mode-banner");
  b.className = "banner " + CONFIG.payments_mode;
  b.textContent = { off: "Cobros desactivados en este servidor: contratos, entregas y aceptación funcionan; aceptado ≠ pagado.",
    fixture: "MODO FIXTURE: los cobros CoDi son sintéticos y no mueven dinero. Úsalo solo para ensayar.",
    live: "Cobros reales CoDi vía pey. El dinero va del banco del comprador a la cuenta del proveedor; ISyMarket no lo custodia." }[CONFIG.payments_mode];
  renderAccounts();
  route();
}
boot();
