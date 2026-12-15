// Only loaded on static Pages, inside the parent window. The editor iframe keeps
// its opaque origin. Use Studio's compiler, validators and patch semantics.
import { applyOps, compileDocumentToHtml, migrateSpecToDocument, validateDocument, type DocumentIR } from "../src/commerce/document";
import type { ProductRow, SiteSpec } from "../src/commerce/sitegen";

interface Site { id: string; slug: string; spec: SiteSpec; products: ProductRow[] }
interface History { revision: number; cursor: number; versions: DocumentIR[] }

function historyFor(site: Site) {
  const key = "ism.pages.editor.v1." + site.id;
  const stored = localStorage.getItem(key);
  const history: History = stored ? JSON.parse(stored) : {
    revision: 0, cursor: 0, versions: [migrateSpecToDocument(site.spec)],
  };
  return { key, history, doc: validateDocument(history.versions[history.cursor]) };
}

function compile(site: Site, doc: DocumentIR, editorNonce?: string) {
  const html = compileDocumentToHtml(doc, site.spec, site.products || [],
    "./tienda.html?slug=" + encodeURIComponent(site.slug), { editorNonce });
  return editorNonce ? html.replace('src="/editor_bridge_runtime.js"', 'src="./editor_bridge_runtime.js"') : html;
}

export function previewDraft(site: Site) {
  const { doc } = historyFor(site);
  return compile(site, doc);
}

export function editorRequest(site: Site, action: string, body?: { expected_revision: number; ops?: unknown[] }) {
  const { key, history, doc } = historyFor(site);
  if (body) {
    if (body.expected_revision !== history.revision) throw new Error("El diseño cambió en otra pestaña. Revisa la versión actual.");
    if (action === "patch") {
      const { next } = applyOps(doc, body.ops || []);
      history.versions = history.versions.slice(0, history.cursor + 1).concat(next).slice(-26);
      history.cursor = history.versions.length - 1;
    } else if (action === "undo" && history.cursor > 0) history.cursor--;
    else if (action === "redo" && history.cursor + 1 < history.versions.length) history.cursor++;
    else throw new Error("Ese cambio no está disponible.");
    history.revision++;
    localStorage.setItem(key, JSON.stringify(history));
    return { revision: history.revision };
  }
  const current = {
    site_id: site.id, revision: history.revision, document: doc,
    can_undo: history.cursor > 0, can_redo: history.cursor + 1 < history.versions.length,
  };
  if (action !== "preview") return current;
  const nonce = crypto.randomUUID();
  return { document_state: current, editor_nonce: nonce, html: compile(site, doc, nonce) };
}
