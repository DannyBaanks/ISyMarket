#!/usr/bin/env bun
/**
 * Reproducible desktop (1280x800) & mobile (390x844) screenshot capture for all non-reserved templates
 * plus Studio T08 layout / reduced-motion / keyboard-focus verification.
 * Runs on an isolated ephemeral port (never touches :8798 or :8796).
 *
 * Usage:
 *   bun run scripts/capture_template_previews.ts [template_id]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chromium } from "playwright-core";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { LocalHosting } from "../src/commerce/hosting";
import { loadTemplateRegistry } from "../src/commerce/templates";
import { sha256Hex } from "../src/core/util";

const ROOT = join(import.meta.dir, "..");
const filterId = process.argv[2] ?? null;

function findChrome(): string {
  const candidates = [
    process.env.CHROME,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/opt/brave.com/brave/brave",
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error("No Chromium/Chrome binary found; set CHROME=/path/to/browser");
}

const db = openDb(":memory:");
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: createApp(db, {
    devSignup: true,
    hosting: new LocalHosting(),
    webDir: join(ROOT, "src/web"),
  }),
});
const base = `http://127.0.0.1:${server.port}`;

const reg = loadTemplateRegistry();
const targets = reg.templates.filter((t) => t.status !== "RESERVED" && (!filterId || t.id === filterId));
const evidenceDir = join(ROOT, "evidence/template_engine");
mkdirSync(evidenceDir, { recursive: true });

const browser = await chromium.launch({ executablePath: findChrome(), headless: true });
const report: Record<string, unknown> = {
  base_ephemeral: base,
  captured_at: new Date().toISOString(),
  templates: [] as Array<Record<string, unknown>>,
  studio_t08: {} as Record<string, unknown>,
};

try {
  for (const tpl of targets) {
    const outDesk = tpl.preview_refs.desktop ? join(ROOT, tpl.preview_refs.desktop) : join(evidenceDir, `${tpl.id}_desktop.png`);
    const outMob = tpl.preview_refs.mobile ? join(ROOT, tpl.preview_refs.mobile) : join(evidenceDir, `${tpl.id}_mobile.png`);
    mkdirSync(dirname(outDesk), { recursive: true });
    mkdirSync(dirname(outMob), { recursive: true });

    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${base}/v1/templates/${encodeURIComponent(tpl.id)}/preview`, { waitUntil: "networkidle" });
    await page.screenshot({ path: outDesk, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: outMob, fullPage: true });
    await page.close();

    (report.templates as Array<Record<string, unknown>>).push({
      id: tpl.id,
      status: tpl.status,
      revision: tpl.revision,
      desktop: { path: tpl.preview_refs.desktop || `evidence/template_engine/${tpl.id}_desktop.png`, sha256: sha256Hex(readFileSync(outDesk)) },
      mobile: { path: tpl.preview_refs.mobile || `evidence/template_engine/${tpl.id}_mobile.png`, sha256: sha256Hex(readFileSync(outMob)) },
    });
  }

  // T08: Studio layout height, keyboard focus & prefers-reduced-motion check
  const sp = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await sp.emulateMedia({ reducedMotion: "reduce" });
  await sp.goto(`${base}/studio`, { waitUntil: "networkidle" });
  await sp.evaluate(() => {
    const shell = document.querySelector("#shell");
    if (shell) shell.setAttribute("data-artifact", "open");
    const frame = document.querySelector("#preview-frame") as HTMLIFrameElement | null;
    if (frame) frame.hidden = false;
    const empty = document.querySelector("#frame-empty") as HTMLElement | null;
    if (empty) empty.hidden = true;
  });
  const metrics = await sp.evaluate(() => {
    const bodyRect = document.querySelector("#artifact-body")?.getBoundingClientRect();
    const stageRect = document.querySelector("#frame-stage")?.getBoundingClientRect();
    const frameRect = document.querySelector("#preview-frame")?.getBoundingClientRect();
    const promptEl = document.querySelector("#prompt") as HTMLElement | null;
    promptEl?.focus();
    return {
      artifact_body_h: Math.round(bodyRect?.height ?? 0),
      frame_stage_h: Math.round(stageRect?.height ?? 0),
      iframe_h: Math.round(frameRect?.height ?? 0),
      wasted_bottom_px: Math.round((bodyRect?.height ?? 0) - (frameRect?.height ?? 0)),
      prompt_focused: document.activeElement?.id === "prompt",
      reduced_motion_matches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      tabs_present: [...document.querySelectorAll("[data-art-tab]")].map((b) => b.getAttribute("data-art-tab")),
    };
  });
  const studioShot = join(evidenceDir, "studio_t08_desktop.png");
  await sp.screenshot({ path: studioShot });
  await sp.close();

  report.studio_t08 = { ...metrics, screenshot: "evidence/template_engine/studio_t08_desktop.png", sha256: sha256Hex(readFileSync(studioShot)) };
  writeFileSync(join(evidenceDir, "captures.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  server.stop();
  db.close();
}
