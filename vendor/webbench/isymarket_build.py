"""ISyMarket -> webbench bridge. Runs INSIDE the bwrap sandbox (no network, read-only /usr and
vendor tree, tmpfs /tmp, no environment).

stdin : {"app_id": "<id>", "files": {"<relative path>": "<utf-8 text>", ...}}
stdout: {"ok": true, "files": {"<relative path>": "<base64>", ...}, "log": "..."}
        {"ok": false, "error": "..."}

The vendored materializer (lab/materializer.py, byte-identical to bridge_core/webbench, see
SOURCE.json) is used unmodified. Two things are adapted from outside:
  * `yaml`: ISyMarket writes every contract as JSON (a subset of YAML), so a stub module whose
    safe_load is json.loads replaces PyYAML. No third-party package enters the sandbox.
  * ROOT: the materializer writes to ROOT/dist; ROOT is pointed at the writable tmpfs.
And the output is post-processed for how ISyMarket serves sites (CSP sandbox, opaque origin,
connect-src 'none', no third-party origins):
  * the Google Fonts <link>s are dropped (they would leak every visitor to a third party and the
    CSP blocks them anyway; the theme falls back to system fonts);
  * the runtime's optional `fetch('content.json')` re-hydration hook is replaced by a direct
    boot(): the same strings are already inlined, and connect-src 'none' blocks the fetch.
    content.json is then not emitted;
  * pages with the product grid get isymarket_catalog.css inlined: upstream ships that markup
    without any CSS for it.
"""

import base64
import contextlib
import io
import json
import os
import sys
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
ALLOWED_OUT = {".html", ".css", ".js", ".json", ".svg", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".ico"}
MAX_FILES = 200


def fail(msg):
    sys.stdout.write(json.dumps({"ok": False, "error": str(msg)[:2000]}))
    sys.exit(0)


FONT_LINKS = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">\n',
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n',
)
FONT_SHEET_PREFIX = '<link href="https://fonts.googleapis.com/css2?'
CONTENT_HOOK = (
    "fetch('content.json').then(function (r) { return r.json(); }).then(function (fresh) {\n"
    "    data = fresh; boot();\n"
    "  }).catch(boot);"
)


CATALOG_CSS = HERE / "isymarket_catalog.css"


def adapt_html(html):
    """Returns (html, applied) for one materialized HTML page."""
    applied = []
    if 'class="wb-product-grid"' in html and "</head>" in html:
        css = CATALOG_CSS.read_text(encoding="utf-8").replace("</", "")
        html = html.replace("</head>", "<style>\n" + css + "</style>\n</head>", 1)
        applied.append("catalog-css")
    for link in FONT_LINKS:
        if link in html:
            html = html.replace(link, "")
            applied.append("font-preconnect")
    lines = html.split("\n")
    kept = [ln for ln in lines if not ln.startswith(FONT_SHEET_PREFIX)]
    if len(kept) != len(lines):
        applied.append("font-sheet")
    html = "\n".join(kept)
    if CONTENT_HOOK in html:
        html = html.replace(CONTENT_HOOK, "boot();")
        applied.append("content-hook")
    return html, applied


def main():
    stub = types.ModuleType("yaml")
    stub.safe_load = lambda text: json.loads(text)
    sys.modules["yaml"] = stub
    sys.path.insert(0, str(HERE / "lab"))
    import materializer  # noqa: E402  (after the stub on purpose)

    req = json.loads(sys.stdin.read())
    app_id = req["app_id"]
    if not isinstance(app_id, str) or not app_id.isidentifier():
        fail("bad app_id")
    # The builder sidecar runs several jobs in one container: each gets its own dir under /tmp.
    work = Path(os.environ.get("ISYMARKET_WORK", "/tmp/w"))
    if not str(work).startswith("/tmp/") or ".." in work.parts:
        fail("bad work dir")
    app_dir = work / "apps" / app_id
    files = req["files"]
    if len(files) > MAX_FILES:
        fail("too many files")
    for rel, text in files.items():
        p = (app_dir / rel).resolve()
        if not str(p).startswith(str(app_dir.resolve()) + "/"):
            fail(f"path escapes app dir: {rel}")
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    materializer.ROOT = work

    log = io.StringIO()
    try:
        with contextlib.redirect_stdout(log):
            materializer.materialize(app_dir)
    except SystemExit as e:
        fail(f"materializer refused: {e.code}")
    dist = work / "dist" / app_id
    out = {}
    for p in sorted(dist.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(dist).as_posix()
        # Netlify scaffolding (functions, toml, package.json) is not part of an ISyMarket site.
        if rel.startswith("netlify/") or rel in ("netlify.toml", "package.json"):
            continue
        if p.suffix.lower() not in ALLOWED_OUT or rel == "content.json":
            continue
        data = p.read_bytes()
        if p.suffix.lower() == ".html":
            html, applied = adapt_html(data.decode("utf-8"))
            if applied:
                log.write(f"[isymarket] {rel}: {','.join(applied)}\n")
            data = html.encode("utf-8")
        out[rel] = base64.b64encode(data).decode()
    sys.stdout.write(json.dumps({"ok": True, "files": out, "log": log.getvalue()[-2000:]}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # report, never hang
        fail(f"{type(e).__name__}: {e}")
