import type { HostingProvider } from "../commerce/hosting";
import type { PaymentsConfig } from "../payments/payments";

export type CapabilityState = "available" | "demo" | "live" | "unavailable";

export interface DeploymentCapabilities {
  schema: "isymarket.capabilities/v1";
  payments: {
    provider: "pey";
    mode: PaymentsConfig["mode"];
    status: "unavailable" | "demo" | "live";
    methods: {
      codi_qr: CapabilityState;
      codi_pn: CapabilityState;
      payment_link: CapabilityState;
    };
    unsupported_gateways: readonly string[];
    notes: string;
  };
  hosting: {
    provider: string;
    status: "available" | "demo";
    custom_domains: "unavailable";
    free_subdomain_isymarket_mx: "unavailable";
    public_url_configured: boolean;
  };
  storefront: {
    multi_item_cart: "available";
    product_variants_selector: "available";
    shipping_and_delivery: "available";
    custom_palette: "available";
    scroll_animations: "available";
    server_side_pricing_mxn: "available";
    human_only_publish: true;
    logo_upload: "available";
  };
  catalog_and_assets: {
    licensed_asset_search: "available";
    rights_gate_enforced: true;
    chat_file_attachments: "available";
    accounting_ledger_summary: "available";
  };
}

/**
 * Server-owned truth registry computed strictly from effective runtime config (zero secrets).
 * Both the Studio UI and the agent model consult this so unavailable gateways/domains/features
 * are never hallucinated.
 */
export function buildDeploymentCapabilities(opts: {
  payments: PaymentsConfig;
  hosting: HostingProvider;
  publicUrl?: string | null;
}): DeploymentCapabilities {
  const mode = opts.payments.mode;
  const payStatus = mode === "live" ? "live" : mode === "fixture" ? "demo" : "unavailable";
  const hasPublicHttps = Boolean(opts.publicUrl && (mode !== "live" || opts.publicUrl.startsWith("https://")));
  const methodState: CapabilityState = mode === "live" ? "live" : mode === "fixture" ? "demo" : "unavailable";
  const linkState: CapabilityState = mode === "off" ? "unavailable" : hasPublicHttps ? methodState : "unavailable";

  return {
    schema: "isymarket.capabilities/v1",
    payments: {
      provider: "pey",
      mode,
      status: payStatus,
      methods: {
        codi_qr: methodState,
        codi_pn: methodState,
        payment_link: linkState,
      },
      unsupported_gateways: ["Stripe", "PayPal", "Mercado Pago", "Conekta", "Clip"],
      notes:
        mode === "live"
          ? "Cobros reales mediante pey (CoDi y Payment Link). Los pagos van directo a la cuenta verificada del comercio; ISyMarket no retiene fondos."
          : mode === "fixture"
            ? "Modo demostración (pey fixture): puedes probar el carrito, QR y recibos de prueba sin mover dinero real. Para cobrar de verdad se requiere cuenta pey activa."
            : "Los cobros están desactivados en este servidor.",
    },
    hosting: {
      provider: opts.hosting.name,
      status: opts.hosting.mock ? "demo" : "available",
      custom_domains: "unavailable",
      free_subdomain_isymarket_mx: "unavailable",
      public_url_configured: Boolean(opts.publicUrl),
    },
    storefront: {
      multi_item_cart: "available",
      product_variants_selector: "available",
      shipping_and_delivery: "available",
      custom_palette: "available",
      scroll_animations: "available",
      server_side_pricing_mxn: "available",
      human_only_publish: true,
      logo_upload: "available",
    },
    catalog_and_assets: {
      licensed_asset_search: "available",
      rights_gate_enforced: true,
      chat_file_attachments: "available",
      accounting_ledger_summary: "available",
    },
  };
}
