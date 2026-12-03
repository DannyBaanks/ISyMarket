import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { openDb } from "../core/db";
import { createApp, parseFrameAncestors } from "./server";
import { reapOrphanRuns } from "../worker/runs";
import { sandboxAvailable } from "../worker/sandbox";
import { builderHealthy, builderSocket } from "../commerce/build";
import { hostingFromEnv } from "../commerce/hosting";
import { draftModelFromEnv } from "../commerce/assistant";
import { createConverseAdapter } from "../commerce/conversation";
import { reapOrphanSessions, workbenchFromEnv } from "../agents/workbench";
import { FixturePeyClient } from "../payments/fixture_pey";
import { HttpPeyClient } from "../payments/pey_client";
import { pinPaymentsMode, type PaymentsConfig, type PaymentsMode } from "../payments/payments";

const dbPath = process.env.ISYMARKET_DB ?? "data/isymarket.sqlite";
if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
const db = openDb(dbPath);
const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? "127.0.0.1";
const devSignup = process.env.ISYMARKET_DEV_SIGNUP === "1";

const mode = (process.env.PEY_MODE ?? "off") as PaymentsMode;
if (!["off", "fixture", "live"].includes(mode)) throw new Error("PEY_MODE must be off, fixture or live");
const webhookSecret = process.env.PEY_WEBHOOK_SECRET ?? (mode === "fixture" ? "whsec_" + Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64") : "");
if (mode === "live" && (!process.env.PEY_API_KEY || !webhookSecret.startsWith("whsec_"))) throw new Error("live mode needs PEY_API_KEY and PEY_WEBHOOK_SECRET");
const payments: PaymentsConfig = {
  mode,
  client: mode === "live" ? new HttpPeyClient(process.env.PEY_API_KEY!, process.env.PEY_BASE_URL ?? "https://api.pey.mx") : mode === "fixture" ? new FixturePeyClient() : null,
  webhookSecret,
  accountOwnerHandle: process.env.PEY_ACCOUNT_OWNER_HANDLE ?? null,
  platformAuthorized: process.env.PEY_PLATFORM_AUTHORIZED_5_4 === "1",
  qrExpirationS: Math.max(360, Number(process.env.PEY_QR_EXPIRATION_S ?? 900)),
};
pinPaymentsMode(db, mode);
const orphans = reapOrphanRuns(db);
if (orphans) console.error(`closed ${orphans} worker run(s) orphaned by a previous crash`);

// Site publishing and worker runs need bwrap; without it they fail closed. Say so at start.
// With ISYMARKET_BUILDER_SOCKET, site builds go to the builder sidecar instead (docker-compose.yml).
const sandbox = (await sandboxAvailable()) ? "ok" : "unavailable";
const sock = builderSocket();
const builder = sock
  ? ((await builderHealthy(sock)) ? "socket-ok" : "socket-down")
  : process.env.ISYMARKET_LEGACY_WEBBENCH === "1"
    ? "local-bwrap"
    : "document-ir-native";
const hosting = hostingFromEnv();
const siteModel = draftModelFromEnv();
const workbench = workbenchFromEnv(process.env, dbPath);
const orphanSessions = reapOrphanSessions(db);
if (orphanSessions) console.error(`closed ${orphanSessions} agent session(s) left running by a previous process`);
if (workbench.backends.some((b) => b.operatorOnly) && !["127.0.0.1", "localhost", "::1"].includes(hostname))
  throw new Error("operator-only agent backends (codex, claude-code, agy) run on loopback only: set HOST=127.0.0.1");
const corsOrigins = (process.env.ISYMARKET_CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const isAiStudioPreview = /^ais-(dev|pre)-/.test(process.env.K_SERVICE ?? "");
const frameAncestors = parseFrameAncestors(process.env.ISYMARKET_FRAME_ANCESTORS, { allowAiStudioPreview: isAiStudioPreview });
const converseAdapter = createConverseAdapter(process.env);
const server = Bun.serve({ port, hostname, fetch: createApp(db, { devSignup, payments, hosting, siteModel, converseAdapter, frameAncestors, workbench, webDir: join(import.meta.dir, "../web"), publicUrl: process.env.ISYMARKET_PUBLIC_URL ?? null, corsOrigins }) });
console.log(`isymarket listening on http://${server.hostname}:${server.port} db=${dbPath} dev_signup=${devSignup} payments=${mode} owner=${payments.accountOwnerHandle ?? "-"} sandbox=${sandbox} builder=${builder} hosting=${hosting.name} cors=${corsOrigins.length ? corsOrigins.join(",") : "off"} assistant=${siteModel ? siteModel.name : "off"} ai_editor=${converseAdapter ? converseAdapter.model : "local-parser"} agents=${workbench.backends.map((b) => b.id + (b.operatorOnly ? "(operator)" : "")).join(",") || "off"}`);
