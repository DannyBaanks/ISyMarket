"""ISyMarket site builder sidecar (Python stdlib only).

Runs in its OWN container, under Docker's default seccomp/AppArmor profile, with --network none,
--read-only, --cap-drop ALL, no-new-privileges and pids/memory limits. It holds no secrets and no
database: the API container sends it the site contracts over a Unix socket on a shared volume and
gets the built files back. This replaces running the API container with seccomp/apparmor
"unconfined" so bwrap can nest (see docs/DEPLOY.md, docs/adr/0003).

Protocol (HTTP/1.1 over the Unix socket):
  GET  /health -> 200 {"ok": true, "busy": n}
  POST /build  -> 200 <materializer JSON> ({"ok": true, "files": {...}} | {"ok": false, "error"})
               -> 413 body too large · 503 busy · 504 timeout · 500 materializer crashed

Per job: a fresh dir under /tmp (removed afterwards), `python3 -I -B -S isymarket_build.py` with
an EMPTY environment except PATH/LC_ALL/ISYMARKET_WORK, own session (killed as a group on
timeout), and rlimits: address space, file size (which also caps stdout: it goes to a file),
open files, no forking (NPROC=1), no core dumps. The input is data only; it reaches the
materializer on stdin and never argv, a path or a shell.

Isolation boundary: the container. Jobs share it sequentially/concurrently; the per-job dir is
not a security boundary between merchants. The materializer executes no merchant code.
"""

import http.server
import json
import os
import resource
import shutil
import socket
import socketserver
import stat
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUILD_PY = Path(os.environ.get("ISYMARKET_BUILD_PY", str(HERE.parent / "vendor" / "webbench" / "isymarket_build.py")))
SOCK = os.environ.get("ISYMARKET_BUILDER_SOCKET", "/run/isymarket/builder.sock")
MAX_BODY = 4 * 1024 * 1024
MAX_OUT = 6 * 1024 * 1024
WALL_S = 20
MEM = 512 * 1024 * 1024
SLOTS = threading.BoundedSemaphore(int(os.environ.get("ISYMARKET_BUILDER_SLOTS", "2")))
busy = 0
busy_lock = threading.Lock()


def limits():
    resource.setrlimit(resource.RLIMIT_AS, (MEM, MEM))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_OUT, MAX_OUT))
    resource.setrlimit(resource.RLIMIT_NOFILE, (16, 16))
    resource.setrlimit(resource.RLIMIT_NPROC, (1, 1))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def build(body):
    job = Path(tempfile.mkdtemp(prefix="job-", dir="/tmp"))
    try:
        (job / "in.json").write_bytes(body)
        work = job / "w"
        env = {"PATH": "/usr/bin", "LC_ALL": "C.UTF-8", "ISYMARKET_WORK": str(work)}
        with open(job / "in.json", "rb") as fin, open(job / "out.json", "wb") as fout, open(job / "err.txt", "wb") as ferr:
            p = subprocess.Popen(
                ["/usr/bin/python3", "-I", "-B", "-S", str(BUILD_PY)],
                stdin=fin, stdout=fout, stderr=ferr, cwd=str(job), env=env,
                preexec_fn=limits, start_new_session=True, close_fds=True,
            )
            try:
                code = p.wait(timeout=WALL_S)
            except subprocess.TimeoutExpired:
                os.killpg(p.pid, 9)
                p.wait()
                return 504, {"ok": False, "error": f"materializer TIMEOUT after {WALL_S}s"}
        out = (job / "out.json").read_bytes()
        if code != 0:
            tail = (job / "err.txt").read_bytes()[-300:].decode("utf-8", "replace")
            return 500, {"ok": False, "error": f"materializer exit {code}: {tail}"}
        return 200, out
    finally:
        shutil.rmtree(job, ignore_errors=True)


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "isymarket-builder"
    sys_version = ""

    def address_string(self):
        return "unix"

    def log_message(self, fmt, *args):
        sys.stderr.write("builder %s\n" % (fmt % args))

    def reply(self, status, payload):
        data = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/health":
            return self.reply(404, {"ok": False, "error": "not found"})
        self.reply(200, {"ok": True, "busy": busy})

    def do_POST(self):
        global busy
        if self.path != "/build":
            return self.reply(404, {"ok": False, "error": "not found"})
        try:
            n = int(self.headers.get("content-length", "-1"))
        except ValueError:
            n = -1
        if n < 0 or n > MAX_BODY:
            self.close_connection = True
            return self.reply(413, {"ok": False, "error": "body missing or too large"})
        body = self.rfile.read(n)
        if not SLOTS.acquire(blocking=False):
            return self.reply(503, {"ok": False, "error": "builder busy"})
        with busy_lock:
            busy += 1
        t0 = time.monotonic()
        try:
            status, payload = build(body)
        except Exception as e:  # never leak a traceback to the caller
            sys.stderr.write(f"builder job error: {type(e).__name__}\n")
            status, payload = 500, {"ok": False, "error": "builder internal error"}
        finally:
            with busy_lock:
                busy -= 1
            SLOTS.release()
        sys.stderr.write(f"builder job status={status} ms={int((time.monotonic() - t0) * 1000)}\n")
        self.reply(status, payload)


class Server(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    daemon_threads = True


def main():
    path = Path(SOCK)
    if path.exists() or path.is_symlink():
        if not stat.S_ISSOCK(path.lstat().st_mode):
            sys.exit(f"refusing to replace non-socket {path}")
        path.unlink()
    old = os.umask(0o117)  # socket 0660: only the shared uid/gid can connect
    try:
        srv = Server(str(path), Handler)
    finally:
        os.umask(old)
    sys.stderr.write(f"isymarket-builder listening on unix:{path} build={BUILD_PY}\n")
    sys.stderr.flush()
    srv.serve_forever()


if __name__ == "__main__":
    main()
