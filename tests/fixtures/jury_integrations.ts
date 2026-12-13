// Stand-alone child for ui_jury_check.ts. No network access to providers.
import { strict as assert } from "node:assert";
import { checkPey } from "../../scripts/jury_pey";
import { linqWebhookUrl } from "../../src/channels/linq_readiness";

const number = process.env.LINQ_NUMBER!;
const peyKey = crypto.randomUUID();
let checks = 0;
globalThis.fetch = (async (input: string, init?:RequestInit) => {
  if (init?.method !== "GET" || init.redirect !== "error") throw new Error("Expected read-only request");
  const headers = new Headers(init.headers);
  if (input === "https://api.pey.mx/bank-account/test-id" && headers.get("authorization") === "Bearer "+peyKey) {
    checks++;
    return Response.json({id:"test-id",codiStatus:"ACTIVE"});
  }
  if (headers.get("authorization") !== "Bearer "+process.env.LINQ_API_KEY) throw new Error("Expected test key.");
  if (input.endsWith("/v3/phone_numbers")) return Response.json({phone_numbers:[{line_status:"ACTIVE",phone_number:number}]});
  if (input.endsWith("/v3/webhook-subscriptions")) return Response.json({subscriptions:[{
    target_url:linqWebhookUrl(process.env.ISYMARKET_PUBLIC_URL!), subscribed_events:["message.received"],is_active:true,phone_numbers:[number],
  }]});
  throw new Error("Unexpected network request.");
}) as typeof fetch;
assert.equal(await checkPey(peyKey,"test-id"),"ACTIVE");
assert.equal(await checkPey(peyKey,".."),null);
assert.equal(await checkPey(peyKey,"/test-id"),null);
assert.equal(checks,1);
await import("../../scripts/jury");
