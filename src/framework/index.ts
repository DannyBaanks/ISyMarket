/*
 ISyMarket Framework SDK — Public programmatic entrypoint.

 Exposes stable, composable contracts for third-party developers, templates, custom components,
 payment adapters, storage backends, AI provider registries, and agent toolchains.
*/

export const FRAMEWORK_VERSION = "0.2.0" as const;

// Core security, sanitization & capabilities
export {
  sanitizeAllowlistHtml,
  sanitizeSafeCss,
  buildSiteCsp,
  cspSha256,
  isPrivateOrReservedIp,
  assertSafeRemoteUrl,
  safeFetch,
} from "../core/sanitize";
export { buildDeploymentCapabilities, type DeploymentCapabilities } from "../core/capabilities";

// Document Engine & Capability Profiles
export {
  DOCUMENT_SCHEMA,
  DOCUMENT_COMPILER_VERSION,
  NODE_TYPES,
  validateDocument,
  validateTokens,
  applyOps,
  compileDocumentToHtml,
  migrateSpecToDocument,
  extractDocumentAssetUrls,
  scrubAssetUrlFromDocument,
  setDocumentComponentRenderer,
  type DocumentIR,
  type DocNode,
  type DocumentOp,
  type NodeType,
} from "../commerce/document";
export {
  BUILD_MODES,
  FRAMEWORK_REGISTRY,
  BACKDROP_PRESETS,
  INTRO_ANIMATIONS,
  validateBuildMode,
  validateDesignLayer,
  type BuildMode,
  type FrameworkSpec,
  type DesignLayer,
} from "../commerce/design_engine";

// Commerce Engine (Quote, Templates, Catalog, Accounting, Assets)
export {
  computeOrderQuote,
  type QuoteCatalogItem,
  type QuoteLineInput,
  type QuoteLineResult,
  type QuoteShippingRule,
  type OrderQuoteResult,
} from "../commerce/quote";
export {
  TEMPLATE_SCHEMA,
  validateTemplateManifest,
  loadTemplateRegistry,
  listTemplates,
  getTemplateDetails,
  recommendTemplates,
  renderTemplatePreviewHtml,
  applyTemplateToSite,
  type TemplateManifest,
  type CompactTemplateCard,
} from "../commerce/templates";

// Extensibility SDKs
export {
  COMPONENT_SCHEMA,
  ComponentRegistry,
  validateComponentProps,
  type ComponentManifest,
  type PublicComponentMeta,
  type ComponentPropSpec,
  type ComponentRenderContext,
} from "./components";
export {
  PeyPaymentAdapter,
  PaymentAdapterRegistry,
  type PaymentAdapter,
  type PaymentAdapterCapabilities,
  type PayoutEligibilityResult,
  type ChargeCreateInput,
  type ChargeCreateResult,
} from "./payments";
export {
  MemoryBlobStore,
  LocalFsBlobStore,
  type BlobStore,
  type BlobRecord,
  type BlobMeta,
} from "./blob_store";
export {
  AIProviderRegistry,
  type AIProviderDescriptor,
  type ProviderKind,
  type AgentTaskRole,
  type ProviderUsageEvent,
} from "./providers";
