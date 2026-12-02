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
"""

import base64
import contextlib
import io
import json
import sys
import types
from pathlib import Path

HERE = Path(__file__).resolve().parent
ALLOWED_OUT = {".html", ".css", ".js", ".json", ".svg", ".txt", ".png", ".jpg", ".jpeg", ".webp", ".ico"}
MAX_FILES = 200


def fail(msg):
    sys.stdout.write(json.dumps({"ok": False, "error": str(msg)[:2000]}))
    sys.exit(0)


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
    work = Path("/tmp/w")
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
        if p.suffix.lower() not in ALLOWED_OUT:
            continue
        out[rel] = base64.b64encode(p.read_bytes()).decode()
    sys.stdout.write(json.dumps({"ok": True, "files": out, "log": log.getvalue()[-2000:]}))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # report, never hang
        fail(f"{type(e).__name__}: {e}")
