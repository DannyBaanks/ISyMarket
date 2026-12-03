#!/usr/bin/env bun
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { compileDocumentToHtml, DOCUMENT_SCHEMA, migrateSpecToDocument, validateDocument, type DocumentIR } from "../commerce/document";
import { FRAMEWORK_REGISTRY } from "../commerce/design_engine";
import { validateSpec, type ProductRow, type SiteSpec } from "../commerce/sitegen";
import { loadTemplateRegistry, TEMPLATE_SCHEMA, validateTemplateManifest } from "../commerce/templates";
import { buildSiteCsp } from "../core/sanitize";
import { sha256Hex } from "../core/util";
import { ComponentRegistry } from "../framework/components";

/*
 ISyMarket Developer CLI (`isymarket`).

 Commands:
   isymarket init <dir> [--template <id>] [--name <title>]
   isymarket validate <file-or-dir>
   isymarket build <dir> [--out <dir>] [--order-path <url>]
   isymarket profiles
   isymarket components
   isymarket templates
*/

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function flagValue(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : undefined;
}

export function runCliCommand(argv: string[]): CliResult {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    return {
      exitCode: 0,
      stdout: [
        "ISyMarket Framework CLI v0.2.0",
        "",
        "Usage:",
        "  isymarket init <dir> [--template <id>] [--name <title>]   Scaffold a declarative storefront project",
        "  isymarket validate <file-or-dir>                           Validate document.json, template.json or project dir",
        "  isymarket build <dir> [--out <dir>] [--order-path <url>]   Compile storefront HTML + CSP report deterministically",
        "  isymarket profiles                                         List capability profiles & security envelopes",
        "  isymarket components                                       List registered Component SDK blocks",
        "  isymarket templates                                        List available published templates",
      ].join("\n"),
      stderr: "",
    };
  }

  try {
    if (cmd === "profiles") {
      return {
        exitCode: 0,
        stdout: JSON.stringify({ schema: "isymarket.framework-profiles/v1", profiles: Object.values(FRAMEWORK_REGISTRY) }, null, 2),
        stderr: "",
      };
    }

    if (cmd === "components") {
      return {
        exitCode: 0,
        stdout: JSON.stringify({ schema: "isymarket.component-catalog/v1", components: ComponentRegistry.list() }, null, 2),
        stderr: "",
      };
    }

    if (cmd === "templates") {
      const reg = loadTemplateRegistry();
      return {
        exitCode: 0,
        stdout: JSON.stringify(
          {
            counts: reg.counts,
            templates: reg.templates
              .filter((t) => t.status === "PUBLISHED")
              .map((t) => ({ id: t.id, title: t.title, sector: t.sector, revision: t.revision })),
          },
          null,
          2,
        ),
        stderr: "",
      };
    }

    if (cmd === "init") {
      const targetArg = rest.find((a) => !a.startsWith("-"));
      if (!targetArg) return { exitCode: 2, stdout: "", stderr: "error: init requires a target directory (e.g. isymarket init my-store)" };
      const dir = resolve(targetArg);
      const storeName = flagValue(rest, "--name") || "Mi Tienda ISyMarket";
      const templateId = flagValue(rest, "--template");
      mkdirSync(dir, { recursive: true });

      const spec: SiteSpec = validateSpec({
        name: storeName,
        tagline: "Catálogo curado con pago directo vía pey / CoDi.",
        about: "Tienda creada con ISyMarket Framework CLI.",
        theme: "clean-commerce",
        accent: "#14532d",
        contact: { whatsapp: "", phone: "", email: "", address: "Ciudad de México" },
        faq: [{ q: "¿Cómo funciona el pago?", a: "El pago va directo a la cuenta del comercio mediante pey / CoDi." }],
      });

      const products: ProductRow[] = [
        {
          sku: "PROD-01",
          name: "Artículo principal",
          description: "Edita products.json para agregar tu catálogo real.",
          category: "Destacados",
          price_cents: 18500,
          image_url: "",
          shippable: true,
        },
      ];

      let doc: DocumentIR;
      if (templateId) {
        const reg = loadTemplateRegistry();
        const tpl = reg.byId.get(templateId);
        if (!tpl || !tpl.document) {
          return { exitCode: 2, stdout: "", stderr: `error: template '${templateId}' not found or not instantiable` };
        }
        doc = JSON.parse(JSON.stringify(tpl.document)) as DocumentIR;
        doc.template_id = tpl.id;
        doc.template_revision = tpl.revision;
        if (tpl.template_css && !doc.template_css) doc.template_css = tpl.template_css;
      } else {
        doc = migrateSpecToDocument(spec);
      }

      writeFileSync(join(dir, "site.spec.json"), JSON.stringify(spec, null, 2) + "\n", "utf8");
      writeFileSync(join(dir, "products.json"), JSON.stringify(products, null, 2) + "\n", "utf8");
      writeFileSync(join(dir, "document.json"), JSON.stringify(doc, null, 2) + "\n", "utf8");

      return {
        exitCode: 0,
        stdout: JSON.stringify({ ok: true, dir, files: ["site.spec.json", "products.json", "document.json"], template_id: doc.template_id }, null, 2),
        stderr: "",
      };
    }

    if (cmd === "validate") {
      const targetArg = rest.find((a) => !a.startsWith("-"));
      if (!targetArg) return { exitCode: 2, stdout: "", stderr: "error: validate requires a file or directory path" };
      const target = resolve(targetArg);
      if (!existsSync(target)) return { exitCode: 2, stdout: "", stderr: `error: path not found: ${target}` };

      const docPath = existsSync(join(target, "document.json")) ? join(target, "document.json") : target;
      const raw = JSON.parse(readFileSync(docPath, "utf8")) as Record<string, unknown>;
      if (raw.schema === TEMPLATE_SCHEMA) {
        const manifest = validateTemplateManifest(raw, "template.json");
        return {
          exitCode: 0,
          stdout: JSON.stringify({ ok: true, kind: "template", id: manifest.id, revision: manifest.revision, sha256: manifest.sha256 }, null, 2),
          stderr: "",
        };
      }
      if (raw.schema === DOCUMENT_SCHEMA) {
        const doc = validateDocument(raw);
        return {
          exitCode: 0,
          stdout: JSON.stringify({ ok: true, kind: "document", build_mode: doc.build_mode ?? "editorial", template_id: doc.template_id }, null, 2),
          stderr: "",
        };
      }
      return { exitCode: 2, stdout: "", stderr: `error: unrecognized schema '${String(raw.schema ?? "")}' (expected ${DOCUMENT_SCHEMA} or ${TEMPLATE_SCHEMA})` };
    }

    if (cmd === "build") {
      const targetArg = rest.find((a) => !a.startsWith("-"));
      if (!targetArg) return { exitCode: 2, stdout: "", stderr: "error: build requires a project directory" };
      const dir = resolve(targetArg);
      const outDir = resolve(flagValue(rest, "--out") || join(dir, "dist"));
      const orderPath = flagValue(rest, "--order-path") || "/tienda/demo";

      const specPath = join(dir, "site.spec.json");
      const productsPath = join(dir, "products.json");
      const docPath = join(dir, "document.json");
      if (!existsSync(specPath) || !existsSync(docPath)) {
        return { exitCode: 2, stdout: "", stderr: `error: ${dir} must contain site.spec.json and document.json` };
      }
      const spec = validateSpec(JSON.parse(readFileSync(specPath, "utf8")));
      const products = existsSync(productsPath) ? (JSON.parse(readFileSync(productsPath, "utf8")) as ProductRow[]) : [];
      const doc = validateDocument(JSON.parse(readFileSync(docPath, "utf8")));

      const html = compileDocumentToHtml(doc, spec, products, orderPath, { animations: spec.animations });
      const csp = buildSiteCsp(html);
      const sha256 = sha256Hex(html);
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, "index.html"), html, "utf8");
      writeFileSync(
        join(outDir, "build-manifest.json"),
        JSON.stringify({ schema: "isymarket.build/v1", build_mode: doc.build_mode ?? "editorial", html_sha256: sha256, bytes: Buffer.byteLength(html, "utf8"), csp }, null, 2) + "\n",
        "utf8",
      );
      return {
        exitCode: 0,
        stdout: JSON.stringify({ ok: true, out_dir: outDir, html_sha256: sha256, bytes: Buffer.byteLength(html, "utf8"), build_mode: doc.build_mode ?? "editorial" }, null, 2),
        stderr: "",
      };
    }

    return { exitCode: 2, stdout: "", stderr: `error: unknown command '${cmd}'. Run 'isymarket help' for usage.` };
  } catch (e) {
    return { exitCode: 1, stdout: "", stderr: `error: ${e instanceof Error ? e.message : String(e)}` };
  }
}

if (import.meta.main) {
  const res = runCliCommand(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout + "\n");
  if (res.stderr) process.stderr.write(res.stderr + "\n");
  process.exit(res.exitCode);
}
