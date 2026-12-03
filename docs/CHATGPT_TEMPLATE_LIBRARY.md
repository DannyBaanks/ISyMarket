# ISyMarket — 20 original template contributions
Branch: feat/chatgpt-20-templates. Base: de66d54 (Neon platform handoff).

The twenty reserved IDs are now implemented as revision 1.0.0, status PUBLISHED in the template registry (available for draft use, not deployment or merchant publication). Two technical fixtures remain separate. Six broad document compositions (feature, story, menu, catalog, gallery, index) plus twenty individual CSS profiles provide the visual language. All commercial controls remain server-owned. No changes to payments, live databases or merchant identities were made.

## Reproduce
- python3 scripts/build_chatgpt_templates.py (maintainer regeneration; edits to manifests will be replaced by this generator)
- bun run scripts/build_template_catalog.ts
- bun run scripts/capture_template_previews.ts (isolated ephemeral HTTP server; full-page captures at 1280x800 and 390x844 viewport)
- bun run scripts/audit_chatgpt_templates.ts (40 viewport checks: no horizontal overflow, images decoded, three demo products, order links, one H1, no JS exceptions)
- bun run scripts/audit_template_gallery.ts (isolated real Studio, 20 visible thumbnails, actual preview click)
- bun run typecheck; bun test --timeout 15000

## Evidence
- 20 valid manifests, 40 PNG previews, 20/20 draft applications preserve merchant catalog/spec and live snapshot.
- 40/40 Chromium viewport checks, 20/20 Studio thumbnails loaded, 156/156 tests and clean TypeScript.
- Desktop gallery screenshot: evidence/template_engine/chatgpt-studio-gallery.png.
- Illustrations are original static SVG code used ONLY in demo previews; never copied to the merchant catalog. Merchant product media still requires real authorized images. No external fonts, external photos, CDN or new dependency. Artistic distinctiveness is reviewed qualitatively; user approval, physical iPhone testing, comprehensive accessibility and arbitrary merchant content stress remain NOT_DEMONSTRATED. Profiles deliberately use static CSS, not Three.js.
- The shared editor is Neon's existing constrained IR editor; explicit mobile overrides now win over base inline styles. Freeform reparenting by drag and vector drawing remain outside its MVP. Template-specific CSS skins are maintained as versioned trusted application code rather than arbitrary merchant CSS.

## Handoff
Merge/review this branch against current main only after coordination. Do not deploy automatically. Studio > Plantillas displays the 20 real thumbnails; fixtures are collapsed separately. The agent can list and apply using existing workbench tools.
