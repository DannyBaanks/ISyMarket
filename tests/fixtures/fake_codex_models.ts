// Model metadata only. This fixture must never receive a prompt or a tool.
import { createInterface } from "node:readline";
const reply = (id: number, result: object) => console.log(JSON.stringify({ id, result }));
let ready = false;
for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line);
  if (request.method === "initialize") reply(request.id, {});
  else if (request.method === "initialized") ready = true;
  else if (request.method === "model/list" && ready && request.params.includeHidden === false) {
    const names = ["6.3-Astra", "6.2-Sol", "6.2-Astra", "6.1-Terra", "6.1-Sol", "6-Astra", "6-Sol", "6-Luna", "5.6-Luna"];
    const data = names.map(name => ({
      id: "gpt-" + name.toLowerCase(), displayName: "GPT-" + name, hidden: false,
      isDefault: name === "6.2-Sol", defaultReasoningEffort: "medium",
      supportedReasoningEfforts: ["low", "medium", "high", "xhigh", "max", "persistent", "ultra"].map(reasoningEffort => ({ reasoningEffort })),
    }));
    reply(request.id, { data: [...data, { id: "internal", hidden: true }, { id: "--invalid", hidden: false }] });
    break;
  } else process.exit(1);
}
