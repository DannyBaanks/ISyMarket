# Evidence Report — ISyMarket Template Library v1 + Visual Document Engine

**Date:** 2026-12-02
**Repo:** `/home/danny/Development/ISyCo Git/ISyMarket`
**Scope:** Platform contracts, Visual Document Engine IR v1, Template Library v1 registry (20 reserved slots + 2 technical fixtures), REST/Workbench tools, Studio browser/editor UI, and ChatGPT handoff.
**Important:** The 20 final artistic templates are **NOT** created here (`published: 0, reserved: 20, technical_fixtures: 2`). ChatGPT owns their design and implementation in the isolated worktree.

## Gates Matrix (T01–T12)

| Gate | Description | Status | Evidence / Verification |
|---|---|---|---|
| **T01** | Baseline regression (151 existing tests + new tests) | `DEMONSTRATED` | `bun test --timeout 15000` → **155 pass, 0 fail** (22 files) |
| **T02** | Registry validation, discovery filters, 20 reserved slots separated from 2 technical fixtures, zero absolute paths | `DEMONSTRATED` | `bun run scripts/build_template_catalog.ts` (`total=22 published=0 reserved=20 technical_fixtures=2`) + `tests/template_engine.test.ts` |
| **T03** | `template.apply` preserves commercial data (SKUs/prices/variants/shipping/payments), draft-only, reproducible published snapshot | `DEMONSTRATED` | `tests/template_engine.test.ts` (`T03/T04/T05`) |
| **T04** | Deterministic IR→HTML roundtrip & `node.set_text` preserves all other nodes | `DEMONSTRATED` | `tests/template_engine.test.ts` (`htmlA === htmlB`, sibling preservation) |
| **T05** | Responsive `node.move` / `node.resize` / `node.set_style` & `undo` / `redo` | `DEMONSTRATED` | `tests/template_engine.test.ts` |
| **T06** | Optimistic concurrency (`409 REVISION_CONFLICT`), atomic rollback on batch failure, cross-tenant `404` | `DEMONSTRATED` | `tests/template_engine.test.ts` (`T06/T07`) |
| **T07** | XSS escaping, `custom_block` sanitizer, `SITE_CSP` sandbox without `allow-same-origin`, nonce-gated `postMessage`, zero payment/publish tools in editor | `DEMONSTRATED` | `tests/template_engine.test.ts` (`T06/T07`) |
| **T08** | Real desktop/mobile captures, Studio preview height (`wasted_bottom_px = 0`), keyboard focus, `prefers-reduced-motion` | `DEMONSTRATED` | `bun run scripts/capture_template_previews.ts` → `evidence/template_engine/captures.json` (`artifact_body_h=693, iframe_h=693, wasted_bottom_px=0, prompt_focused=true, reduced_motion_matches=true`) |
| **T09** | Workbench tools (`site_list_templates`, `site_get_template`, `site_preview_template`, `site_apply_template`, `document.*`) executed with compact payloads | `DEMONSTRATED` | `tests/template_engine.test.ts` (`T09/T10/T11`) |
| **T10** | Migration of legacy pre-document store to `DocumentIR`, publish v2, rollback to v1 | `DEMONSTRATED` | `tests/template_engine.test.ts` (`T09/T10/T11`) |
| **T11** | Café Bruma (45/65/75/220 MXN, variants, shipping rules, photo role reuse warning) & Distrito Sneaker (6 exact MXN prices) | `DEMONSTRATED` | `tests/studio_audit.test.ts` + `tests/template_engine.test.ts` |
| **T12** | Standalone handoff doc + isolated worktree reproducible by clean agent | `DEMONSTRATED` | `docs/TEMPLATE_ENGINE_HANDOFF.md` + worktree `ISyMarket-templates-chatgpt` (`feat/chatgpt-20-templates`) |

## Artifact SHA-256 Hashes

- `templates/fixtures/fx_dark_streetwear/preview_desktop.png`: `ca96ba96c4bc56d11c3f3ef69b14d138ee2a7703842a781c9c6e5a5a90de4be3`
- `templates/fixtures/fx_dark_streetwear/preview_mobile.png`: `3399745b2ff2ca8902c61b2b31f5ba51a9a35d218d573b5c0ee371bbb9b5d1ed`
- `templates/fixtures/fx_editorial_cafe/preview_desktop.png`: `e2ca8827c546042d5b01bab41073b95a0d8bd55493f890b66ff1b14b975e11c5`
- `templates/fixtures/fx_editorial_cafe/preview_mobile.png`: `dd4c416a521677d65ab754382ee5dd92f503cd491e578fa8595e2b00ff0117f6`
- `evidence/template_engine/studio_t08_desktop.png`: `351162f0ce87bc8adbd5ac8d4054b7c14a2de4784a1d85d8956a27f6d2809b9b`

## Explicitly Not Implemented (Out of MVP Scope)

- Freeform drag-and-drop canvas reparenting (reordering is done via `node.move` / Up-Down inspector controls).
- Freeform vector/canvas drawing.
- The 20 final artistic templates (`tpl_01_streetwear`..`tpl_20_mercado_local` remain `RESERVED` for ChatGPT).
