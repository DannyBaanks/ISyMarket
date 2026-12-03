import { Database } from "bun:sqlite";

// Phase 1 schema. Money is integer centavos (MXN). Every state column carries a CHECK so a bug
// in application code cannot write an undefined state. Real payments (phase 2) and the simulated
// escrow (phase 4) get their own tables; the simulated escrow will live in a separate database file.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,
  handle       TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_tokens (
  id          TEXT PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  user_id     TEXT NOT NULL REFERENCES users(id),
  provider_id TEXT REFERENCES providers(id),         -- non-null = agent-bound token
  scopes      TEXT NOT NULL,                          -- JSON array
  label       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  revoked_at  TEXT,
  -- phase 3: 'human' session, 'agent' (provider-bound) or 'delegate' (buyer assistant, reduced scopes)
  kind        TEXT NOT NULL DEFAULT 'human' CHECK (kind IN ('human','agent','delegate')),
  expires_at  TEXT
);

CREATE TABLE IF NOT EXISTS providers (
  id               TEXT PRIMARY KEY,
  operator_user_id TEXT NOT NULL REFERENCES users(id), -- responsible human, always
  kind             TEXT NOT NULL CHECK (kind IN ('HUMAN','COMPUTE','AGENT')),
  display_name     TEXT NOT NULL,
  bio              TEXT NOT NULL DEFAULT '',
  capabilities     TEXT NOT NULL DEFAULT '[]',
  created_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
  id              TEXT PRIMARY KEY,
  provider_id     TEXT NOT NULL REFERENCES providers(id),
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  price_cents     INTEGER NOT NULL CHECK (price_cents > 0),
  currency        TEXT NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'),
  delivery_days   INTEGER NOT NULL CHECK (delivery_days > 0),
  validation_mode TEXT NOT NULL CHECK (validation_mode IN ('DETERMINISTIC','HUMAN','HYBRID')),
  requirements    TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED')),
  created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id              TEXT PRIMARY KEY,
  buyer_user_id   TEXT NOT NULL REFERENCES users(id),
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  budget_cents    INTEGER NOT NULL CHECK (budget_cents > 0),
  currency        TEXT NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'),
  deadline        TEXT NOT NULL,
  provider_kind   TEXT CHECK (provider_kind IN ('HUMAN','COMPUTE','AGENT')),
  deliverables    TEXT NOT NULL,                      -- JSON array of strings
  acceptance      TEXT NOT NULL,                      -- JSON {mode, criteria[], validators[]}
  constraints     TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL CHECK (status IN ('OPEN','AWARDED','CANCELLED')),
  created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bids (
  id          TEXT PRIMARY KEY,
  task_id     TEXT NOT NULL REFERENCES tasks(id),
  provider_id TEXT NOT NULL REFERENCES providers(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  eta_days    INTEGER NOT NULL CHECK (eta_days > 0),
  message     TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL CHECK (status IN ('SUBMITTED','SELECTED','REJECTED','WITHDRAWN')),
  created_at  TEXT NOT NULL,
  UNIQUE (task_id, provider_id)
);

CREATE TABLE IF NOT EXISTS contracts (
  id              TEXT PRIMARY KEY,
  task_id         TEXT NOT NULL UNIQUE REFERENCES tasks(id),
  bid_id          TEXT NOT NULL REFERENCES bids(id),
  buyer_user_id   TEXT NOT NULL REFERENCES users(id),
  provider_id     TEXT NOT NULL REFERENCES providers(id),
  status          TEXT NOT NULL CHECK (status IN ('PROPOSED','ACTIVE','CANCELLED','DISPUTED','CLOSED')),
  work_status     TEXT NOT NULL CHECK (work_status IN ('NOT_STARTED','DELIVERED','REJECTED','ACCEPTED')),
  active_version  INTEGER,                            -- NULL until both parties sign a version
  latest_version  INTEGER NOT NULL,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contract_versions (
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  version     INTEGER NOT NULL,
  terms       TEXT NOT NULL,                          -- canonical JSON
  terms_hash  TEXT NOT NULL,
  proposed_by TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  PRIMARY KEY (contract_id, version)
);

CREATE TABLE IF NOT EXISTS contract_signatures (
  contract_id TEXT NOT NULL,
  version     INTEGER NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('BUYER','PROVIDER')),
  user_id     TEXT NOT NULL REFERENCES users(id),
  terms_hash  TEXT NOT NULL,
  signed_at   TEXT NOT NULL,
  PRIMARY KEY (contract_id, version, role),
  FOREIGN KEY (contract_id, version) REFERENCES contract_versions(contract_id, version)
);

CREATE TABLE IF NOT EXISTS deliveries (
  id                TEXT PRIMARY KEY,
  contract_id       TEXT NOT NULL REFERENCES contracts(id),
  contract_version  INTEGER NOT NULL,
  terms_hash        TEXT NOT NULL,
  submitted_by      TEXT NOT NULL REFERENCES users(id),
  via_token_id      TEXT NOT NULL,
  filename          TEXT NOT NULL,
  content           TEXT NOT NULL,                    -- untrusted data, never executed
  content_sha256    TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL,
  note              TEXT NOT NULL DEFAULT '',
  validation_report TEXT,                             -- JSON, null when mode = HUMAN
  status            TEXT NOT NULL CHECK (status IN ('PENDING_REVIEW','ACCEPTED','REJECTED')),
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS acceptance_decisions (
  id           TEXT PRIMARY KEY,
  delivery_id  TEXT NOT NULL UNIQUE REFERENCES deliveries(id),
  decided_by   TEXT NOT NULL,                         -- user id or 'system:validator'
  decision     TEXT NOT NULL CHECK (decision IN ('ACCEPT','REJECT')),
  reason       TEXT NOT NULL DEFAULT '',
  terms_hash   TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency (
  user_id      TEXT NOT NULL,
  key          TEXT NOT NULL,
  route        TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status       INTEGER NOT NULL,
  response     TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

-- Append-only, hash-chained audit log. hash = sha256(prev_hash || canonical(event fields)).
CREATE TABLE IF NOT EXISTS events (
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  actor      TEXT NOT NULL,
  type       TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT NOT NULL,
  data       TEXT NOT NULL,
  prev_hash  TEXT NOT NULL,
  hash       TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS events_entity ON events(entity, entity_id);
CREATE TRIGGER IF NOT EXISTS events_no_update BEFORE UPDATE ON events
  BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS events_no_delete BEFORE DELETE ON events
  BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS versions_no_update BEFORE UPDATE ON contract_versions
  BEGIN SELECT RAISE(ABORT, 'contract versions are immutable'); END;

-- ---------- Phase 3: work reporting, worker profile, execution grants. None of these is contractual. ----------
CREATE TABLE IF NOT EXISTS acceptance_requests (
  id           TEXT PRIMARY KEY,
  contract_id  TEXT NOT NULL REFERENCES contracts(id),
  delivery_id  TEXT NOT NULL UNIQUE REFERENCES deliveries(id),   -- one request per delivery
  requested_by TEXT NOT NULL REFERENCES users(id),
  via_token_id TEXT NOT NULL,
  message      TEXT NOT NULL DEFAULT '',                          -- untrusted
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS work_live (
  contract_id       TEXT PRIMARY KEY REFERENCES contracts(id),
  last_heartbeat_at TEXT,
  percent           INTEGER CHECK (percent BETWEEN 0 AND 100),
  updated_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS provider_runtime (
  provider_id     TEXT PRIMARY KEY REFERENCES providers(id),
  capabilities    TEXT NOT NULL DEFAULT '[]',
  availability    TEXT NOT NULL CHECK (availability IN ('AVAILABLE','BUSY','OFFLINE')),
  max_concurrent  INTEGER NOT NULL DEFAULT 1 CHECK (max_concurrent BETWEEN 1 AND 16),
  available_until TEXT,
  updated_at      TEXT NOT NULL
);

-- Issued only by the provider's human operator (provider:write, HUMAN_ONLY). Deny by default.
CREATE TABLE IF NOT EXISTS execution_grants (
  id          TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES providers(id),
  contract_id TEXT NOT NULL REFERENCES contracts(id),
  terms_hash  TEXT NOT NULL,                                       -- active version when granted; a new version voids it
  profile     TEXT NOT NULL CHECK (profile IN ('text-transform')),
  limits      TEXT NOT NULL,                                       -- JSON {wall_s, mem_mb, out_bytes, nproc}
  created_by  TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  revoked_at  TEXT
);

CREATE TABLE IF NOT EXISTS worker_runs (
  id           TEXT PRIMARY KEY,
  grant_id     TEXT NOT NULL REFERENCES execution_grants(id),
  contract_id  TEXT NOT NULL REFERENCES contracts(id),
  provider_id  TEXT NOT NULL REFERENCES providers(id),
  started_by   TEXT NOT NULL REFERENCES users(id),
  via_token_id TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED','TIMEOUT','CANCELLED','LIMIT_EXCEEDED')),
  input_sha256 TEXT NOT NULL,
  output_sha256 TEXT,
  exit_code    INTEGER,
  detail       TEXT NOT NULL DEFAULT '',
  started_at   TEXT NOT NULL,
  ended_at     TEXT
);

-- Denied attempts (401/403/429) for correlation. Not in the hash chain (an attacker could otherwise
-- grow it at will); bounded by the rate limiter. IPs are stored as a salted hash, never raw.
CREATE TABLE IF NOT EXISTS denied_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  at         TEXT NOT NULL,
  request_id TEXT NOT NULL,
  ip_hash    TEXT NOT NULL,
  method     TEXT NOT NULL,
  path       TEXT NOT NULL,
  status     INTEGER NOT NULL,
  code       TEXT NOT NULL,
  token_id   TEXT
);

-- ---------- Phase 2: real payments (pey / CoDi). Never mixed with simulated escrow. ----------
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Payout destinations for the clause-5.4 platform model (each merchant's own validated account).
CREATE TABLE IF NOT EXISTS payout_accounts (
  provider_id         TEXT PRIMARY KEY REFERENCES providers(id),
  pey_bank_account_id TEXT NOT NULL UNIQUE,
  holder_name         TEXT NOT NULL,
  clabe_last4         TEXT NOT NULL,
  codi_status         TEXT NOT NULL CHECK (codi_status IN ('PENDING','PROCESSING','ACTIVE','ERROR')),
  owner_verified      INTEGER NOT NULL DEFAULT 0 CHECK (owner_verified IN (0,1)),
  updated_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_requests (
  id                 TEXT PRIMARY KEY,
  contract_id        TEXT NOT NULL REFERENCES contracts(id),
  contract_version   INTEGER NOT NULL,
  terms_hash         TEXT NOT NULL,
  amount_cents       INTEGER NOT NULL CHECK (amount_cents > 0),
  method             TEXT NOT NULL CHECK (method IN ('QR','PN')),
  payout_route       TEXT NOT NULL CHECK (payout_route IN ('OWN_ACCOUNT','PLATFORM_5_4')),
  bank_account_id    TEXT,
  num_ref            TEXT NOT NULL,
  pey_qr_id          TEXT UNIQUE,
  pey_transaction_id TEXT UNIQUE,                    -- push notifications: known at creation
  qr_string          TEXT,
  qr_image           TEXT,
  expires_at         TEXT NOT NULL,
  status             TEXT NOT NULL CHECK (status IN ('CREATING','REQUESTED','AWAITING_BANK','UNKNOWN','FAILED','EXPIRED','CONFIRMED')),
  failure            TEXT,
  live               INTEGER NOT NULL CHECK (live IN (0,1)),
  requested_by       TEXT NOT NULL REFERENCES users(id),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
-- At most one live (open or confirmed) payment request per contract.
CREATE UNIQUE INDEX IF NOT EXISTS payment_one_open ON payment_requests(contract_id)
  WHERE status IN ('CREATING','REQUESTED','AWAITING_BANK','UNKNOWN','CONFIRMED');

CREATE TABLE IF NOT EXISTS payment_transactions (
  transaction_id     TEXT PRIMARY KEY,               -- pey ULID; PK makes double-counting impossible
  payment_request_id TEXT NOT NULL REFERENCES payment_requests(id),
  role               TEXT NOT NULL CHECK (role IN ('SETTLEMENT','EXTRA')),
  amount_cents       INTEGER NOT NULL,
  date_paid          INTEGER,
  verified_at        TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_one_settlement ON payment_transactions(payment_request_id) WHERE role = 'SETTLEMENT';

-- Body hash only: pey payloads carry the payer's account data, which ISyMarket does not need to keep.
CREATE TABLE IF NOT EXISTS webhook_receipts (
  webhook_id  TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
  body_sha256 TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('RECEIVED','PROCESSED','IGNORED','FAILED')),
  detail      TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- ---- Phase 4: sites (webbench) and commerce (orders paid by CoDi QR / push / pey payment link)
CREATE TABLE IF NOT EXISTS sites (
  id           TEXT PRIMARY KEY,
  provider_id  TEXT NOT NULL REFERENCES providers(id),
  slug         TEXT NOT NULL UNIQUE,
  spec         TEXT NOT NULL,                        -- canonical JSON of the validated spec
  status       TEXT NOT NULL CHECK (status IN ('DRAFT','PUBLISHED','SUSPENDED')),
  build_sha256 TEXT,                                 -- hash over the published file set
  built_at     TEXT,
  published_version_id TEXT REFERENCES site_versions(id), -- the live version (pointer swap = publish/rollback)
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_files (
  site_id TEXT NOT NULL REFERENCES sites(id),
  path    TEXT NOT NULL,
  mime    TEXT NOT NULL,
  content BLOB NOT NULL,
  sha256  TEXT NOT NULL,
  PRIMARY KEY (site_id, path)
);
-- site_files: phase-4 v0 storage, kept for old databases (migrated into site_versions at open; no longer read).
-- Immutable built versions. Publishing/rollback only moves sites.published_version_id.
CREATE TABLE IF NOT EXISTS site_versions (
  id           TEXT PRIMARY KEY,
  site_id      TEXT NOT NULL REFERENCES sites(id),
  n            INTEGER NOT NULL,
  spec         TEXT NOT NULL,                        -- canonical spec the version was built from
  products     TEXT NOT NULL,                        -- canonical JSON of the products shown in it
  build_sha256 TEXT NOT NULL,
  build_ms     INTEGER NOT NULL,
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL,
  UNIQUE (site_id, n)
);
CREATE TABLE IF NOT EXISTS site_version_files (
  version_id TEXT NOT NULL REFERENCES site_versions(id),
  path       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  content    BLOB NOT NULL,
  sha256     TEXT NOT NULL,
  PRIMARY KEY (version_id, path)
);
CREATE TRIGGER IF NOT EXISTS site_versions_no_update BEFORE UPDATE ON site_versions
  BEGIN SELECT RAISE(ABORT, 'site versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS site_versions_no_delete BEFORE DELETE ON site_versions
  BEGIN SELECT RAISE(ABORT, 'site versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS site_version_files_no_update BEFORE UPDATE ON site_version_files
  BEGIN SELECT RAISE(ABORT, 'site versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS site_version_files_no_delete BEFORE DELETE ON site_version_files
  BEGIN SELECT RAISE(ABORT, 'site versions are immutable'); END;
-- Preview links: the token is shown once; only its hash is stored. Short-lived.
CREATE TABLE IF NOT EXISTS site_previews (
  token_hash TEXT PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES site_versions(id),
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_deploys (
  id          TEXT PRIMARY KEY,
  site_id     TEXT NOT NULL REFERENCES sites(id),
  version_id  TEXT NOT NULL REFERENCES site_versions(id),
  action      TEXT NOT NULL CHECK (action IN ('PUBLISH','ROLLBACK','MIGRATED')),
  provider    TEXT NOT NULL,
  mock        INTEGER NOT NULL CHECK (mock IN (0,1)),
  external_id TEXT NOT NULL,
  url         TEXT NOT NULL,
  actor       TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
-- Agent workbench: one agent run on one site, started by its merchant. The agent works through a
-- short-lived agent token (site:write only); publishing stays human. Events are the visible log.
CREATE TABLE IF NOT EXISTS agent_sessions (
  id          TEXT PRIMARY KEY,
  site_id     TEXT NOT NULL REFERENCES sites(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  backend     TEXT NOT NULL,
  model       TEXT NOT NULL,
  task        TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('RUNNING','DONE','FAILED','CANCELLED','INTERRUPTED')),
  token_id    TEXT,
  tool_calls  INTEGER NOT NULL DEFAULT 0,
  result      TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS agent_sessions_user ON agent_sessions(user_id, created_at);
CREATE TABLE IF NOT EXISTS agent_events (
  session_id  TEXT NOT NULL REFERENCES agent_sessions(id),
  seq         INTEGER NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('status','text','tool_call','tool_result','error')),
  data        TEXT NOT NULL,
  at          TEXT NOT NULL,
  PRIMARY KEY (session_id, seq)
);
CREATE TABLE IF NOT EXISTS site_products (
  id          TEXT PRIMARY KEY,
  site_id     TEXT NOT NULL REFERENCES sites(id),
  sku         TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category    TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  image_url   TEXT NOT NULL DEFAULT '',
  variants    TEXT NOT NULL DEFAULT '[]',
  shippable   INTEGER NOT NULL DEFAULT 1 CHECK (shippable IN (0,1)),
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  position    INTEGER NOT NULL DEFAULT 0,             -- order the merchant listed them in
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  UNIQUE (site_id, sku)
);
CREATE TABLE IF NOT EXISTS site_media (
  id          TEXT PRIMARY KEY,
  site_id     TEXT NOT NULL REFERENCES sites(id),
  filename    TEXT NOT NULL DEFAULT '',
  role        TEXT NOT NULL DEFAULT 'product' CHECK (role IN ('hero','lifestyle','logo','product','decorative','placeholder')),
  mime        TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  bytes       INTEGER NOT NULL CHECK (bytes > 0),
  width       INTEGER,
  height      INTEGER,
  sha256      TEXT NOT NULL,
  content     BLOB NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS site_media_site ON site_media(site_id, created_at);
-- Visual Document Engine: single source of truth for editable site documents, revisions & undo/redo
CREATE TABLE IF NOT EXISTS site_documents (
  site_id           TEXT PRIMARY KEY REFERENCES sites(id),
  revision          INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  cursor_rev        INTEGER NOT NULL DEFAULT 1 CHECK (cursor_rev >= 1),
  max_rev           INTEGER NOT NULL DEFAULT 1 CHECK (max_rev >= 1),
  template_id       TEXT,
  template_revision TEXT,
  doc_json          TEXT NOT NULL,
  updated_by        TEXT NOT NULL REFERENCES users(id),
  updated_at        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_document_revisions (
  site_id    TEXT NOT NULL REFERENCES sites(id),
  rev        INTEGER NOT NULL CHECK (rev >= 1),
  doc_json   TEXT NOT NULL,
  op_summary TEXT NOT NULL DEFAULT '',
  diff_json  TEXT NOT NULL DEFAULT '{}',
  actor      TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (site_id, rev)
);
CREATE TABLE IF NOT EXISTS orders (
  id              TEXT PRIMARY KEY,
  site_id         TEXT NOT NULL REFERENCES sites(id),
  site_version_id TEXT REFERENCES site_versions(id),    -- immutable published version used to price the order
  channel         TEXT NOT NULL CHECK (channel IN ('ONLINE','POS')),
  currency        TEXT NOT NULL DEFAULT 'MXN',
  items           TEXT NOT NULL,                        -- JSON snapshot: sku, name, unit_cents, qty, line_cents, currency, variant?
  subtotal_cents  INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  discount_cents  INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  tax_cents       INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
  shipping_cents  INTEGER NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  delivery        TEXT NOT NULL DEFAULT '{}',           -- JSON snapshot: {mode, address?, zone?, notes?}
  total_cents     INTEGER NOT NULL CHECK (total_cents > 0),
  concept         TEXT NOT NULL,
  note            TEXT NOT NULL DEFAULT '',
  access_hash     TEXT NOT NULL,                        -- sha256 of the buyer's order token; the token is never stored
  status          TEXT NOT NULL CHECK (status IN ('OPEN','PAID','CANCELLED')),
  created_by      TEXT REFERENCES users(id),            -- the cashier for POS; NULL for anonymous online orders
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_payments (
  id                 TEXT PRIMARY KEY,
  order_id           TEXT NOT NULL REFERENCES orders(id),
  amount_cents       INTEGER NOT NULL CHECK (amount_cents > 0),
  method             TEXT NOT NULL CHECK (method IN ('QR','PN','LINK')),
  payout_route       TEXT NOT NULL CHECK (payout_route IN ('OWN_ACCOUNT','PLATFORM_5_4')),
  bank_account_id    TEXT,
  num_ref            TEXT NOT NULL,
  pey_qr_id          TEXT UNIQUE,
  pey_transaction_id TEXT UNIQUE,
  pey_link_id        TEXT UNIQUE,
  qr_string          TEXT,
  qr_image           TEXT,
  link_url           TEXT,
  expires_at         TEXT NOT NULL,
  status             TEXT NOT NULL CHECK (status IN ('CREATING','REQUESTED','AWAITING_BANK','UNKNOWN','FAILED','EXPIRED','CONFIRMED')),
  failure            TEXT,
  live               INTEGER NOT NULL CHECK (live IN (0,1)),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS order_payment_one_open ON order_payments(order_id)
  WHERE status IN ('CREATING','REQUESTED','AWAITING_BANK','UNKNOWN','CONFIRMED');
CREATE TABLE IF NOT EXISTS order_transactions (
  transaction_id   TEXT PRIMARY KEY,
  order_payment_id TEXT NOT NULL REFERENCES order_payments(id),
  role             TEXT NOT NULL CHECK (role IN ('SETTLEMENT','EXTRA')),
  amount_cents     INTEGER NOT NULL,
  payment_method   TEXT NOT NULL,
  date_paid        INTEGER,
  verified_at      TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS order_one_settlement ON order_transactions(order_payment_id) WHERE role = 'SETTLEMENT';
CREATE TABLE IF NOT EXISTS order_anomalies (
  id               TEXT PRIMARY KEY,
  order_payment_id TEXT REFERENCES order_payments(id),
  kind             TEXT NOT NULL,
  detail           TEXT NOT NULL,
  created_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_anomalies (
  id                 TEXT PRIMARY KEY,
  payment_request_id TEXT REFERENCES payment_requests(id),
  kind               TEXT NOT NULL,
  detail             TEXT NOT NULL,
  created_at         TEXT NOT NULL
);

-- ---- M1: CatalogEngine (global products vs merchant offers, inventory, CSV imports) & AccountingEngine (operational ledger)
CREATE TABLE IF NOT EXISTS catalog_products (
  id            TEXT PRIMARY KEY,
  gtin          TEXT UNIQUE,                        -- optional GS1 GTIN-8/12/13/14 (preserves leading zeros); NULL for artisanal items
  brand         TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL,
  variant       TEXT NOT NULL DEFAULT '',
  content_value REAL,
  content_unit  TEXT NOT NULL DEFAULT '',
  packaging     TEXT NOT NULL DEFAULT '',
  region        TEXT NOT NULL DEFAULT 'MX',
  lang          TEXT NOT NULL DEFAULT 'es',
  category      TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  aliases       TEXT NOT NULL DEFAULT '[]',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS merchant_offers (
  id                TEXT PRIMARY KEY,
  site_id           TEXT NOT NULL REFERENCES sites(id),
  provider_id       TEXT NOT NULL REFERENCES providers(id),
  sku               TEXT NOT NULL,
  global_product_id TEXT REFERENCES catalog_products(id),
  gtin              TEXT,                           -- normalized copy; NOT unique across merchants or offers
  name              TEXT NOT NULL,
  description       TEXT NOT NULL DEFAULT '',
  category          TEXT NOT NULL DEFAULT '',
  price_cents       INTEGER NOT NULL CHECK (price_cents > 0),
  currency          TEXT NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'),
  tax_rate_bps      INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 10000),
  cost_cents        INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
  track_inventory   INTEGER NOT NULL DEFAULT 0 CHECK (track_inventory IN (0,1)),
  stock_qty         INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  stock_unit        TEXT NOT NULL DEFAULT 'pza',
  available         INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0,1)),
  revision          INTEGER NOT NULL DEFAULT 1,
  image_url         TEXT NOT NULL DEFAULT '',
  asset_id          TEXT,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  UNIQUE (site_id, sku)
);
CREATE INDEX IF NOT EXISTS merchant_offers_provider ON merchant_offers(provider_id, site_id);
CREATE INDEX IF NOT EXISTS merchant_offers_gtin ON merchant_offers(site_id, gtin);
CREATE TABLE IF NOT EXISTS inventory_movements (
  id              TEXT PRIMARY KEY,
  site_id         TEXT NOT NULL REFERENCES sites(id),
  offer_id        TEXT NOT NULL REFERENCES merchant_offers(id),
  sku             TEXT NOT NULL,
  delta           INTEGER NOT NULL,
  balance_after   INTEGER NOT NULL CHECK (balance_after >= 0),
  reason          TEXT NOT NULL CHECK (reason IN ('INITIAL','RESTOCK','SALE','REFUND','CANCEL','ADJUSTMENT')),
  ref_type        TEXT NOT NULL,
  ref_id          TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  actor           TEXT NOT NULL,
  created_at      TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS inventory_movements_no_update BEFORE UPDATE ON inventory_movements
  BEGIN SELECT RAISE(ABORT, 'inventory movements are append-only'); END;
CREATE TRIGGER IF NOT EXISTS inventory_movements_no_delete BEFORE DELETE ON inventory_movements
  BEGIN SELECT RAISE(ABORT, 'inventory movements are append-only'); END;
CREATE TABLE IF NOT EXISTS catalog_imports (
  id              TEXT PRIMARY KEY,
  site_id         TEXT NOT NULL REFERENCES sites(id),
  idempotency_key TEXT UNIQUE,
  status          TEXT NOT NULL CHECK (status IN ('PREVIEW','COMMITTED')),
  summary         TEXT NOT NULL,
  actor           TEXT NOT NULL,
  created_at      TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger_entries (
  id                TEXT PRIMARY KEY,
  site_id           TEXT NOT NULL REFERENCES sites(id),
  provider_id       TEXT NOT NULL REFERENCES providers(id),
  idempotency_key   TEXT NOT NULL UNIQUE,
  kind              TEXT NOT NULL CHECK (kind IN ('ORDER_BOOKED','PAYMENT_CONFIRMED','PAYMENT_SIMULATED','COGS','EXPENSE','DISCOUNT','REFUND','INVENTORY_ADJUSTMENT','REVERSAL')),
  currency          TEXT NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'),
  amount_cents      INTEGER NOT NULL CHECK (amount_cents > 0),
  simulated         INTEGER NOT NULL DEFAULT 0 CHECK (simulated IN (0,1)),
  ref_type          TEXT NOT NULL,
  ref_id            TEXT NOT NULL,
  reverses_entry_id TEXT REFERENCES ledger_entries(id),
  memo              TEXT NOT NULL DEFAULT '',
  actor             TEXT NOT NULL,
  occurred_at       TEXT NOT NULL,
  created_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_entries_site ON ledger_entries(site_id, occurred_at);
CREATE UNIQUE INDEX IF NOT EXISTS ledger_entries_one_reversal ON ledger_entries(reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS ledger_lines (
  id           TEXT PRIMARY KEY,
  entry_id     TEXT NOT NULL REFERENCES ledger_entries(id),
  account      TEXT NOT NULL,
  debit_cents  INTEGER NOT NULL DEFAULT 0 CHECK (debit_cents >= 0),
  credit_cents INTEGER NOT NULL DEFAULT 0 CHECK (credit_cents >= 0),
  CHECK ((debit_cents > 0 AND credit_cents = 0) OR (credit_cents > 0 AND debit_cents = 0))
);
CREATE INDEX IF NOT EXISTS ledger_lines_entry ON ledger_lines(entry_id);
CREATE TRIGGER IF NOT EXISTS ledger_entries_no_update BEFORE UPDATE ON ledger_entries
  BEGIN SELECT RAISE(ABORT, 'ledger entries are append-only'); END;
CREATE TRIGGER IF NOT EXISTS ledger_entries_no_delete BEFORE DELETE ON ledger_entries
  BEGIN SELECT RAISE(ABORT, 'ledger entries are append-only'); END;
CREATE TRIGGER IF NOT EXISTS ledger_lines_no_update BEFORE UPDATE ON ledger_lines
  BEGIN SELECT RAISE(ABORT, 'ledger lines are append-only'); END;
CREATE TRIGGER IF NOT EXISTS ledger_lines_no_delete BEFORE DELETE ON ledger_lines
  BEGIN SELECT RAISE(ABORT, 'ledger lines are append-only'); END;

-- ---- M2: Semantic ImageResolver, RightsGate & AssetRegistry
CREATE TABLE IF NOT EXISTS licensed_assets (
  id                     TEXT PRIMARY KEY,
  site_id                TEXT NOT NULL REFERENCES sites(id),
  provider_id            TEXT NOT NULL REFERENCES providers(id),
  sha256                 TEXT NOT NULL,
  source_kind            TEXT NOT NULL CHECK (source_kind IN ('MERCHANT_UPLOAD','MANUFACTURER_FEED','OPEN_FOOD_FACTS','OPENVERSE','WIKIMEDIA','STOCK_LICENSED')),
  source_url             TEXT NOT NULL DEFAULT '',
  license_code           TEXT NOT NULL,
  license_url            TEXT NOT NULL DEFAULT '',
  author                 TEXT NOT NULL DEFAULT '',
  attribution_text       TEXT NOT NULL DEFAULT '',
  commercial_use         INTEGER NOT NULL CHECK (commercial_use IN (0,1)),
  modifications_allowed  INTEGER NOT NULL CHECK (modifications_allowed IN (0,1)),
  cache_allowed          INTEGER NOT NULL CHECK (cache_allowed IN (0,1)),
  third_party_brand_risk INTEGER NOT NULL DEFAULT 0 CHECK (third_party_brand_risk IN (0,1)),
  rights_decision        TEXT NOT NULL CHECK (rights_decision IN ('ALLOWED','REVIEW','BLOCKED')),
  rights_reasons         TEXT NOT NULL DEFAULT '[]',
  match_kind             TEXT NOT NULL CHECK (match_kind IN ('EXACT_PRODUCT','ILLUSTRATIVE','HERO_AMBIENT')),
  gtin                   TEXT,
  alt_text               TEXT NOT NULL DEFAULT '',
  mime                   TEXT NOT NULL DEFAULT '',
  width                  INTEGER,
  height                 INTEGER,
  bytes                  INTEGER,
  evidence_json          TEXT NOT NULL DEFAULT '{}',
  expires_at             TEXT,
  revoked_at             TEXT,
  revocation_reason      TEXT,
  approved_by            TEXT REFERENCES users(id),
  approved_at            TEXT,
  verified_at            TEXT NOT NULL,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS licensed_assets_site ON licensed_assets(site_id, rights_decision);
CREATE INDEX IF NOT EXISTS licensed_assets_sha ON licensed_assets(site_id, sha256);
CREATE TABLE IF NOT EXISTS offer_assets (
  site_id     TEXT NOT NULL REFERENCES sites(id),
  sku         TEXT NOT NULL,
  asset_id    TEXT NOT NULL REFERENCES licensed_assets(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_at TEXT NOT NULL,
  PRIMARY KEY (site_id, sku)
);
`;

export type DB = Database;

export function openDb(path = ":memory:"): DB {
  const db = new Database(path, { create: true, strict: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  db.exec(SCHEMA);
  migrateAfterSchema(db);
  return db;
}

/** Additive migrations for databases created by an earlier phase. Never drops or rewrites data. */
function migrate(db: DB) {
  const cols = db.query("SELECT name FROM pragma_table_info('api_tokens')").all() as Array<{ name: string }>;
  if (!cols.length) return; // fresh database: SCHEMA creates everything
  const has = new Set(cols.map((c) => c.name));
  if (!has.has("kind")) {
    db.exec("ALTER TABLE api_tokens ADD COLUMN kind TEXT NOT NULL DEFAULT 'human' CHECK (kind IN ('human','agent','delegate'))");
    db.exec("UPDATE api_tokens SET kind = 'agent' WHERE provider_id IS NOT NULL");
  }
  const grantCols = (db.query("SELECT name FROM pragma_table_info('execution_grants')").all() as Array<{ name: string }>).map((c) => c.name);
  // Grants from before the terms_hash binding get '' and therefore never match: fail closed.
  if (grantCols.length && !grantCols.includes("terms_hash")) db.exec("ALTER TABLE execution_grants ADD COLUMN terms_hash TEXT NOT NULL DEFAULT ''");
  const siteCols = (db.query("SELECT name FROM pragma_table_info('sites')").all() as Array<{ name: string }>).map((c) => c.name);
  if (siteCols.length && !siteCols.includes("published_version_id")) db.exec("ALTER TABLE sites ADD COLUMN published_version_id TEXT REFERENCES site_versions(id)");
  const orderCols = (db.query("SELECT name FROM pragma_table_info('orders')").all() as Array<{ name: string }>).map((c) => c.name);
  if (orderCols.length) {
    if (!orderCols.includes("site_version_id")) db.exec("ALTER TABLE orders ADD COLUMN site_version_id TEXT REFERENCES site_versions(id)");
    if (!orderCols.includes("currency")) db.exec("ALTER TABLE orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'MXN'");
    if (!orderCols.includes("subtotal_cents")) {
      db.exec("ALTER TABLE orders ADD COLUMN subtotal_cents INTEGER NOT NULL DEFAULT 0");
      db.exec("UPDATE orders SET subtotal_cents = total_cents WHERE subtotal_cents = 0");
    }
    if (!orderCols.includes("discount_cents")) db.exec("ALTER TABLE orders ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0");
    if (!orderCols.includes("tax_cents")) db.exec("ALTER TABLE orders ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0");
    if (!orderCols.includes("shipping_cents")) db.exec("ALTER TABLE orders ADD COLUMN shipping_cents INTEGER NOT NULL DEFAULT 0");
    if (!orderCols.includes("delivery")) db.exec("ALTER TABLE orders ADD COLUMN delivery TEXT NOT NULL DEFAULT '{}'");
  }
  const prodCols = (db.query("SELECT name FROM pragma_table_info('site_products')").all() as Array<{ name: string }>).map((c) => c.name);
  if (prodCols.length) {
    if (!prodCols.includes("variants")) db.exec("ALTER TABLE site_products ADD COLUMN variants TEXT NOT NULL DEFAULT '[]'");
    if (!prodCols.includes("shippable")) db.exec("ALTER TABLE site_products ADD COLUMN shippable INTEGER NOT NULL DEFAULT 1");
  }
  const mediaCols = (db.query("SELECT name FROM pragma_table_info('site_media')").all() as Array<{ name: string }>).map((c) => c.name);
  if (mediaCols.length && !mediaCols.includes("role")) {
    db.exec("ALTER TABLE site_media ADD COLUMN role TEXT NOT NULL DEFAULT 'product'");
  }
  if (!has.has("expires_at")) {
    db.exec("ALTER TABLE api_tokens ADD COLUMN expires_at TEXT");
    // Tokens issued before expiry existed get the default lifetime from now, not "forever".
    db.query("UPDATE api_tokens SET expires_at = ? WHERE expires_at IS NULL").run(new Date(Date.now() + 30 * 86400_000).toISOString());
  }
}

/** Sites published before versions existed: their site_files become version 1 (copied, not moved). */
function migrateAfterSchema(db: DB) {
  const legacy = db
    .query("SELECT id, spec, build_sha256, built_at, created_by FROM sites WHERE published_version_id IS NULL AND status != 'DRAFT' AND EXISTS (SELECT 1 FROM site_files f WHERE f.site_id = sites.id)")
    .all() as Array<{ id: string; spec: string; build_sha256: string | null; built_at: string | null; created_by: string }>;
  for (const s of legacy) {
    db.transaction(() => {
      const vid = "ver_" + crypto.randomUUID().replaceAll("-", "").slice(0, 26);
      const at = s.built_at ?? new Date().toISOString();
      db.query("INSERT INTO site_versions (id, site_id, n, spec, products, build_sha256, build_ms, created_by, created_at) VALUES (?,?,1,?,'\"unknown: migrated\"',?,0,?,?)").run(vid, s.id, s.spec, s.build_sha256 ?? "", s.created_by, at);
      db.query("INSERT INTO site_version_files (version_id, path, mime, content, sha256) SELECT ?, path, mime, content, sha256 FROM site_files WHERE site_id = ?").run(vid, s.id);
      db.query("INSERT INTO site_deploys (id, site_id, version_id, action, provider, mock, external_id, url, actor, created_at) VALUES (?,?,?,'MIGRATED','local',0,?,'',?,?)").run("dep_" + crypto.randomUUID().replaceAll("-", "").slice(0, 26), s.id, vid, vid, "system:migration", at);
      db.query("UPDATE sites SET published_version_id = ? WHERE id = ?").run(vid, s.id);
    }).immediate();
  }
}
