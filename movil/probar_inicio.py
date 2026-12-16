"""Mobile search and back navigation with the real practice entry point."""
import os
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / "data/caja-movil"
out.mkdir(parents=True, exist_ok=True)
screens = Path(tempfile.mkdtemp(dir=out, prefix="inicio-"))

def verify(engine, url):
    executable = os.environ.get(engine.name.upper() + "_PATH")
    browser = engine.launch(executable_path=executable)
    try:
        page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True,
                                has_touch=True, locale="es-MX", service_workers="block")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(7000)
        page.goto(url, wait_until="domcontentloaded")
        box = page.get_by_role("searchbox")
        expect(box).to_be_visible()
        expect(page.locator(".balance, dialog[open]")).to_have_count(0)
        expect(page.locator(".source")).to_have_text("Catálogo de ejemplo")
        assert page.evaluate("localStorage.length") == 0

        def tap(key):
            page.locator('[data-act="' + key + '"]').first.click()

        def fits():
            for width, height in ((320, 568), (360, 740), (430, 932), (390, 844)):
                page.set_viewport_size({"width": width, "height": height})
                assert page.evaluate("""[document.body,document.querySelector('.scroll'),document.querySelector('.dock')]
                    .every(e=>e.scrollWidth<=innerWidth)"""), (engine.name, width)
        fits()
        page.screenshot(path=screens / (engine.name + "-inicio.png"))
        expect(page.locator('.prompt')).to_contain_text('CoDiA de ISyMarket')
        tap("guide")
        page.locator('#ask').fill('¿Qué es ISyMarket?')
        expect(page.locator('#preview')).to_contain_text('ISyMarket reúne tiendas y servicios')
        tap("sample0")
        expect(page.locator('#submit')).to_have_text('Ir a Mi tienda')
        page.screenshot(path=screens / (engine.name + "-general.png"))
        tap("sample2")
        page.locator('#submit').click()
        expect(page.locator("h1")).to_have_text("Cuenta")
        tap("inicio")
        tap("guide")
        page.locator('#ask').fill('¿Cuánto cuesta la concha?')
        expect(page.locator('#preview')).to_contain_text('Concha · $15.00')
        expect(box).to_have_value('')
        page.locator('#submit').click()
        expect(box).to_have_value('concha')
        expect(page.locator('.marketHero')).to_be_visible()
        assert page.evaluate("localStorage.length") == 0
        tap("filter-services")
        box.fill("fotografia")
        expect(page.locator(".marketService")).to_have_count(1)
        tap("serviceCard0")
        expect(page.locator("dialog")).to_contain_text("$450.00 MXN")
        tap("close")
        expect(box).to_have_value("fotografia")
        expect(page.locator('[data-act="filter-services"]')).to_have_attribute("aria-pressed", "true")
        box.fill('<img src=x onerror="window.pwn=1">')
        expect(page.locator(".noMatch")).to_contain_text("<img")
        expect(page.locator(".noMatch img")).to_have_count(0)
        fits()
        tap("resetMarket")
        tap("filter-shops")
        box.fill("canela")
        expect(page.locator(".marketHero")).to_contain_text("Rol de canela")
        tap("shopCard0")
        expect(page.locator("#menu")).to_contain_text("Horno de Miga")
        page.locator('[data-give="0"]').click()
        page.locator('[data-give="0"]').click()
        page.locator('[data-give="1"]').click()
        expect(page.locator("#enviar")).to_contain_text("$75.00")
        page.locator("#enviar").click()
        expect(page.locator("#menu")).to_contain_text("Pedido #1 recibido")
        tap("inicio")
        expect(box).to_have_value("canela")
        tap("pedidos")
        expect(page.locator('[data-act="order1"]')).to_contain_text("$75.00")
        tap("tienda")
        fits()
        expect(page.locator('.balance')).to_contain_text('$0.00')
        expect(page.locator('.prompt')).to_contain_text('CoDiA de tu tienda')
        tap("perfil")
        page.locator("[name=shop]").fill("Borrador personal")
        page.locator("#details button").click()
        tap("resumen")
        expect(page.locator(".balance")).to_contain_text("$0.00")
        tap("inicio")
        box.fill("Borrador personal")
        expect(page.locator(".marketHero")).to_have_count(0)
        tap("resetMarket")
        tap("shopCard0")
        expect(page.locator("dialog")).to_contain_text("Solo consulta")
        expect(page.locator("#enviar")).to_have_count(0)
        tap("close")
        tap("cuenta")
        expect(page.locator("h1")).to_have_text("Cuenta")
        assert not errors, errors
        print(engine.name, "OK · búsqueda, filtros, pedidos, navegación y privacidad", flush=True)
    finally:
        browser.close()

if __name__ == "__main__":
    print(screens, flush=True)
    server = subprocess.Popen(["bun", "--no-env-file", "movil/servidor.js"], cwd=root,
                              env={**os.environ, "PORT":"0", "HOST":"127.0.0.1"},
                              stdout=subprocess.PIPE, text=True)
    try:
        url = server.stdout.readline().strip().split()[-1]
        with sync_playwright() as pw:
            for engine in (pw.webkit, pw.chromium):
                verify(engine, url)
    finally:
        server.terminate()
        server.wait(timeout=10)
