# Evidence Report — M0–M4: CatalogEngine, AccountingEngine, Licensed Asset Resolver & Workbench Tools

Date: 2026-12-02  
Repo: `/home/danny/Development/ISyCo Git/ISyMarket`  
Predecessor Compose: `isymarket-semantic-image-resolver-20261202` (rev=1, sha256 `9aa43d3ce630db16f9fc760d3abc3463c1f9eaa92b76a9622cebb3cf5da10c1e`)  
Compose: `isymarket-catalog-accounting-licensed-assets-20261202`

## Verification Commands Executed
- `bunx tsc --noEmit` → exit 0 (`TypeScript: No errors found`)
- `bun test` → exit 0 (`143 pass, 0 fail` across 19 files, 13.73s, with `XDG_CONFIG_HOME` present in shell)
- `bun run scripts/build_web.ts --check` → exit 0 (`{"stale":[]}`)
- `bun run scripts/m4_evidence.ts` → exit 0 (`verdict: PASS`, `console_errors: []`, `desktop: 3d`, `mobile: 3d`, `no_webgl: flat:sin WebGL`)
- `bun run scripts/ui_xss_check.ts evidence/m4_catalog_accounting_assets/xss` → exit 0 (`verdict: PASS`, `console_errors: []`)

## Gate Matrix

| Gate | Description | Status | Evidence |
|---|---|---|---|
| **M0** | Published snapshot decoupling (public catalog & online orders read immutable `site_versions`, never mutable draft; rollback preserves paid orders; `VERSION_MISMATCH`; hermetic `XDG_CONFIG_HOME`) | **DEMONSTRATED** | `tests/m0_published_snapshot.test.ts` (3/3), `tests/workbench.test.ts` (9/9) |
| **S01–S15** | Existing security gates (auth, scopes, HMAC webhooks, CSP, XSS, rate limits, bwrap sandbox, audit chain) | **DEMONSTRATED** | `bun test` (143/143), `ui_xss_check.ts` PASS |
| **CAT-01** | Global product identity vs merchant offer; GTIN-8/12/13/14 preserves leading zeros & GS1 checksum; artisanal null GTIN; tenant-scoped SKU | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **CAT-02** | CSV import column mapping, dry-run preview, row-by-row validation & exceptions, no invented fields, idempotent commit | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **CAT-03** | Transactional inventory anti-oversell under concurrency (5 concurrent orders vs stock=3 → 3 ok, 2 `409 OUT_OF_STOCK`), cancel restore | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **CAT-04** | Idempotent stock adjustments & append-only `inventory_movements` enforced by SQLite triggers | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **CAT-05** | Multi-tenant isolation / IDOR blocked (404 across tenants for offers, stock & CSV) | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **CAT-06** | Strict MXN currency & price bounds; external/global updates never overwrite merchant prices | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **LED-01** | Integer MXN minor units, overflow & currency checks, explicit half-away-from-zero bps rounding | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **LED-02** | Balanced double-entry append-only ledger (SQLite triggers block UPDATE/DELETE) + compensating `REVERSAL` (no double reversal) | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **LED-03** | Idempotent replay on expenses, refunds, orders & settlements | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **LED-04** | Strict separation of ordered, confirmed cash, simulated fixture cash & receivables + automated reconciliation | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts`, `desktop_ledger.png` |
| **LED-05** | Unknown cost protection (`gross_profit_cents = null` when any sold SKU has `cost_cents IS NULL`) + non-fiscal disclaimer | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts`, `desktop_ledger.png` |
| **LED-06** | Human-only ledger mutation (agents → 403), cross-tenant isolation (404), CSV formula-injection neutralization | **DEMONSTRATED** | `tests/m1_catalog_accounting.test.ts` |
| **ASSET-01** | Semantic identity normalization & `ProductMatcher` (Pepsi 600ml MX exact vs Zero / Lata 355ml / US mismatch) | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts`, `desktop_ledger.png` |
| **ASSET-02** | Separate `RightsGate`: visually/GTIN identical NC/UNKNOWN/expired image → `BLOCKED`; good license on wrong variant → `MISMATCH` | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts`, `desktop_ledger.png` |
| **ASSET-03** | Open Food Facts → `REVIEW` (ODbL/CC BY-SA separate from trademark/packaging); ND/UNKNOWN → `BLOCKED`; stock → `ILLUSTRATIVE` only | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts` |
| **ASSET-04** | Artisanal items without GTIN: merchant own photo → `EXACT` + `ALLOWED`; stock → `ILLUSTRATIVE` labeled (never fakes real dish) | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts` |
| **ASSET-05** | Three separate gates: human approval cannot override `REVIEW`/`BLOCKED` (`409 RIGHTS_NOT_ALLOWED`); agents cannot approve/assign (`403`) | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts` |
| **ASSET-06** | Ingestion security: SSRF/private/metadata IP & allowlist blocking, magic-bytes check, active SVG rejection, `UNTRUSTED_DATA` sanitization | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts` |
| **ASSET-07** | Multi-tenant asset permission isolation (Tenant B cannot read/assign Tenant A assets) | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts` |
| **ASSET-08** | Asset revocation clears draft and blocks rollback resurrection (`409 ASSET_BLOCKED`) | **DEMONSTRATED** | `tests/m2_assets_rights.test.ts` |
| **TOOL-01..05** | Typed Workbench tools (`catalog.*`, `assets.*`, `accounting.*`), audit trail, no SQL/shell/publish/ledger mutation, full E2E CSV→order→fixture pay→reconcile | **DEMONSTRATED** | `tests/m3_workbench_e2e.test.ts` |
| **UI-M4** | Real Chrome screenshots (desktop, mobile, no-WebGL fallback `flat:sin WebGL`), 0 console errors | **DEMONSTRATED** | `desktop_ledger.png`, `mobile_ledger.png`, `desktop_nowebgl.png`, `result.json` |
| **LIVE-PEY** | Real CoDi payments via production pey credentials & third-party CLABEs | **BLOCKED** | Blocked pending production pey credentials & legal@pey.mx authorization (no real credentials connected) |
| **LIVE-PROVIDERS** | Live external image provider APIs (Openverse/Wikimedia/OFF/B2B distributor feeds) & legal review of production grants | **NOT_DEMONSTRATED** | Fixture provider used for deterministic offline gates; fixtures are NOT real legal permissions |

## Limitations & Explicit Non-Claims
- Operational ledger is local operational bookkeeping only; it is **not** certified tax accounting and does **not** issue SAT/CFDI documents.
- Fixture image grants in `FixtureAssetProvider` exist solely for deterministic testing and do **not** represent real commercial licensing agreements.
- Historical evidence snapshots (`evidence/phase2_ui`, `evidence/phase4_onboarding`, `evidence/phase4_ui`) were left untouched.
