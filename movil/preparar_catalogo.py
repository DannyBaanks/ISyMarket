"""Prepare fresh build inputs with just a read-only, public practice catalog."""
import argparse
import html
import json
from pathlib import Path
from shutil import copyfile
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]

def prepare(database):
    source = subprocess.check_output(
        ["bun", "--no-env-file", "movil/mercado.ts", str(database.resolve(strict=True)), "--exportar"],
        cwd=root,
    )
    catalog = json.loads(source)
    if not catalog["shops"] and not catalog["services"]:
        raise ValueError("La base aún no tiene productos publicados ni servicios activos.")
    # Treat catalog text as data even if a seller pasted HTML or script tags.
    tag = '<meta name="isymarket-catalogo" content="' + html.escape(source.decode("utf-8"), quote=True) + '">'
    page = (root / "movil/index.html").read_text()
    if page.count("</head>") != 1:
        raise ValueError("Revisa la cabecera de la interfaz móvil.")
    base = root / "data/caja-movil"
    base.mkdir(parents=True, exist_ok=True)
    out = Path(tempfile.mkdtemp(dir=base, prefix="directorio-"))
    paths = subprocess.check_output([
        "git", "ls-files", "-z", "--", "movil/android", "movil/ios", "movil/*.css", "movil/*.jpg",
        "movil/*.js", "movil/manifest.webmanifest", "movil/cliente.html", "src/web/codia.svg",
        "src/web/icon-192.png", "src/web/icon-512.png", "src/web/font-*.woff2", "src/web/voz.js",
        "src/web/qr.js", "src/web/ISyMarket_02_Alcancia.mp3",
    ], cwd=root).decode().split("\0")
    for name in filter(None, paths):
        if name.endswith(".test.js") or (name.startswith("movil/") and name.count("/") > 1
                                        and not name.startswith(("movil/android/", "movil/ios/"))):
            continue
        dst = out / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        copyfile(root / name, dst)
    (out / "movil/index.html").write_text(page.replace("</head>", tag + "\n</head>"))
    return out

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Incluye una copia pública en una compilación local.")
    parser.add_argument("database", type=Path)
    print(prepare(parser.parse_args().database))
