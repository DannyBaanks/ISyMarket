"""Cuenta web, API iOS y persistencia sobre el runtime local de Workers."""
from pathlib import Path
import hashlib, secrets, sys, time, subprocess, os, signal, requests
from playwright.sync_api import sync_playwright
from concurrent.futures import ThreadPoolExecutor
base=Path(__file__).resolve().parent
origin='http://localhost:18871'
config=base/'wrangler.toml'
invite=secrets.token_urlsafe(25)
email='demo-'+secrets.token_hex(5)+'@ejemplo.test'
password=secrets.token_urlsafe(24)
def start():
    cmd=[*sys.argv[1:],'dev','--local','--config',str(config),'--ip','127.0.0.1','--port','18871','--var','ORIGIN:'+origin,'--var','INVITACION_SHA256:'+hashlib.sha256(invite.encode()).hexdigest()]
    p=subprocess.Popen(cmd,start_new_session=True,env={**os.environ,'WRANGLER_SEND_METRICS':'false'})
    for _ in range(100):
        if p.poll()!=None:raise RuntimeError('Worker detenido')
        try:
            r=requests.get(origin+'/auth/me',timeout=1)
            if r.status_code==200:return p
        except requests.RequestException:pass
        time.sleep(.15)
    stop(p)
    raise RuntimeError('Sin respuesta de /auth/me')
def stop(p):
    if p.poll() is None:
        os.killpg(p.pid,signal.SIGTERM)
        p.wait(timeout=12)
def phone(path,token='',body=None):
    return requests.post(origin+path,json=body or {},headers={'Authorization':'Bearer '+token},timeout=10)
def test():
    p=start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'))
            page=browser.new_page()
            page.set_default_timeout(12000)
            page.goto(origin)
            page.locator('#toggle').click()
            page.locator('[name=invite]').fill(invite)
            page.locator('#name-field input').fill('Prueba Miga')
            page.locator('input[type=email]').fill(email)
            page.locator('#password').fill(password)
            with page.expect_response('**/auth/register') as r:page.locator('#submit').click()
            print('Registro',r.value.status,flush=True)
            assert r.value.status==201
            page.locator('#profile').wait_for()
            page.locator('#phone').click()
            page.locator('#pair').wait_for()
            import re
            code=re.search(r'\d{4} \d{4}',page.locator('#pair').inner_text()).group().replace(' ','')
            with ThreadPoolExecutor(max_workers=2) as pool:
                results=list(pool.map(lambda _:phone('/pair',body={'code':code}),range(2)))
            assert sorted(r.status_code for r in results)==[200,401]
            token=next(r for r in results if r.ok).json()['token']
            print('Dos canjes simultáneos, solo uno aceptado',flush=True)
            page.locator('#rename input').fill('Miga Web')
            page.locator('#rename button').click()
            page.get_by_text('Nombre guardado',exact=False).wait_for()
            assert phone('/me',token).json()['user']['name']=='Miga Web'
            assert phone('/auth/name',token,{'name':'Otro'}).status_code==403
            assert requests.post(origin+'/me',headers={'Origin':origin},json={}).status_code==403
            assert requests.post(origin+'/auth/register',headers={'Origin':origin},json={'invite':invite,'email':'segunda@ejemplo.test','name':'Otra','password':password}).status_code==401
            page.locator('#profile a').click()
            page.get_by_text('Miga Web',exact=True).wait_for()
            print('Perfil compartido y permisos OK',flush=True)
            stop(p)
            p=start()
            assert phone('/me',token).json()['user']['name']=='Miga Web'
            page.goto(origin)
            page.locator('#logout-all').click()
            page.locator('#guest').wait_for()
            assert phone('/me',token).status_code==401
            page.locator('input[type=email]').fill(email)
            page.locator('#password').fill(password)
            page.locator('#submit').click()
            page.locator('#profile').wait_for()
            assert page.locator('#rename input').input_value()=='Miga Web'
            page.locator('#logout-all').click()
            page.locator('#guest').wait_for()
            print('OK · reinicio, persistencia, revocación y reingreso',flush=True)
            browser.close()
    finally:stop(p)
if __name__=='__main__':test()
