# ADR 0004 · Sistema visual editorial y vitrina 3D opcional

Fecha: 2026-12-02 · Estado: aceptada (pendiente de aceptación visual de Danny)

## Contexto
El panel parecía un formulario administrativo: catálogo como textarea con plecas, versiones como tabla de
hashes, sin dirección de arte. Se pidió un producto, con al menos una experiencia Three.js con sentido.

## Decisión
- **Dirección de arte editorial:** papel `#f5f3ee`, tinta `#17201d`, acento verde petróleo `#0e5e55`; Fraunces
  (titulares) e Inter (UI), OFL-1.1, servidas localmente. Nada de emojis decorativos, glass ni gradientes.
  Tokens en `src/web/app.css`; la tienda pública (`tienda.css`) usa los mismos tokens pero no lleva 3D.
- **Vitrina 3D (`src/web-src/showcase.ts`, three 0.187.0):** el catálogo del borrador sobre un pedestal; cada
  producto mira a la cámara y se enfoca al editar su fila. Solo en el panel del comerciante, nunca detrás de
  campos ni en el camino de compra.
- **Presupuesto:** import dinámico al entrar en pantalla (IntersectionObserver), 30 fps, DPR ≤ 1.75, pausa
  fuera de pantalla o pestaña oculta, `dispose()` completo con `forceContextLoss`. Sin WebGL, `saveData` o
  `deviceMemory < 4`: tarjetas CSS estáticas (`data-mode="flat:<motivo>"`). `prefers-reduced-motion`: un cuadro
  estático (`3d:estático`).
- **Seguridad:** los nombres de producto se dibujan como píxeles en canvas; iconos como máscaras CSS para que
  `#view` no contenga `svg/img/script` (lo exige `ui_xss_check`). Sin CDN; `scripts/build_web.ts --check`
  detecta assets que no salgan de una build limpia.

## Costo medido (`scripts/ui_a11y_cost_check.ts`)
Carga inicial: app.js 83 KB, app.css 43 KB, fuentes 115 KB; three.js **no** se descarga en Mercado.
Vitrina: 560 KB sin comprimir (≈139 KB gzip) solo al abrir un sitio. El servidor no comprime hoy; añadir gzip
es un cambio de backend aparte.

## Consecuencias
- La vista previa sigue abriéndose en pestaña nueva: su CSP (`frame-ancestors 'none'`) impide incrustarla, a propósito.
- No hay diff entre versiones: la API de versiones no devuelve spec ni productos y no se inventa.
- No probado en teléfono físico ni GPU real (solo Chrome headless con SwiftShader).
