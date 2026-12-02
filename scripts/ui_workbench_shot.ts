// usage: bun run scripts/ui_workbench_shot.ts [outdir]   (needs the demo server on :8795 and data/demo-workbench/state.json)
// Visual check of the "Taller del agente" panel. Reads the @danny token from state.json and puts it
// in localStorage (never printed), runs one fixture session from the GUI, saves screenshots here.
import { chromium } from "playwright-core";
const dir = process.argv[2] ?? "evidence/workbench_live";
const stateDir = `${import.meta.dir}/../data/demo-workbench`;
const st = await Bun.file(`${stateDir}/state.json`).json();
const base = "http://127.0.0.1:8795";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 1600 } });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(base);
await page.evaluate((t) => {
  localStorage.setItem("ism.accounts", JSON.stringify({ danny: { token: t } }));
  localStorage.setItem("ism.current", "danny");
}, st.token);
await page.reload();
await page.click('button[data-view="business"]');
await page.click("text=/la-espiga");
await page.waitForSelector(".workbench .term");
await page.locator(".workbench").scrollIntoViewIfNeeded();
await page.locator(".workbench").screenshot({ path: `${dir}/shot_1_last_session.png` });
await page.selectOption('.workbench select', "fixture");
await page.fill(".workbench textarea", "Pon el eslogan: Pan calientito desde las 7 y genera la vista previa.");
await page.click("text=Poner a trabajar al agente");
await page.waitForFunction(() => /DONE|FAILED|CANCELLED/.test(document.querySelector(".workbench .row:nth-of-type(3)")?.textContent ?? document.querySelector(".workbench")!.textContent!), null, { timeout: 60_000 }).catch(() => {});
await page.waitForTimeout(1500);
await page.locator(".workbench").screenshot({ path: `${dir}/shot_2_fixture_run.png` });
console.log(JSON.stringify({ errors, log: (await page.locator(".workbench .term").innerText()).slice(0, 1200) }, null, 1));
await browser.close();
