// F12 helper: one process hitting a shared bucket N times on the database given as argv[2].
import { openDb } from "../../src/core/db";
import { DEFAULT_LIMITS, RateLimiter } from "../../src/core/ratelimit";
const db = openDb(process.argv[2]!);
const rl = new RateLimiter({ ...DEFAULT_LIMITS, authFail: { max: 1_000_000, windowS: 600 } }, Date.now, db);
const n = Number(process.argv[3]);
for (let i = 0; i < n; i++) rl.hit("authFail", "203.0.113.9");
db.close();
