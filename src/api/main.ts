import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { openDb } from "../core/db";
import { createApp } from "./server";

const dbPath = process.env.ISYMARKET_DB ?? "data/isymarket.sqlite";
if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
const db = openDb(dbPath);
const port = Number(process.env.PORT ?? 8787);
const hostname = process.env.HOST ?? "127.0.0.1";
const devSignup = process.env.ISYMARKET_DEV_SIGNUP === "1";

const server = Bun.serve({ port, hostname, fetch: createApp(db, { devSignup, webDir: join(import.meta.dir, "../web") }) });
console.log(`isymarket listening on http://${server.hostname}:${server.port} db=${dbPath} dev_signup=${devSignup}`);
