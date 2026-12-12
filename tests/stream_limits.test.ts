import { expect, spyOn, test } from "bun:test";
import { harness } from "./helpers";

test("SSE bounds active streams, pauses unread streams and releases slots on cancel and abort", async () => {
  const h = harness();
  const user = await h.user("stream_reader");
  const connect = (signal?: AbortSignal) => h.app(new Request("http://t/v1/events/stream", {
    headers: { authorization: "Bearer " + user.token }, signal,
  }));
  const abort = new AbortController();
  const first = await connect(abort.signal);
  const second = await connect();
  const query = spyOn(h.db, "query");
  try {
    expect([first.status, second.status]).toEqual([200, 200]);
    const busy = await connect();
    expect(busy.status).toBe(429);
    expect(busy.headers.has("retry-after")).toBe(true);
    query.mockClear();
    await Bun.sleep(1100);
    expect(query).not.toHaveBeenCalled();
    abort.abort();
    const replacement = await connect();
    expect(replacement.status).toBe(200);
    await replacement.body!.cancel();
    const again = await connect();
    expect(again.status).toBe(200);
    await again.body!.cancel();
  } finally {
    query.mockRestore();
    await first.body!.cancel();
    await second.body!.cancel();
    h.db.close();
  }
});

test("global 429s retain request IDs and Retry-After with one log sample and no further SQL", async () => {
  const h = harness(undefined, { limits: { global: { max: 1, windowS: 60 } } });
  expect((await h.anon.call("GET", "/v1/config")).status).toBe(200);
  const query = spyOn(h.db, "query");
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    for (let i = 0; i < 3; i++) {
      const result = await h.anon.call("GET", "/v1/config");
      expect(result.status).toBe(429);
      expect(result.headers.has("retry-after")).toBe(true);
      expect(result.headers.has("x-request-id")).toBe(true);
    }
    expect(query).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
    query.mockRestore();
    h.db.close();
  }
});
