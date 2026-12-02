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
// replaceChildren() turns null/false into the text "null"/"false"; fill() drops them like h() does.
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false).map((k) => (k instanceof Node ? k : String(k))));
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
  const sel = $("#account"); fill(sel);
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
  ({ market, publish, contracts, provider, task, contract, business, site })[name](arg);
}

async function market() {
  const [tasks, services] = await Promise.all([api("GET", "/v1/tasks"), api("GET", "/v1/services")]);
  fill(view, 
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
  fill(view, h("h2", {}, "Publicar encargo"), f);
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
  fill(view, box);
}

async function contracts() {
  if (!token()) return fill(view, h("div", { class: "empty" }, "Crea o elige una cuenta."));
  const list = await api("GET", "/v1/contracts");
  fill(view, h("h2", {}, "Mis contratos"), list.length ? h("div", { class: "grid" }, list.map((c) => h("div", { class: "card click", onclick: () => route("contract", c.id) },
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
  fill(view, box);
}

async function provider() {
  if (!token()) return fill(view, h("div", { class: "empty" }, "Crea o elige una cuenta."));
  const me = await api("GET", "/v1/me");
  fill(view, 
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

// ---------- business: sites (webbench) + counter (caja) ----------
async function business() {
  if (!token()) { fill(view, h("p", {}, "Crea una cuenta para tener tu negocio.")); return; }
  const me = await api("GET", "/v1/me");
  const sites = await api("GET", "/v1/sites");
  const list = [h("h2", {}, "Mis sitios"),
    sites.length ? h("div", { class: "grid" }, sites.map((x) => h("div", { class: "card click", onclick: () => route("site", x.id) }, h("b", {}, "/" + x.slug), " ", state(x.status)))) : h("p", { class: "meta" }, "Aún no tienes sitios.")];
  if (!me.providers.length) { fill(view, ...list, h("p", {}, "Paso 0: crea tu perfil en «Ser proveedor»; ese perfil es tu negocio.")); return; }
  let proposedProducts = [];
  const form = h("form", { class: "stack", id: "site-form", onsubmit: run(async (e) => { const d = formData(e.target);
      const r = await api("POST", "/v1/sites", { provider_id: d.provider_id, slug: d.slug, name: d.name, tagline: d.tagline, about: d.about, theme: d.theme, accent: d.accent || null, contact: { whatsapp: d.whatsapp, email: d.email, address: d.address } });
      if (proposedProducts.length) await api("POST", `/v1/sites/${r.id}/products`, { products: proposedProducts });
      toast("Sitio creado (borrador). Siguiente: vista previa."); route("site", r.id); }) },
    h("h3", {}, "Paso 2 · Revisa y crea tu sitio (borrador)"),
    h("label", {}, "Negocio", h("select", { name: "provider_id" }, me.providers.map((p) => h("option", { value: p.id }, p.display_name)))),
    h("label", {}, "Dirección web (/s/…)", h("input", { name: "slug", required: true, pattern: "[a-z0-9][a-z0-9\\-]{1,38}[a-z0-9]" })),
    h("label", {}, "Nombre", h("input", { name: "name", required: true })),
    h("label", {}, "Frase", h("input", { name: "tagline" })),
    h("label", {}, "Sobre nosotros", h("textarea", { name: "about" })),
    h("label", {}, "Estilo", h("select", { name: "theme" }, ["conversion", "clean-commerce", "minimal", "dark", "editorial-luxury", "industrial-retail", "technical-dark"].map((t) => h("option", { value: t }, t)))),
    h("label", {}, "Color (#rrggbb, opcional)", h("input", { name: "accent", pattern: "#[0-9a-fA-F]{6}" })),
    h("label", {}, "WhatsApp", h("input", { name: "whatsapp" })), h("label", {}, "Correo", h("input", { name: "email", type: "email" })), h("label", {}, "Dirección", h("input", { name: "address" })),
    h("div", { id: "proposed-products" }),
    h("button", { class: "primary" }, "Crear sitio (borrador)"));
  const applyProposal = (p) => {
    const set = (n, v) => { const el = form.elements.namedItem(n); if (el) el.value = v ?? ""; };
    set("name", p.name); set("tagline", p.tagline); set("about", p.about); set("theme", p.theme); set("accent", p.accent);
    set("whatsapp", p.contact?.whatsapp); set("email", p.contact?.email); set("address", p.contact?.address);
    if (!form.elements.namedItem("slug").value) set("slug", (p.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40));
    proposedProducts = p.products || [];
    fill($("#proposed-products"), proposedProducts.length ? h("div", { class: "card" }, h("b", {}, "Productos propuestos (se guardan al crear):"),
      h("ul", {}, proposedProducts.map((x) => h("li", {}, x.name, " · ", money(x.price_cents))))) : "");
  };
  const desc = h("textarea", { rows: "6", maxlength: "2000", "aria-label": "Describe tu negocio", placeholder: "Ej.: Tacos Doña Lupe. Pastor y suadero desde 1990.\nTaco al pastor - $25\nAgua de horchata - $35" });
  const notice = h("div");
  const step1 = CONFIG.assistant
    ? h("div", { class: "card" }, h("h3", {}, "Paso 1 · Cuéntanos de tu negocio (opcional)"),
        h("p", { class: "meta" }, "Un asistente propone nombre, textos, estilo y productos. Tú revisas y decides; nada se guarda ni se publica sin tu clic."),
        desc, h("div", { class: "row" }, h("button", { onclick: run(async () => {
          const r = await api("POST", "/v1/sites/propose", { description: desc.value });
          applyProposal(r.proposal);
          fill(notice, h("p", { class: r.fixture ? "fixture" : "meta" }, r.fixture ? "Propuesta del asistente de prueba (determinista, sin IA)." : `Propuesta generada por ${r.model}. Revísala: puede equivocarse.`));
          toast("Propuesta lista: revisa el paso 2"); }) }, "Proponer mi sitio")), notice)
    : h("p", { class: "meta" }, "Paso 1 · (El asistente de sitios no está configurado en este servidor: llena el formulario.)");
  fill(view, ...list, h("h2", {}, "Crear sitio en 3 pasos"), step1, form,
    h("p", { class: "meta" }, "Paso 3 · En la página del sitio: genera la vista previa, revísala y publícala. Puedes volver a una versión anterior cuando quieras."));
}

async function site(id) {
  const s = await api("GET", `/v1/sites/${id}`);
  const orders = await api("GET", `/v1/sites/${id}/orders`);
  const versions = await api("GET", `/v1/sites/${id}/versions`);
  const newest = versions.length ? versions[0].n : 0; // listVersions orders by n DESC
  const rows = h("textarea", { rows: "8", "aria-label": "Productos" }, s.products.map((p) => `${p.sku} | ${p.name} | ${(p.price_cents / 100).toFixed(2)} | ${p.category} | ${p.image_url}`).join("\n"));
  const amount = h("input", { type: "number", step: "0.01", min: "1", placeholder: "Monto MXN", "aria-label": "Monto" });
  const concept = h("input", { placeholder: "Concepto (opcional)", "aria-label": "Concepto" });
  const phone = h("input", { placeholder: "Celular del cliente (push CoDi)", inputmode: "numeric", "aria-label": "Celular" });
  const sale = h("div");
  const charge = (method) => run(async () => {
    const o = await api("POST", `/v1/sites/${id}/pos-orders`, { amount_cents: Math.round(Number(amount.value) * 100), concept: concept.value });
    const r = await api("POST", `/v1/orders/${o.order.id}/pay`, method === "PN" ? { method, phone_number: phone.value.replace(/\D/g, "") } : { method });
    showSale(r);
  });
  const showSale = (o) => {
    const p = o.payment || {};
    fill(sale, h("div", { class: "card" }, h("div", { class: "row" }, state(o.status), money(o.total_cents)),
      p.qr_image && o.status === "OPEN" ? h("img", { class: "qr", src: p.qr_image, alt: "QR CoDi" }) : null,
      p.method === "LINK" && o.status === "OPEN" ? h("p", { class: "meta" }, "Link de pago (tarjeta): ", p.link_url) : null,
      o.status === "PAID" ? h("p", {}, "✔ Pago confirmado por pey") : h("div", { class: "row" },
        h("button", { onclick: run(async () => showSale(await api("POST", `/v1/orders/${o.id}/refresh`))) }, "Consultar a pey"),
        !CONFIG.payments_real && h("button", { class: "ghost", onclick: run(async () => showSale((await api("POST", `/v1/dev/fixture/orders/${o.id}/pay`, {})).order)) }, "Simular pago (fixture)"))));
  };
  fill(view, 
    h("h2", {}, s.spec.name, " ", state(s.status)),
    h("p", { class: "meta" }, "Sitio: ", h("a", { href: s.url, target: "_blank", rel: "noopener" }, s.url), " · Pedidos: ", h("a", { href: s.order_url, target: "_blank", rel: "noopener" }, s.order_url)),
    s.build_sha256 && h("div", { class: "hash" }, "build sha256 ", s.build_sha256),
    h("h3", {}, "Productos (una línea: SKU | nombre | precio | categoría | imagen https)"), rows,
    h("div", { class: "row" },
      h("button", { onclick: run(async () => {
        const products = rows.value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [sku, name, price, category, image_url] = l.split("|").map((x) => (x || "").trim()); return { sku, name, price_cents: Math.round(Number(price) * 100), category, image_url }; });
        await api("POST", `/v1/sites/${id}/products`, { products }); toast("Productos guardados"); route("site", id); }) }, "Guardar productos"),
      h("button", { onclick: run(async () => { const v = await api("POST", `/v1/sites/${id}/versions`); window.open(v.preview_url, "_blank", "noopener"); toast(v.reused ? `Sin cambios desde v${v.n}: abro su vista previa` : `Versión ${v.n} lista: revisa la vista previa`); route("site", id); }) }, "Vista previa")),
    h("h3", {}, "Versiones"),
    // One primary action: publishing the newest version, and only if it is not live yet.
    versions.length ? h("div", { class: "grid" }, versions.map((v) => h("div", { class: "card" },
      h("div", { class: "row" }, h("b", {}, "v" + v.n), v.live ? state("EN LÍNEA") : null, h("span", { class: "meta" }, new Date(v.created_at).toLocaleString("es-MX"))),
      h("div", { class: "hash" }, v.build_sha256.slice(0, 16), "…"),
      h("div", { class: "row" },
        h("button", { class: "ghost", onclick: run(async () => { const pl = await api("POST", `/v1/sites/${id}/versions/${v.id}/preview`); window.open(pl.preview_url, "_blank", "noopener"); }) }, "Ver"),
        !v.live && h("button", { class: v.n === newest && !v.deploys ? "primary" : "ghost", onclick: run(async () => {
          await api("POST", `/v1/sites/${id}/${v.deploys ? "rollback" : "publish"}`, { version_id: v.id }); toast(v.deploys ? `De vuelta a v${v.n}` : `v${v.n} publicada`); route("site", id); }) }, v.deploys ? "Volver a esta versión" : "Publicar esta versión"))))) : h("p", { class: "meta" }, "Sin versiones: genera una vista previa."),
    await workbench(id),
    h("h3", {}, "Caja (cobro en mostrador)"),
    h("div", { class: "row" }, amount, concept),
    h("div", { class: "row" }, h("button", { class: "primary", onclick: charge("QR") }, "QR CoDi en pantalla"), phone, h("button", { onclick: charge("PN") }, "Enviar cobro al celular"), h("button", { onclick: charge("LINK") }, "Link tarjeta")),
    sale,
    h("h3", {}, "Pedidos"),
    orders.length ? h("div", { class: "grid" }, orders.map((o) => h("div", { class: "card" }, h("div", { class: "row" }, state(o.status), money(o.total_cents)), h("div", { class: "meta" }, `${o.channel} · ${o.concept} · ${new Date(o.created_at).toLocaleString("es-MX")}`)))) : h("p", { class: "meta" }, "Sin pedidos."));
}

// ---------- agent workbench ("Taller del agente") ----------
// A headless agent harness: the merchant writes an instruction, an agent edits the DRAFT through four
// tools and builds a preview; publishing stays a button the merchant presses. Agent text is shown as text.
const BACKEND_LABEL = { fixture: "Agente de prueba (sin IA)", nim: "NVIDIA NIM", codex: "Codex (tu ChatGPT, solo operador)", "claude-code": "Claude Code (tu cuenta, solo operador)" };
let agentTimer = null;
async function workbench(siteId) {
  const box = h("section", { class: "card workbench", "aria-label": "Taller del agente" }, h("h3", {}, "Taller del agente"));
  let backends = [];
  try { backends = (await api("GET", "/v1/agent/backends")).backends; } catch {}
  if (!backends.length) return box.append(h("p", { class: "meta" }, "No hay agentes configurados en este servidor.")), box;
  const sel = h("select", { "aria-label": "Motor del agente" }, backends.map((b) => h("option", { value: b.id }, `${BACKEND_LABEL[b.id] || b.id} · ${b.model}`)));
  const task = h("textarea", { rows: "3", "aria-label": "Instrucción para el agente", placeholder: "Ej.: Cambia el eslogan a algo más cálido, agrega una pregunta frecuente sobre horarios y genera la vista previa." });
  const log = h("div", { class: "term", role: "log", "aria-live": "polite" });
  const status = h("div", { class: "row" });
  box.append(h("p", { class: "meta" }, "El agente sólo edita el borrador de este sitio y genera vistas previas. No puede publicar: tú decides en Versiones."),
    h("div", { class: "row" }, sel), task, h("div", { class: "row" }, h("button", { class: "primary", onclick: run(async () => {
      const s = await api("POST", `/v1/sites/${siteId}/agent-sessions`, { backend: sel.value, task: task.value });
      follow(s.id);
    }) }, "Poner a trabajar al agente")), status, log);
  const line = (cls, ...kids) => log.append(h("div", { class: "ln " + cls }, ...kids));
  const short = (v) => { const t = typeof v === "string" ? v : JSON.stringify(v); return t.length > 240 ? t.slice(0, 240) + "…" : t; };
  let after = 0, following = null;
  async function follow(id) {
    clearTimeout(agentTimer);
    if (id !== following) { following = id; after = 0; }
    const s = await api("GET", `/v1/agent-sessions/${id}?after=${after}`);
    if (after === 0) { fill(log); line("task", "› ", s.task); }
    for (const e of s.events) {
      after = e.seq;
      if (e.kind === "text") line("text", e.data.text);
      else if (e.kind === "tool_call") line("call", "⚙ ", e.data.name, " ", short(e.data.arguments ?? {}));
      else if (e.kind === "tool_result") line(e.data.result && e.data.result.error ? "err" : "res", "  ↳ ", short(e.data.result));
      else if (e.kind === "error") line("err", "✖ ", e.data.message);
    }
    log.scrollTop = log.scrollHeight;
    fill(status, state(s.status), h("span", { class: "meta" }, `${BACKEND_LABEL[s.backend] || s.backend} · ${s.model} · ${s.tool_calls} herramientas`),
      s.status === "RUNNING" ? h("button", { class: "ghost", onclick: run(async () => { await api("POST", `/v1/agent-sessions/${id}/cancel`); }) }, "Detener") : "",
      s.status === "DONE" ? h("button", { onclick: () => route("site", siteId) }, "Ver versiones") : "");
    if (s.status === "RUNNING") agentTimer = setTimeout(() => { if (current === "site" && document.body.contains(log) && following === id) follow(id).catch(() => {}); }, 1000);
  }
  const last = (await api("GET", `/v1/sites/${siteId}/agent-sessions`))[0];
  if (last) await follow(last.id);
  return box;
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
