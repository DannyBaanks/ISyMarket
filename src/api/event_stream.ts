import { authenticate, requireScope, type Principal } from "../core/auth";
import type { DB } from "../core/db";
import { invalid } from "../core/util";
import { listMyEvents } from "../market/work";

// All app instances in a worker share this budget. Bound the registry by the
// total cap, so rejected clients never allocate per-IP or per-principal state.
const active = new Set<{ token: string; user: string; ip: string }>();

function acquire(p: Principal, ip: string) {
  if (active.size >= 128) return null;
  let token = 0, user = 0, address = 0;
  for (const slot of active) {
    if (slot.token === p.tokenId && ++token >= 2) return null;
    if (slot.user === p.userId && ++user >= 4) return null;
    if (slot.ip === ip && ++address >= 12) return null;
  }
  const slot = { token: p.tokenId, user: p.userId, ip };
  active.add(slot);
  return () => active.delete(slot);
}

export function eventStream(db: DB, p: Principal, req: Request, url: URL, ip: string): Response {
  requireScope(p, "market:read");
  const lastId = req.headers.get("last-event-id") ?? url.searchParams.get("after") ?? "0";
  if (!/^[0-9]{1,15}$/.test(lastId)) throw invalid("Last-Event-ID must be a sequence number");
  if (req.signal.aborted) return new Response(null, { status: 204 });
  const release = acquire(p, ip);
  if (!release) return Response.json({ error: { code: "RATE_LIMITED", message: "too many active streams" } }, {
    status: 429, headers: { "retry-after": "5", "cache-control": "no-store" },
  });

  const enc = new TextEncoder();
  let after = Number(lastId);
  let timer: ReturnType<typeof setInterval> | undefined;
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const start = performance.now();
  let lastWrite = start;
  const finish = () => {
    if (!release()) return;
    clearInterval(timer);
    req.signal.removeEventListener("abort", finish);
    try { controller?.close(); } catch { /* already cancelled */ }
  };
  try {
    const stream = new ReadableStream<Uint8Array>({
      start(ctrl) {
        controller = ctrl;
        const push = () => {
          try {
            const now = performance.now();
            if (now - start >= 300_000 || now - lastWrite >= 30_000) return finish();
            // Do not query SQLite or advance the resume cursor past unread data.
            if ((ctrl.desiredSize ?? 0) <= 0) return;
            authenticate(db, req.headers.get("authorization"));
            const { events, next_after } = listMyEvents(db, p, { after, limit: 200 });
            const data = events.map(e => `id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
            ctrl.enqueue(enc.encode(data || ": keepalive\n\n"));
            after = next_after;
            lastWrite = now;
          } catch { finish(); }
        };
        req.signal.addEventListener("abort", finish, { once: true });
        ctrl.enqueue(enc.encode("retry: 2000\n\n"));
        timer = setInterval(push, 1000);
        push();
      },
      cancel: finish,
    }, { highWaterMark: 2 });
    return new Response(stream, { headers: {
      "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no",
    } });
  } catch (err) {
    finish();
    throw err;
  }
}
