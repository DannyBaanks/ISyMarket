// Sustitución del aviso de privacidad SÓLO en el build de GitHub Pages (dist-pages),
// sin tocar src/web/privacidad.html: al abrir privacidad.html directo, un módulo mínimo
// invoca mountPagesDemoNotice() (aviso_demo.js) y muestra el aviso de la demostración.
// El aviso de operaciones reales queda íntegro en el propio HTML y accesible con ?real=1.
// Función pura sobre el HTML, para probarla sin ejecutar el build (que limpia dist-pages).
const MODULE_TAG =
  '<script type="module">import { mountPagesDemoNotice } from "./aviso_demo.js";\nmountPagesDemoNotice();</script>';

export function applyPagesDemoNotice(html: string): string {
  if (html.includes("aviso_demo.js")) return html; // idempotente: no se inyecta dos veces
  return html.replace('<script type="module" src="/privacidad_modo.js"></script>', "")
    .replace("</body>", `${MODULE_TAG}\n</body>`);
}
