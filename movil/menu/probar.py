"""Public menus, filtered cart and example isolation on both mobile browser engines."""
from pathlib import Path
import os
import subprocess
import tempfile
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[2]
base = root / "data/caja-movil"
base.mkdir(parents=True, exist_ok=True)
out = Path(tempfile.mkdtemp(prefix="fotos-", dir=base))


def check(engine, url):
    browser = engine.launch(executable_path=os.environ.get(engine.name.upper() + "_PATH"))
    try:
        p = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True,
                             has_touch=True, service_workers="block")
        p.set_default_timeout(8000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.goto(url, wait_until="domcontentloaded")
        def tap(key):
            p.locator('[data-act="' + key + '"]').first.click()
        def search(value):
            p.get_by_role("searchbox", name="Buscar en esta tienda").fill(value)
        def photos(container):
            imgs = p.locator(container + " img.photo")
            expect(imgs).to_have_count(6)
            imgs.evaluate_all("images=>Promise.all(images.map(i=>{i.loading='eager';return i.decode()}))")
            assert imgs.evaluate_all("images=>images.every(i=>i.naturalWidth>0)")
        tap("shopCard0")
        photos("#menu")
        search("caFe")
        expect(p.locator("#menu [data-item]:visible")).to_have_count(1)
        p.locator('[data-give="0"]').click(click_count=2)
        search("concha")
        p.locator('[data-give="1"]').click()
        expect(p.locator("#enviar")).to_contain_text("$75.00")
        search("churro")
        expect(p.locator(".noProducts")).to_be_visible()
        p.locator("#menu .clearProducts").click()
        expect(p.locator("#menu [data-item]:visible")).to_have_count(6)
        expect(p.locator("#enviar")).to_contain_text("$75.00")
        tap("tienda")
        tap("perfil")
        p.locator("[name=shop]").fill("Mi borrador")
        p.locator("#details button").click()
        tap("inicio")
        p.get_by_role("searchbox").fill("miga")
        tap("shopCard0")
        photos("dialog")
        for width, height in [(320, 568), (390, 844)]:
            p.set_viewport_size({"width": width, "height": height})
            p.wait_for_timeout(250)
            assert p.locator("dialog").evaluate("d=>d.scrollWidth<=d.clientWidth")
            expect(p.get_by_role("button", name="Ver tienda", exact=True)).to_be_in_viewport()
            p.screenshot(path=out/f"{engine.name}-{width}.png")
        search("canela")
        expect(p.locator("dialog [data-item]:visible")).to_have_count(1)
        tap("visitShop0")
        expect(p.locator("#menu input")).to_have_value("canela")
        expect(p.locator("#menu [data-item]:visible")).to_contain_text("Rol de canela")
        expect(p.locator("#enviar")).to_have_count(0)
        p.locator("#menu .clearProducts").click()
        photos("#menu")
        tap("inicio")
        expect(p.get_by_role("searchbox")).to_have_value("miga")
        assert not errors, errors
        print(engine.name, "OK · seis fotos, búsqueda, carrito, ficha y regreso", flush=True)
    finally:
        browser.close()


if __name__ == "__main__":
    print(out, flush=True)
    server = subprocess.Popen(["bun", "--no-env-file", "movil/servidor.js"], cwd=root,
                              env={**os.environ, "HOST": "127.0.0.1", "PORT": "0"},
                              stdout=subprocess.PIPE, text=True)
    try:
        url = server.stdout.readline().strip().split()[-1]
        with sync_playwright() as pw:
            for engine in (pw.webkit, pw.chromium):
                check(engine, url)
    finally:
        server.terminate()
        server.wait(timeout=10)
