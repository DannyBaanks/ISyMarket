// Entrada directa del servidor. Pages usa el módulo de su compilación estática.
import { ensureConfig, isDemoMode } from "./avisos.js";
import { demoNoticeNodes } from "./aviso_demo.js";

if (new URLSearchParams(location.search).get("real") !== "1") {
  const cfg = await ensureConfig();
  const main = document.querySelector("main.pv-main");
  if (main && isDemoMode(cfg)) {
    const classes = { meta: "pv-meta", foot: "pv-foot" };
    main.replaceChildren(...demoNoticeNodes(cfg, classes, "/privacidad?real=1"));
    document.title = "Aviso de privacidad (demostración) — ISyMarket";
  }
}
