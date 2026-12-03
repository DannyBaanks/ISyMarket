# Revisión previa a publicación — 2026-12-03

Repositorio local: ISyMarket, independiente del monorepo ISyCo. Se publica la rama main
con sus commits; no se incluyen modificaciones sin commit de las capturas phase2_ui,
phase4_ui y phase4_onboarding ni los archivos locales de evidence/security/xss.

- No hay archivos .env ni bases SQLite rastreados; no se registraron .env en el historial.
- scripts/secret_scan.ts examinó 446 archivos de trabajo rastreados y 688 blobs históricos
  de texto, además de 4 archivos locales no ignorados. Identificó 22 coincidencias:
  16 fixtures sintéticos y 6 coincidencias CLABE-like revisadas manualmente.
- Las 6 coincidencias CLABE-like son dos fracciones decimales del bundle Three.js
  (showcase.js), repetidas en el árbol actual y dos blobs históricos; no son cuentas bancarias.
  El escáner devuelve exit 1 por esos falsos positivos; no se oculta ese resultado.
- Una revisión adicional de los 864 blobs del historial (incluidos binarios) no encontró
  coincidencias con las credenciales activas del servidor ni de gh, ni claves con formatos
  NVIDIA NIM, Google, Anthropic o GitHub fine-grained. Solo se informaron ubicaciones/digests;
  no se imprimieron valores de credenciales.
- data/, node_modules/, .env*, secrets/ y SQLite están excluidos por .gitignore.
- No se cambió la licencia del proyecto ni se publicaron datos locales de tiendas.

Esta revisión acotada no garantiza que un escáner detecte cualquier dato sensible posible.
La evidencia de pagos corresponde a fixtures; no demuestra cobros productivos.
