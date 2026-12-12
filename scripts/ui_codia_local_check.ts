// End-to-end loopback wizard. All executables here are test doubles, no external login.
import { strict as assert } from "node:assert";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { acceptFirstVisitNotice } from "./ui_accept_notice";

const root = mkdtempSync(join(tmpdir(), "studio-login-"));
const dbPath = join(root, "demo.sqlite");
const db = openDb(dbPath);
const out = process.argv[2];
if (out) mkdirSync(out);
const binaries = { codex: join(root, "codex"), claude: join(root, "claude"), grok: join(root, "grok") };
for (const path of Object.values(binaries)) writeFileSync(path, `#!/bin/sh
case "$1" in
  login|auth) test -d "$HOME/.codex" && test -d "$HOME/.claude" && test -d "$HOME/.grok" || exit 2
              test -z "$OPENAI_API_KEY$ANTHROPIC_API_KEY$XAI_API_KEY" || exit 3
              exit 0 ;;
esac
exec "${process.execPath}" --no-env-file run "${join(import.meta.dir, "../tests/fixtures/fake_agent_cli.ts")}" "$@"
`, { mode: 0o700 });

const app = createApp(db, { devSignup: true, webDir: join(import.meta.dir, "../src/web"),
  workbench: { dbPath, backends: [], operatorHandles: [], local: { desktop: false, binaries } } });
const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: req => app(req) });
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/brave-browser", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(server.url.origin + "/studio?conectar=1");
  await acceptFirstVisitNotice(page);
  const wizard = page.locator("#codia-dialog");
  const client = (provider: string) => wizard.locator('[data-provider="' + provider + '"]');
  await client("codex").waitFor();
  assert.equal(await wizard.locator("#cd-token").count(), 0);
  if (out) await page.screenshot({ path: join(out, "cuentas.png") });
  await page.setViewportSize({ width: 360, height: 740 });
  for (const provider of ["codex", "claude", "grok"]) {
    await client(provider).getByText("Conectar", { exact: true }).click();
    const code = await wizard.locator(".cd-pin").innerText();
    const command = await wizard.locator("code").innerText();
    const id = command.split(" ").at(-1)!;
    assert.match(id, /^[0-9a-f]{32}$/);
    assert.equal(id.slice(-6).toUpperCase(), code);
    assert(await wizard.evaluate(w => w.scrollWidth <= w.clientWidth));
    const helper = Bun.spawn([process.execPath, "--no-env-file", "run", join(import.meta.dir, "codia-login.ts"), id], {
      env: { ISYMARKET_DB: dbPath, HOME: root, PATH: root + ":/usr/bin:/bin", OPENAI_API_KEY: "not-a-real-key" },
      stdin: new Blob([code + "\n"]), stderr: "pipe", stdout: "pipe",
    });
    assert.equal(await helper.exited, 0, await new Response(helper.stderr).text());
    const refresh = wizard.getByText("Comprobar ahora");
    if (await refresh.isVisible()) await refresh.click();
    await client(provider).getByText("Continuar", { exact: true }).waitFor();
    if (out) await page.screenshot({ path: join(out, provider + ".png") });
  }
  await client("claude").getByText("Usar", { exact: true }).click();
  assert.equal(await page.locator("#backend-select").inputValue(), "personal-claude");
  await page.locator("#backend-select").selectOption("personal-claude::sonnet");
  await page.locator("#codia-memory").check();
  await page.reload();
  await page.waitForFunction(() => document.querySelector<HTMLSelectElement>("#backend-select")?.value === "personal-claude::sonnet");
  assert(await page.locator("#codia-memory").isChecked());
  await page.locator("#prompt").fill("Mi tienda de discos. Cambia el eslogan.");
  await page.locator("#send-btn").click();
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.getByText(/Listo \(site_get/).first().waitFor();
  if (await page.locator("#shell").getAttribute("data-rail") === "closed") await page.locator("#open-rail").click();
  await page.locator("#codia-account").click();
  await client("claude").getByText("Desvincular").click();
  await client("claude").getByText("Conectar").waitFor();
  assert.equal(await page.locator('#backend-select option[value^="personal-claude"]').count(), 0);
  assert.deepEqual(errors, []);
  console.log("OK pairing, isolation, mobile, reload, model selection, edits via real MCP, unlink");
} finally {
  await browser.close();
  server.stop(true);
  db.close();
}
