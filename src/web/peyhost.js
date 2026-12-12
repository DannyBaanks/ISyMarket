// PeyHost headless checkout SDK for static storefronts (Netlify, Cloudflare Pages, etc.).
// Talks ONLY to the public ISyMarket PeyHost routes (/v1/public/stores/* and /v1/orders/*).
// Never holds any Pey API key or webhook secret; the browser only stores the per-order token.

(function (global) {
  const cleanBase = (api) => String(api || "").trim().replace(/\/$/, "");
  const tokenKey = (id) => `ism.order.${id}`;
  const getToken = (id) => {
    try { return global.localStorage?.getItem(tokenKey(id)) || ""; } catch { return ""; }
  };
  const setToken = (id, tok) => {
    try { if (tok) global.localStorage?.setItem(tokenKey(id), tok); } catch {}
  };

  async function req(api, method, path, body, orderId) {
    const base = cleanBase(api);
    const headers = { "content-type": "application/json" };
    if (method === "POST") headers["idempotency-key"] = `web-${global.crypto?.randomUUID?.() || Date.now().toString(36)}`;
    if (orderId) {
      const tok = getToken(orderId);
      if (tok) headers["x-order-token"] = tok;
    }
    const r = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(j?.error?.message || r.statusText || `HTTP ${r.status}`);
      err.code = j?.error?.code || "HTTP_ERROR";
      err.status = r.status;
      throw err;
    }
    return j;
  }

  const PeyHost = {
    catalog(api, slug) {
      return req(api, "GET", `/v1/public/stores/${encodeURIComponent(slug)}`);
    },
    quote(api, slug, items, opts = {}) {
      const payload = { items };
      if (opts.delivery) payload.delivery = opts.delivery;
      return req(api, "POST", `/v1/public/stores/${encodeURIComponent(slug)}/quote`, payload);
    },
    async createOrder(api, slug, items, opts = {}) {
      const payload = { items };
      if (opts.expectedVersionId) payload.expected_version_id = opts.expectedVersionId;
      if (opts.buyerName) payload.buyer_name = opts.buyerName;
      if (opts.delivery) payload.delivery = opts.delivery;
      if (opts.note) payload.note = opts.note;
      const r = await req(api, "POST", `/v1/public/stores/${encodeURIComponent(slug)}/orders`, payload);
      if (r?.order?.id && r?.order_token) setToken(r.order.id, r.order_token);
      return r;
    },
    getOrder(api, orderId) {
      return req(api, "GET", `/v1/orders/${encodeURIComponent(orderId)}`, undefined, orderId);
    },
    answerProposal(api, orderId, accept) {
      return req(api, "POST", `/v1/orders/${encodeURIComponent(orderId)}/answer`, { accept }, orderId);
    },
    payOrder(api, orderId, opts = {}) {
      const payload = { method: opts.method || "LINK" };
      if (opts.phoneNumber) payload.phone_number = opts.phoneNumber;
      return req(api, "POST", `/v1/orders/${encodeURIComponent(orderId)}/pay`, payload, orderId);
    },
    refreshOrder(api, orderId) {
      return req(api, "POST", `/v1/orders/${encodeURIComponent(orderId)}/refresh`, {}, orderId);
    },
    receipt(api, orderId) {
      return req(api, "GET", `/v1/orders/${encodeURIComponent(orderId)}/receipt`, undefined, orderId);
    },
    /** End-to-end static checkout: fetch version -> create order (with variants/delivery) -> request Pey payment. */
    async checkout({ api, slug, items, method = "LINK", phoneNumber, buyerName, delivery, note, redirect = false }) {
      const cat = await PeyHost.catalog(api, slug);
      const created = await PeyHost.createOrder(api, slug, items, {
        expectedVersionId: cat.site_version_id,
        buyerName,
        delivery,
        note,
      });
      const paid = created.order.negotiation_required
        ? created.order
        : await PeyHost.payOrder(api, created.order.id, { method, phoneNumber });
      if (redirect && paid?.payment?.link_url && /^https:\/\//.test(paid.payment.link_url)) {
        global.location.assign(paid.payment.link_url);
      }
      return { order: paid, orderToken: created.order_token, orderUrl: `${cleanBase(api)}/pedido/${created.order.id}` };
    },
  };

  global.PeyHost = PeyHost;
})(typeof window !== "undefined" ? window : globalThis);
