# Mi cuenta · Piloto central de ISyMarket

Este piloto conecta el perfil de la web con la app iOS 0.7. Cada persona invitada puede crear una cuenta de práctica por correo ficticio y contraseña. El servidor comparte nombre y correo. La tienda, los pagos, los avisos y los pedidos conservan sus mecanismos actuales. Un perfil compartido no acredita la titularidad de una tienda.

## Para quien prueba el piloto

1. Pide al organizador una invitación. Abre la dirección indicada en la ventana de invitación y selecciona **Crear una cuenta**.
2. Usa un alias, una dirección como `miga@ejemplo.test` y una frase nueva de al menos 15 caracteres. Evita reutilizar la contraseña de tu correo. Guarda la contraseña en tu gestor. El piloto no verifica el correo ni ofrece recuperación. Google está desactivado en el piloto central.
3. Al volver, usa **Inicia sesión**. La invitación sirve únicamente para crear la cuenta.
4. Con el servicio publicado y la versión central instalada, abre **Cuenta → Vincular con la web** en el iPhone. **Abrir cuenta web** lleva al navegador. En la web toca **Vincular mi iPhone**. Regresa a ISyMarket, vuelve a abrir la vinculación e introduce los ocho dígitos. El código dura dos minutos, sirve una vez y generar otro invalida el anterior. No compartas el código.
5. Cambia tu nombre en la web y toca el perfil en la app para refrescarlo. Comprueba que aparece el nombre nuevo. Las sesiones duran ocho horas.
6. Usa **Cerrar sesión en el iPhone** para volver al perfil local. **Cerrar todas mis sesiones** en la web revoca también los accesos móviles. El teléfono lo detecta en la siguiente consulta.

Si falla la vinculación, comprueba internet, vuelve a abrir tu cuenta y genera un código nuevo. Tras muchos intentos espera dos minutos. La versión 0.6 usa el servidor Wi-Fi anterior. Una instalación 0.7 sin la configuración central también puede funcionar exclusivamente en local.

## Ensayo en Linux sin publicación

Desde la raíz del repositorio usa Bun, Node 22 o posterior, Python 3 con Tk, Requests y Playwright, Chrome y Wrangler 4.123.0.

```bash
bun --no-env-file install --cwd movil/cuentas --ignore-scripts --frozen-lockfile
python3 movil/cuentas/preparar.py
python3 movil/cuentas/probar.py bunx wrangler@4.123.0
python3 movil/cuentas/invitar.py --local bunx wrangler@4.123.0
```

La prueba automatizada usa el puerto 18871, comprueba la web con Chrome y simula las peticiones del iPhone. El último comando abre una ventana privada con una invitación para el ensayo de navegador en [localhost](http://localhost:18872/). Cierra el servidor con Ctrl+C. El almacenamiento del ensayo manual está en `movil/cuentas/.wrangler/practica`. La nube, el ensayo automático, el ensayo manual y la base anterior en 18867 están separados. No se migran cuentas entre ellos.

El exportador copia únicamente la interfaz y los recursos enumerados en `preparar.py`. Si encuentra una versión distinta, prepara la nueva compilación en un directorio de trabajo limpio. Nunca incluyas bases, claves, archivos .env ni registros en `public/`.

## Publicar en una cuenta autorizada

Comprueba que el subdominio asignado en Cloudflare coincide con `ORIGIN` en `wrangler.toml`, la dirección de `invitar.py`, `Cuenta.swift` y `empaquetar.py`. Verifica que el nombre del Worker está libre o que corresponde al mismo piloto. La URL prevista es `https://isymarket-cuentas-practica.danielbaanksyy.workers.dev`. La configuración del Worker mantiene los pedidos fuera de esta base. Este piloto usa [Durable Objects con SQLite](https://developers.cloudflare.com/durable-objects/platform/limits/) y un único objeto para un grupo pequeño.

Después de preparar los recursos, revisa la simulación de publicación. El segundo comando sí publica. Ejecuta el tercero para generar una invitación cuando quieras dar de alta una cuenta.

```bash
bunx wrangler@4.123.0 deploy --dry-run --config movil/cuentas/wrangler.toml
bunx wrangler@4.123.0 deploy --keep-vars --config movil/cuentas/wrangler.toml
python3 movil/cuentas/invitar.py --cloud bunx wrangler@4.123.0
```

La interfaz queda accesible por HTTPS. El registro permanece cerrado hasta que se configure la huella de una invitación. La herramienta envía únicamente la huella SHA-256 a Cloudflare y muestra el valor original en la ventana. El piloto admite una invitación pendiente a la vez. Generar otra invalida la anterior. La invitación pendiente sigue vigente hasta que se utilice o se sustituya. Para cerrar el registro retira el secreto `INVITACION_SHA256` desde la configuración del Worker. Esto conserva las cuentas ya creadas.

El objeto guarda alias, correo ficticio, sal, verificador Argon2id, huellas de sesión e invitaciones, fechas y eventos de cuenta. No almacena contraseñas en claro. Mantiene contadores temporales por huella de IP y globales. Los perfiles de prueba persisten tras cerrar sesión. Antes de admitir datos reales se requiere verificación de correo, recuperación, políticas de conservación y borrado, y autorización por negocio.

## Compilar la app

Tras verificar el servicio remoto, entra en `movil/ios`, compila con xtool y empaqueta la variante central. No combines `ISM_CENTRAL` con `ISM_PHONE_IP`.

```bash
xtool dev build -c release --ipa
ISM_CENTRAL=1 python3 empaquetar.py "$HOME/Descargas/ISyMarket-Central-07.ipa"
```

Sigue [la guía del iPhone](../ios/GUIA.md) para firmar la actualización con AppLoader. Comprueba el identificador de la aplicación y la versión 0.7.0 (7). El dispositivo usa la validación HTTPS normal de iOS, rechaza redirecciones de la API y separa su sesión de práctica en el llavero de la sesión Wi-Fi anterior.
