import { expect, test } from "bun:test";
import { ALL_WORKBENCH_TOOLS, wireToolName } from "../src/agents/workbench";

test("CoDiA Diseñador covers the Studio functions and uses their wire schemas", async () => {
  const docs = new URL("../docs/codia/", import.meta.url);
  const prompt = await Bun.file(new URL("crear-disenador.txt", docs)).text();
  const tools = await Bun.file(new URL("codia-tools.json", docs)).json();
  expect(tools).toEqual(ALL_WORKBENCH_TOOLS.map(tool => ({
    type: "function",
    function: { name: wireToolName(tool.name), description: tool.description, parameters: tool.parameters },
  })));
  for (const tool of ALL_WORKBENCH_TOOLS) {
    expect(prompt).toMatch(new RegExp(`\\b${wireToolName(tool.name)}\\b`));
  }
});
