#!/usr/bin/env bun
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadTemplateRegistry, toCompactCard, TEMPLATES_ROOT } from "../src/commerce/templates";
import { canonical, sha256Hex } from "../src/core/util";

/*
 Regenerable Template Catalog builder.
 Scans templates/contributions/, templates/slots.json, and templates/fixtures/,
 validates every manifest against isymarket.template/v1 & isymarket.document/v1,
 and writes templates/catalog.json with zero absolute paths and deterministic SHA-256 hashes.
*/

const reg = loadTemplateRegistry(TEMPLATES_ROOT);
const catalog = {
  schema: "isymarket.template-catalog/v1",
  counts: reg.counts,
  templates: reg.templates.map(toCompactCard),
};
const outPath = join(TEMPLATES_ROOT, "catalog.json");
const content = JSON.stringify(catalog, null, 2) + "\n";
writeFileSync(outPath, content, "utf8");
const hash = sha256Hex(canonical(catalog));
console.log(
  `[template-catalog] wrote templates/catalog.json total=${reg.counts.total} published=${reg.counts.published} reserved=${reg.counts.reserved} technical_fixtures=${reg.counts.technical_fixtures} sha256=${hash}`,
);
