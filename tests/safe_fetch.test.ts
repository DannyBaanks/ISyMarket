import { expect, spyOn, test } from "bun:test";
import type { PeerCertificate } from "node:tls";
import * as dns from "node:dns/promises";
import { assertSafeRemoteUrl, isPrivateOrReservedIp, safeFetch } from "../src/core/sanitize";

test("safeFetch pins the checked address, preserves host and TLS identity, and checks redirects separately", async () => {
  const names: string[] = [];
  const lookup = spyOn(dns, "lookup").mockImplementation((async (name: string) => {
    names.push(name);
    return names.length === 1 ? [{ family: 4, address: "93.184.216.34" }] : [{ family: 6, address: "2606:4700:4700::1111" }];
  }) as unknown as typeof dns.lookup);
  const calls: Array<{ url: string; init: BunFetchRequestInit }> = [];
  const fetchImpl = async (url: string, init: BunFetchRequestInit) => {
    calls.push({ url, init });
    if (calls.length === 1) return new Response(null, { status: 302, headers: { location: "/second" } });
    return new Response("ok");
  };
  try {
    const res = await safeFetch("https://store.invalid:9443/first", { headers: { host: "ignored.invalid" } }, { fetchImpl });
    expect(await res.text()).toBe("ok");
    expect(names).toEqual(["store.invalid", "store.invalid"]);
    expect(calls.map(c => c.url)).toEqual(["https://93.184.216.34:9443/first", "https://[2606:4700:4700::1111]:9443/second"]);
    for (const { init } of calls) {
      expect(new Headers(init.headers).get("host")).toBe("store.invalid:9443");
      expect(init.redirect).toBe("manual");
      expect(init.proxy).toBe(false);
      expect(init.keepalive).toBe(false);
      expect(init.tls?.serverName).toBe("store.invalid");
      expect(init.tls?.rejectUnauthorized).toBe(true);
      const verify = init.tls!.checkServerIdentity!;
      expect(verify("93.184.216.34", { subjectaltname: "DNS:store.invalid" } as PeerCertificate)).toBeUndefined();
      expect(verify("93.184.216.34", { subjectaltname: "DNS:other.invalid" } as PeerCertificate)).toBeInstanceOf(Error);
    }
  } finally {
    lookup.mockRestore();
  }
});

test("private and mixed answers fail before transport, including after a redirect", async () => {
  const lookup = spyOn(dns, "lookup").mockImplementation((async () => [
    { family: 4, address: "93.184.216.34" }, { family: 6, address: "::1" },
  ]) as unknown as typeof dns.lookup);
  let sent = 0;
  const fetchImpl = async () => {
    sent++;
    return new Response(null, { status: 302, headers: { location: "https://mixed.invalid/" } });
  };
  try {
    await expect(safeFetch("https://mixed.invalid/", {}, { fetchImpl })).rejects.toThrow(/private/);
    expect(sent).toBe(0);
    await expect(safeFetch("https://93.184.216.34/", {}, { fetchImpl })).rejects.toThrow(/private/);
    expect(sent).toBe(1);
    expect((await assertSafeRemoteUrl("https://[2606:4700:4700::1111]/")).hostname).toBe("[2606:4700:4700::1111]");
    for (const address of ["0:0:0:0:0:0:0:1", "::ffff:7f00:1", "2001:db8::1", "192.0.2.1"]) {
      expect(isPrivateOrReservedIp(address)).toBe(true);
    }
  } finally {
    lookup.mockRestore();
  }
});

test("cross-origin redirects clear caller headers and reject forwarding a body", async () => {
  const requests: Headers[] = [];
  const fetchImpl = async (_url: string, init: BunFetchRequestInit) => {
    requests.push(new Headers(init.headers));
    return requests.length === 1
      ? new Response(null, { status: 302, headers: { location: "https://1.1.1.1/" } })
      : new Response(null, { status: 204 });
  };
  const headers = { authorization: "sample", "x-custom": "sample" };
  await safeFetch("https://93.184.216.34/", { headers }, { fetchImpl });
  expect(requests[0]!.has("authorization")).toBe(true);
  expect([...requests[1]!.entries()]).toEqual([["host", "1.1.1.1"]]);
  requests.length = 0;
  await expect(safeFetch("https://93.184.216.34/", { method: "POST", body: "sample" }, { fetchImpl })).rejects.toThrow(/cross-origin/);
  expect(requests).toHaveLength(1);
});
