import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { tmpdir } from "node:os";
import { unlinkSync } from "node:fs";
import { harness, future } from "./helpers";
import { openDb } from "../src/core/db";
import { getTask } from "../src/market/tasks";

// ---- Busco backend: photo_data_url, condition, delivery_options ----

/** Bytes of a real-shape JPEG (SOI + marker, filler, EOI). pad controls the size. */
const jpegBytes = (pad = 64) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(pad, 0xab), Buffer.from([0xff, 0xd9])]);
const jpegDataUrl = (pad = 64) => `data:image/jpeg;base64,${jpegBytes(pad).toString("base64")}`;

function buscoBody(overrides: Record<string, unknown> = {}) {
  return {
    title: "Busco impresora láser",
    description: "Cualquier marca, que imprima bien.",
    budget_cents: 30000,
    deadline: future(10),
    provider_kind: null,
    deliverables: ["Busco impresora láser"],
    acceptance: { mode: "HUMAN", criteria: ["Imprime página de prueba sin manchas"] },
    constraints: "Solo CDMX, pago al recoger",
    ...overrides,
  };
}

describe("Busco backend", () => {
  test("POST /v1/tasks acepta foto+condition+delivery_options; los muestra el encargo y no el listado", async () => {
    const h = harness();
    const u = await h.user("busca1");
    const photo = jpegDataUrl(2048);
    const r = await u.call("POST", "/v1/tasks", buscoBody({ photo_data_url: photo, condition: "LIKE_NEW", delivery_options: ["INCLUDE_TRANSPORT", "PICKUP"] }));
    expect(r.status).toBe(201);
    expect(r.json.condition).toBe("LIKE_NEW");
    expect(r.json.delivery_options).toEqual(["INCLUDE_TRANSPORT", "PICKUP"]);
    expect(r.json.photo_data_url).toBe(photo);
    expect(r.json.acceptance).toEqual({ mode: "HUMAN", criteria: ["Imprime página de prueba sin manchas"], validators: [] });
    expect(r.json.constraints).toBe("Solo CDMX, pago al recoger");
    expect(r.json.provider_kind).toBe(null);

    // Whoever consults the task sees the new fields (including the photo) on the detail view.
    const g = await h.anon.call("GET", `/v1/tasks/${r.json.id}`);
    expect(g.status).toBe(200);
    expect(g.json.photo_data_url).toBe(photo);
    expect(g.json.condition).toBe("LIKE_NEW");
    expect(g.json.delivery_options).toEqual(["INCLUDE_TRANSPORT", "PICKUP"]);

    // The listing is NOT inflated with the image bytes: flag instead of the data URL.
    const list = await h.anon.call("GET", "/v1/tasks");
    const row = (list.json as any[]).find((t) => t.id === r.json.id);
    expect(row).toBeDefined();
    expect(row.photo_data_url).toBeUndefined();
    expect(row.has_photo).toBe(true);
    expect(row.condition).toBe("LIKE_NEW");
    expect(row.delivery_options).toEqual(["INCLUDE_TRANSPORT", "PICKUP"]);

    // The raw image never enters the audit chain (event data), only the has_photo flag.
    const ev = h.db.query("SELECT data FROM events WHERE type = 'task.published' AND entity_id = ?").get(r.json.id) as { data: string };
    expect(ev.data).not.toContain(photo);
    expect(ev.data).not.toContain("base64");
    expect(JSON.parse(ev.data).has_photo).toBe(true);
  });

  test("compatibilidad: el payload de siempre (sin campos Busco) sigue funcionando", async () => {
    const h = harness();
    const u = await h.user("busca2");
    const r = await u.call("POST", "/v1/tasks", buscoBody());
    expect(r.status).toBe(201);
    expect(r.json.condition).toBe(null);
    expect(r.json.delivery_options).toEqual([]);
    expect(r.json.photo_data_url).toBe(null);
    const list = await h.anon.call("GET", "/v1/tasks");
    const row = (list.json as any[]).find((t) => t.id === r.json.id);
    expect(row.has_photo).toBe(false);
    expect(row.condition).toBe(null);
    expect(row.delivery_options).toEqual([]);
  });

  test("photo_data_url: rechaza URL remota, HTML, mime ajeno, no-JPEG real y >250 KiB", async () => {
    const h = harness();
    const u = await h.user("busca3");
    const bad: unknown[] = [
      "https://evil.test/foto.jpg",                                     // remote URL: the server fetches nothing
      "http://evil.test/foto.jpg",
      "<html><img src=x onerror=alert(1)>",                              // HTML, not a data URL
      `data:text/html;base64,${Buffer.from("<html>").toString("base64")}`, // wrong mime (text/html)
      `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64")}`, // wrong mime (PNG)
      `data:image/jpeg;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x47]).toString("base64")}`, // JPEG mime, PNG bytes
      "data:image/jpeg;base64,!!!not-base64!!!",                          // invalid base64
      "data:image/jpeg;base64,",                                        // empty payload
    ];
    for (const photo of bad) {
      const r = await u.call("POST", "/v1/tasks", buscoBody({ photo_data_url: photo }));
      expect(r.status).toBe(400);
    }
    // 250 KiB = 256000 decoded bytes: 256006 is over the cap, 255994 is inside it.
    const over = await u.call("POST", "/v1/tasks", buscoBody({ photo_data_url: jpegDataUrl(256000) }));
    expect(over.status).toBe(400);
    expect(String(over.json.error.message)).toContain("250");
    const ok = await u.call("POST", "/v1/tasks", buscoBody({ photo_data_url: jpegDataUrl(255988), condition: "ANY" }));
    expect(ok.status).toBe(201);
    expect(ok.json.has_photo ?? true).toBeTruthy();
    // An empty string is treated as absent (old UI sending "" must not break).
    const none = await u.call("POST", "/v1/tasks", buscoBody({ photo_data_url: "" }));
    expect(none.status).toBe(201);
    expect(none.json.photo_data_url).toBe(null);
  });

  test("condition: sólo NEW|LIKE_NEW|USED|ANY; ausente = null", async () => {
    const h = harness();
    const u = await h.user("busca4");
    for (const condition of ["NEW", "LIKE_NEW", "USED", "ANY"]) {
      const r = await u.call("POST", "/v1/tasks", buscoBody({ condition }));
      expect(r.status).toBe(201);
      expect(r.json.condition).toBe(condition);
    }
    const bad = await u.call("POST", "/v1/tasks", buscoBody({ condition: "BROKEN" }));
    expect(bad.status).toBe(400);
  });

  test("delivery_options: máximo DOS distintas, sin repetir, sólo valores válidos", async () => {
    const h = harness();
    const u = await h.user("busca5");
    const ok1 = await u.call("POST", "/v1/tasks", buscoBody({ delivery_options: ["PICKUP"] }));
    expect(ok1.status).toBe(201);
    expect(ok1.json.delivery_options).toEqual(["PICKUP"]);
    const ok2 = await u.call("POST", "/v1/tasks", buscoBody({ delivery_options: ["MEET_HALF", "PICKUP"] }));
    expect(ok2.status).toBe(201);
    expect(ok2.json.delivery_options).toEqual(["MEET_HALF", "PICKUP"]);
    const bad: Array<[string, unknown, RegExp]> = [
      ["tres opciones", ["INCLUDE_TRANSPORT", "PICKUP", "MEET_HALF"], /at most 2/],
      ["duplicadas", ["PICKUP", "PICKUP"], /distinct/],
      ["valor fuera de la lista", ["PICKUP", "SHIPPING"], /one of/],
      ["no es array", "PICKUP", /array/],
    ];
    for (const [, v, msg] of bad) {
      const r = await u.call("POST", "/v1/tasks", buscoBody({ delivery_options: v }));
      expect(r.status).toBe(400);
      expect(String(r.json.error.message)).toMatch(msg);
    }
  });

  test("migración: BD legada gana las columnas Busco, es idempotente y no pierde datos", () => {
    const path = `${tmpdir()}/isymarket-busco-mig-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
    // A phase-1 database (tasks WITHOUT the Busco columns) with one surviving task.
    const old = new Database(path, { create: true, strict: true });
    old.exec(`CREATE TABLE users (id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE tasks (id TEXT PRIMARY KEY, buyer_user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, description TEXT NOT NULL, budget_cents INTEGER NOT NULL CHECK (budget_cents > 0), currency TEXT NOT NULL DEFAULT 'MXN' CHECK (currency = 'MXN'), deadline TEXT NOT NULL, provider_kind TEXT CHECK (provider_kind IN ('HUMAN','COMPUTE','AGENT')), deliverables TEXT NOT NULL, acceptance TEXT NOT NULL, constraints TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK (status IN ('OPEN','AWARDED','CANCELLED')), created_at TEXT NOT NULL);`);
    old.query("INSERT INTO users VALUES ('usr_legacy','legacy','Legacy','2026-01-01T00:00:00Z')").run();
    old
      .query("INSERT INTO tasks (id, buyer_user_id, title, description, budget_cents, deadline, deliverables, acceptance, constraints, status, created_at) VALUES ('tsk_legacy','usr_legacy','Viejo','Encargo previo',100,'2100-01-01T00:00:00Z','[\"cosa\"]','{\"mode\":\"HUMAN\",\"criteria\":[\"c\"],\"validators\":[]}','','OPEN','2026-01-01T00:00:00Z')")
      .run();
    old.close();

    // First open migrates (adds the columns); second open is a no-op (idempotent).
    const db = openDb(path);
    const db2 = openDb(path);
    const cols = (db2.query("SELECT name FROM pragma_table_info('tasks')").all() as Array<{ name: string }>).map((c) => c.name);
    for (const c of ["photo_data_url", "condition", "delivery_options"]) expect(cols).toContain(c);
    const row = db2.query("SELECT photo_data_url, condition, delivery_options FROM tasks WHERE id = 'tsk_legacy'").get() as Record<string, string | null>;
    expect(row).toEqual({ photo_data_url: null, condition: null, delivery_options: "[]" });
    // Legacy rows hydrate through the market module like new ones.
    const t = getTask(db2, "tsk_legacy") as Record<string, unknown>;
    expect(t.title).toBe("Viejo");
    expect(t.photo_data_url).toBe(null);
    expect(t.condition).toBe(null);
    expect(t.delivery_options).toEqual([]);
    // The CHECK constraint on migrated rows behaves as in a fresh database.
    expect(() => db2.query("UPDATE tasks SET condition = 'BROKEN' WHERE id = 'tsk_legacy'").run()).toThrow();
    db.close();
    db2.close();
    try {
      unlinkSync(path);
    } catch {}
  });
});
