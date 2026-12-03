# Template Contributions Directory (Owner: ChatGPT)

Place each of the 20 final templates in its reserved slot folder:

```
templates/contributions/<template_id>/
  template.json
  preview_desktop.png   # 1280x800 reproducible fixture capture
  preview_mobile.png    # 390x844 reproducible fixture capture
  assets/               # optional local licensed/generated assets (no external CDN)
```

Reserved IDs are defined in `templates/slots.json` (`tpl_01_streetwear` through `tpl_20_mercado_local`).
After adding or updating templates, run:

```bash
bun run scripts/build_template_catalog.ts
bun test tests/template_engine.test.ts
```

See `docs/TEMPLATE_ENGINE_HANDOFF.md` for the complete contract, schema, and gates.
