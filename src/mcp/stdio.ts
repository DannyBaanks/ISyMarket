// MCP over stdio for a local agent. stdout is the protocol channel: every log goes to stderr.
// Opens the ISyMarket database directly (same machine as the server) and authenticates the token
// from ISYMARKET_TOKEN on startup and again on every tool call.
//   ISYMARKET_DB=data/isymarket.sqlite ISYMARKET_TOKEN=ism_... bun run src/mcp/stdio.ts
console.log = console.info = console.debug = console.warn = (...a: unknown[]) => console.error(...a);

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { authenticate } from "../core/auth";
import { openDb } from "../core/db";
import { buildMcpServer } from "./tools";

const token = process.env.ISYMARKET_TOKEN ?? "";
const dbPath = process.env.ISYMARKET_DB ?? "data/isymarket.sqlite";
const db = openDb(dbPath);
const authz = "Bearer " + token;
try {
  authenticate(db, authz);
} catch {
  console.error("[isymarket-mcp] ISYMARKET_TOKEN is missing, invalid, revoked or expired");
  process.exit(2);
}
delete process.env.ISYMARKET_TOKEN; // nothing spawned later inherits it
const server = buildMcpServer(db, () => authenticate(db, authz));
await server.connect(new StdioServerTransport());
console.error(`[isymarket-mcp] stdio ready db=${dbPath}`);
