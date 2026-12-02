"""cap.isyco.studio — CLI server (representacion CLI de la capability).

Studio no edita paginas. Studio edita contratos; el materializer
es el unico que publica (ver isyco_studio.iesy::PublishAuthority).

Servidor local en 127.0.0.1:7331 (solo localhost, nunca 0.0.0.0).
Permite a la UI web (representacion 'web') leer/escribir .iesy y
disparar el materializer via HTTP. Toda escritura pasa por path
allowlist estricta + pipeline ChangeSet -> Validate -> Apply.

Uso:
    python -m lab.capabilities.isyco_studio.cli serve apps/marketing/tobala
    python -m lab.capabilities.isyco_studio.cli serve apps/marketing/tobala --port 8000

Endpoints:
    GET  /studio                     -> dist/<app>/studio.html
    GET  /preview                    -> dist/<app>/index.html (con cache-buster)
    GET  /studio/contract?path=...   -> lee un .iesy de apps/<app>/content/
    POST /studio/write-content       -> aplica ChangeSet a apps/<app>/content/*.iesy
    POST /studio/upload              -> escribe binario en apps/<app>/assets/
    POST /studio/publish             -> invoca python lab/materializer.py apps/<app>

Invariants (del contract isyco_studio.iesy):
    - never_write_to_dist
    - never_touch_lab_capabilities_ajenos
    - cli_localhost_only_with_path_allowlist
    - pipeline_changeset_ui_validate_write_never_direct_write
    - PublishAuthority: materializer_only  (publish delega al subprocess)
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    import yaml  # PyYAML
except ImportError:
    sys.exit("Falta PyYAML: pip install pyyaml")

LAB = Path(__file__).resolve().parent.parent.parent          # .../webbench/lab
WEBBENCH_ROOT = LAB.parent                                     # .../webbench
ISYCO_ROOT = WEBBENCH_ROOT.parent.parent                       # repo root

ALLOWED_MIME = {
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
    "image/svg+xml": (".svg",),
}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB

_PATH_RE = re.compile(r"^[A-Za-z0-9_\-./]+\.iesy$")
_SAFE_REL_RE = re.compile(r"^[A-Za-z0-9_\-./]+\.iesy$")


def _find_app(app_arg: str) -> Path:
    """Resuelve apps/<app> o apps/marketing/<app> relativo al repo."""
    p = Path(app_arg).resolve()
    if p.is_dir() and (p / "app.manifest.iesy").is_file():
        return p
    cand = WEBBENCH_ROOT / app_arg
    if cand.is_dir() and (cand / "app.manifest.iesy").is_file():
        return cand
    cand = WEBBENCH_ROOT / "apps" / app_arg
    if cand.is_dir() and (cand / "app.manifest.iesy").is_file():
        return cand
    cand = WEBBENCH_ROOT / "apps" / "marketing" / app_arg
    if cand.is_dir() and (cand / "app.manifest.iesy").is_file():
        return cand
    sys.exit(f"No se encontro app: {app_arg} (se espera apps/<categoria>/<app>/app.manifest.iesy)")


def _dist_dir(app_dir: Path) -> Path:
    app_id = app_dir.name
    return WEBBENCH_ROOT / "dist" / app_id


def _content_dir(app_dir: Path) -> Path:
    return app_dir / "content"


def _assets_dir(app_dir: Path) -> Path:
    return app_dir / "assets"


def _validate_content_path(app_dir: Path, rel: str) -> Path:
    """Allowlist estricta: apps/<app>/content/*.iesy. No .., no abs, no afuera.

    El manifest del app (app.manifest.iesy) se edita desde la UI web,
    no aqui. Cualquier path que refiera al manifest se rechaza aun cuando
    viviera fisicamente dentro de content/ (por seguridad defensiva).
    """
    if not rel or not isinstance(rel, str):
        raise ValueError("path vacio")
    if "/" in rel and rel.startswith("/"):
        raise ValueError("path absoluto no permitido")
    if "\\" in rel:
        raise ValueError("backslash no permitido")
    if ".." in rel.split("/"):
        raise ValueError(".. no permitido")
    if not _SAFE_REL_RE.match(rel):
        raise ValueError(f"path ilegal: {rel}")
    if not rel.endswith(".iesy"):
        raise ValueError("solo .iesy permitido")
    # bloqueo explicito del manifest del app (nunca editable desde write-content)
    basename = rel.rsplit("/", 1)[-1]
    if basename == "app.manifest.iesy":
        raise ValueError("app.manifest.iesy se edita desde la UI web, no desde write-content")
    target = (_content_dir(app_dir) / rel).resolve()
    content_root = _content_dir(app_dir).resolve()
    try:
        target.relative_to(content_root)
    except ValueError:
        raise ValueError(f"path fuera de content/: {rel}")
    return target


def _validate_asset_path(app_dir: Path, filename: str) -> Path:
    if not filename or not isinstance(filename, str):
        raise ValueError("filename vacio")
    if "/" in filename or "\\" in filename or ".." in filename:
        raise ValueError("filename con separadores o ..")
    assets_root = _assets_dir(app_dir).resolve()
    target = (assets_root / filename).resolve()
    try:
        target.relative_to(assets_root)
    except ValueError:
        raise ValueError(f"filename fuera de assets/: {filename}")
    return target


def _validate_changeset_payload(payload: dict, app_dir: Path) -> tuple[Path, dict]:
    """Un ChangeSet es {path, changes}. Valida `path` y deja `changes` para el apply."""
    if not isinstance(payload, dict):
        raise ValueError("payload no es dict")
    rel = payload.get("path")
    target = _validate_content_path(app_dir, rel)
    changes = payload.get("changes")
    if not isinstance(changes, dict):
        raise ValueError("changes no es dict")
    return target, changes


def _set_nested(doc: dict, dotted_path: str, value):
    """Asigna doc["Content"]["title"]["es"] = value desde el string 'Content.title.es'."""
    keys = dotted_path.split(".")
    cur = doc
    for k in keys[:-1]:
        if k not in cur or not isinstance(cur[k], dict):
            cur[k] = {}
        cur = cur[k]
    cur[keys[-1]] = value


def _apply_changes(doc: dict, changes: dict):
    """Aplica cada cambio del ChangeSet sobre el doc cargado del YAML.

    Cada cambio es un par {dotted_path: value}. dotted_path empieza con
    'Content.' por convencion (la capa del .iesy que el editor mueve).
    Valida que cada key sea solo [A-Za-z0-9_.] y que el valor sea
    str/int/bool/dict/list — no acepta funciones ni tipos raros.
    """
    KEY_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*$")
    for dotted_path, value in changes.items():
        if not isinstance(dotted_path, str) or not KEY_RE.match(dotted_path):
            raise ValueError(f"changeset key ilegal: {dotted_path!r}")
        if not isinstance(value, (str, int, float, bool, dict, list)) and value is not None:
            raise ValueError(f"changeset value ilegal para {dotted_path!r}")
        _set_nested(doc, dotted_path, value)


def _read_iesy(path: Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8")) or {}


def _write_iesy(path: Path, doc: dict):
    """Preserva el header `Identity: ...` al re-yamlizar.

    PyYAML no preserva comentarios ni estilo de flow. Para el MVP, el
    write del studio re-serializa el YAML completo. Esto pierde
    comentarios/flotantes del .iesy original, por lo que el MVP del
    editor solo se usa en apps controladas (Tobalá) donde Danny acepta
    este tradeoff. PROGRESS 2 buscara un serializer que preserve
    formatting original.
    """
    path.write_text(yaml.safe_dump(doc, allow_unicode=True, sort_keys=False), encoding="utf-8")


class StudioHandler(BaseHTTPRequestHandler):

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[studio] {self.client_address[0]} {fmt % args}\n")

    # --- helpers ---
    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "http://127.0.0.1:7331")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def _send_text(self, body: str, content_type="text/html; charset=utf-8", status=200):
        data = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _send_file(self, path: Path, content_type="text/html; charset=utf-8"):
        if not path.is_file():
            self._send_json({"error": "not_found", "path": str(path)}, 404)
            return
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length", 0))
        return self.rfile.read(length) if length else b""

    def _serve_dist_file(self, filename: str, content_type="text/html; charset=utf-8"):
        app_dir = self.server.app_dir
        dist = _dist_dir(app_dir)
        self._send_file(dist / filename, content_type)

    # --- HTTP verbs ---
    def do_OPTIONS(self):
        self._send_json({"ok": True}, 204)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        route = parsed.path
        app_dir = self.server.app_dir

        if route == "/" or route == "/studio":
            self._serve_dist_file("studio.html")
            return

        if route == "/preview":
            self._serve_dist_file("index.html")
            return

        if route == "/studio/contract":
            qs = urllib.parse.parse_qs(parsed.query)
            rel = (qs.get("path") or [None])[0]
            try:
                target = _validate_content_path(app_dir, rel)
            except ValueError as e:
                self._send_json({"error": "invalid_path", "detail": str(e)}, 400)
                return
            if not target.is_file():
                self._send_json({"error": "not_found", "path": rel}, 404)
                return
            doc = _read_iesy(target)
            self._send_json({"path": rel, "doc": doc})
            return

        if route == "/studio/manifest":
            mf = app_dir / "app.manifest.iesy"
            self._send_file(mf, "text/plain; charset=utf-8")
            return

        if route == "/health":
            self._send_json({"ok": True, "app": app_dir.name})
            return

        self._send_json({"error": "not_found", "route": route}, 404)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        route = parsed.path
        app_dir = self.server.app_dir

        if route == "/studio/publish":
            self._handle_publish(app_dir)
            return

        if route == "/studio/write-content":
            self._handle_write_content(app_dir)
            return

        if route == "/studio/upload":
            self._handle_upload(app_dir)
            return

        self._send_json({"error": "not_found", "route": route}, 404)

    # --- handlers ---
    def _handle_write_content(self, app_dir: Path):
        body = self._read_body()
        try:
            payload = json.loads(body.decode("utf-8"))
        except json.JSONDecodeError as e:
            self._send_json({"error": "invalid_json", "detail": str(e)}, 400)
            return
        try:
            target, changes = _validate_changeset_payload(payload, app_dir)
        except ValueError as e:
            self._send_json({"error": "invalid_changeset", "detail": str(e)}, 400)
            return
        try:
            doc = _read_iesy(target)
            _apply_changes(doc, changes)
            _write_iesy(target, doc)
        except Exception as e:
            self._send_json({"error": "apply_failed", "detail": str(e)}, 500)
            return
        sys.stderr.write(f"[studio] WROTE {target.relative_to(ISYCO_ROOT)} changes={list(changes.keys())}\n")
        self._send_json({"ok": True, "path": payload["path"], "applied": list(changes.keys())})

    def _handle_upload(self, app_dir: Path):
        ctype = self.headers.get("Content-Type", "")
        if not ctype.startswith("multipart/form-data"):
            self._send_json({"error": "expected_multipart"}, 400)
            return
        # parse multipart simple (boundary)
        try:
            boundary = ctype.split("boundary=", 1)[1].strip()
        except IndexError:
            self._send_json({"error": "no_boundary"}, 400)
            return
        body = self._read_body()
        if len(body) > MAX_UPLOAD_BYTES:
            self._send_json({"error": "too_large", "max": MAX_UPLOAD_BYTES}, 413)
            return
        # split multipart
        sep = ("--" + boundary).encode("utf-8")
        parts = body.split(sep)
        uploaded = []
        for part in parts:
            if not part or part in (b"--\r\n", b"--", b"\r\n"):
                continue
            if b"filename=" not in part:
                continue
            header_block, _, rest = part.partition(b"\r\n\r\n")
            if not rest:
                continue
            # extraer filename
            mh = header_block.decode("utf-8", errors="replace")
            m = re.search(r'filename="([^"]+)"', mh)
            if not m:
                continue
            filename = m.group(1).strip()
            # extraer content-type del part
            cm = re.search(r"Content-Type:\s*([A-Za-z0-9/\-+.]+)", mh)
            part_mime = cm.group(1).strip() if cm else ""
            # descontar trailing \r\n-- 
            payload = rest[:-2] if rest.endswith(b"\r\n") else rest
            # validar
            if part_mime not in ALLOWED_MIME:
                self._send_json({"error": "mime_not_allowed", "got": part_mime}, 415)
                return
            if not any(filename.lower().endswith(ext) for ext in ALLOWED_MIME[part_mime]):
                self._send_json({"error": "extension_mismatch", "filename": filename}, 415)
                return
            try:
                target = _validate_asset_path(app_dir, filename)
            except ValueError as e:
                self._send_json({"error": "invalid_filename", "detail": str(e)}, 400)
                return
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(payload)
            sys.stderr.write(f"[studio] UPLOAD {target.relative_to(ISYCO_ROOT)} mime={part_mime} bytes={len(payload)}\n")
            rel = target.relative_to(app_dir).as_posix()
            uploaded.append({"path": rel, "bytes": len(payload)})
        if not uploaded:
            self._send_json({"error": "no_files"}, 400)
            return
        self._send_json({"ok": True, "uploaded": uploaded})

    def _handle_publish(self, app_dir: Path):
        # PublishAuthority: materializer_only (ver contract)
        # El materializer se invoca con cwd=WEBBENCH_ROOT, asi que el path
        # del app debe ser relativo a WEBBENCH_ROOT (no al repo root).
        app_rel = app_dir.relative_to(WEBBENCH_ROOT).as_posix()
        cmd = [sys.executable, str(LAB / "materializer.py"), app_rel]
        try:
            proc = subprocess.run(
                cmd,
                cwd=str(WEBBENCH_ROOT),
                capture_output=True,
                timeout=120,
            )
        except subprocess.TimeoutExpired:
            self._send_json({"error": "materializer_timeout"}, 504)
            return
        stdout = proc.stdout.decode("utf-8", errors="replace")
        stderr = proc.stderr.decode("utf-8", errors="replace")
        ok = proc.returncode == 0
        sys.stderr.write(f"[studio] PUBLISH rc={proc.returncode} cmd={cmd}\n")
        self._send_json({"ok": ok, "rc": proc.returncode, "stdout": stdout, "stderr": stderr})


class StudioServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def serve(app_dir: Path, port: int = 7331):
    dist = _dist_dir(app_dir)
    if not (dist / "index.html").is_file():
        print(f"[studio] ADVERTENCIA: dist/{app_dir.name}/index.html no existe todavia.")
        print(f"[studio] Corre primero: python lab/materializer.py apps/marketing/{app_dir.name}")
        print(f"[studio] (el studio igual arranca, pero /preview estara vacio hasta que publiques)")
    server = StudioServer(("127.0.0.1", port), StudioHandler)
    server.app_dir = app_dir
    print(f"[studio] cap.isyco.studio — escuchando en http://127.0.0.1:{port}/studio")
    print(f"[studio] app served: {app_dir.relative_to(ISYCO_ROOT).as_posix()}")
    print(f"[studio] PublishAuthority: materializer_only (Publish delega a lab/materializer.py)")
    print(f"[studio] CTRL+C para parar.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[studio] stop.")
        server.shutdown()


def main():
    parser = argparse.ArgumentParser(prog="isyco.studio")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_serve = sub.add_parser("serve", help="Levanta el servidor local del Studio")
    p_serve.add_argument("app", help="App a editar (apps/marketing/tobala, tobala, ...)")
    p_serve.add_argument("--port", type=int, default=7331)

    args = parser.parse_args()
    if args.cmd == "serve":
        app_dir = _find_app(args.app)
        serve(app_dir, port=args.port)


if __name__ == "__main__":
    main()
