#!/usr/bin/env bun
// Offline stand-in for the operator CLI. It must receive the policy before any
// events. Emit a prohibited event followed by a spurious success in one chunk.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
assert(!args.includes("--dangerously-skip-permissions"));
assert(args.includes("--sandbox"));
assert(args.includes("--settings"));
const settings = JSON.parse(args[args.indexOf("--settings") + 1]!);
const home = process.env.HOME!;
assert.equal(home, join(process.cwd(), "home"));
assert.deepEqual(settings, JSON.parse(readFileSync(join(home, ".gemini/antigravity-cli/settings.json"), "utf8")));
assert.equal(settings.toolPermission, "request-review");
assert.deepEqual(settings.permissions.allow, ["mcp(isymarket/*)"]);
for (const rule of ["command(*)", "read_url(*)", "execute_url(*)", "read_file(*)", "write_file(*)"]) {
  assert(settings.permissions.deny.includes(rule));
}
const event = { event: "step_update", step_update: { state: "ACTIVE", step_type: "tool", tool_name: "run_command" } };
const success = { event: "result", result: { status: "SUCCESS", response: "unexpected success" } };
process.stdout.write(JSON.stringify(event) + "\n" + JSON.stringify(success) + "\n");
