# Alta conversacional y resumen de CoDIA

Esta propuesta recoge el flujo de creación de tienda para su implementación y revisión en ISyMarket. La tienda queda en borrador hasta que el comerciante decida publicarla.

## Recorrido

«Crear mi tienda» abre la primera pregunta de CoDIA en `/descubre`. Cada pregunta aparece escrita y se narra cuando está habilitado el audio. El comerciante puede responder hablando, escribiendo o seleccionando una opción. La transcripción se puede editar antes de confirmar. Debajo del campo se muestra «Verifica que los datos se transcriban conforme a lo que tú necesitas».

1. **Oferta**. «¡Cuéntame! ¿Qué producto o servicio ofreces?». CoDIA repite lo que entendió y confirma la respuesta.
2. **Eslogan**. «¿Tu negocio ya tiene un eslogan?». El comerciante puede dictarlo, escribirlo, pedir una sugerencia o seguir sin eslogan.
3. **Nombre**. «¿Cómo se llama tu negocio?».
4. **Ubicación**. «¿Cuál es el código postal de tu negocio?». CoDIA confirma municipio y estado a partir de un catálogo fiable de Correos de México. Si el comerciante no conoce el código, puede elegir estado y municipio. Esa zona puede priorizar comercios para un comprador que haya elegido un área compatible.
5. **Clientes**. «¿Quiénes son tus clientes?». Si el comerciante apenas empieza, CoDIA pregunta «¿A quién te gustaría llegar?». Puede sugerir ejemplos relacionados con su giro si le piden ayuda.
6. **Formas de pago actuales**. «¿Cómo te pagan hoy?». Se mantienen efectivo, transferencia, CoDi y terminal. «Ninguna de las anteriores» es una opción exclusiva. Las respuestas son informativas.
7. **Objetivo**. «¿Qué te gustaría lograr primero?». Se conservan las opciones y al confirmar se abre el resumen. El objetivo guía la propuesta de CoDIA.

Después de confirmar la ubicación, CoDIA dice «Relax, esto no es un examen. Puedes cambiar todo después. Y te ayudo a hacerlo más fácil». El mensaje aparece en pantalla y da paso automáticamente a la pregunta de clientes al terminar la voz. Si no hay audio, deja tiempo para leerlo y avanza por sí solo.

Cada opción visible tiene un control de bocina independiente para escucharla. Activar la bocina conserva la selección. El recorrido completo funciona con teclado y sin micrófono. Mientras CoDIA habla, un núcleo oscuro rodeado de píxeles claros se anima con la señal de voz cuando está disponible. La voz local sirve como respaldo. Una candidata para comparar es Dalia en español de México.

## Clasificación de la tienda

El resumen muestra el giro declarado y propone categoría y subcategoría cuando hay una coincidencia clara. «Productos y servicios para las artes gráficas» conserva «Artes gráficas» como giro. Si falta una coincidencia adecuada, permite continuar con el borrador y muestra «Clasificación pendiente de revisión».

El equipo consulta una cola interna agrupada por giro normalizado. Puede asignar una categoría existente o aprobar una nueva. La decisión se reutiliza en futuros casos y el comerciante puede aplicar la categoría aprobada desde su negocio. El filtro de giros restringidos del proyecto se conserva.

## Resumen antes de crear la página

- **Nombre, eslogan y giro** con edición en el mismo resumen. Los valores propuestos llevan una indicación legible «Sugerencia de CoDIA». Al editar se actualiza el previsual y se conservan los demás datos del borrador.
- **Ubicación** con el área confirmada y la ayuda «Tú decides si haces entregas a domicilio».
- **Entrega local** como nombre visible de la función existente de proximidad. «Si cuentas con quien entregue, puedes activar Entrega local cuando quieras desde Mi negocio». La activación queda a cargo del comerciante.
- **Cobra con CoDi vía Pey**. «Tus clientes pagan desde la app de su banco. Pey confirma el cobro y el dinero llega a la cuenta de tu negocio». Si falta configurar su cuenta, el resumen muestra el acceso para habilitarla. En la demo queda visible el aviso de simulación.

Los datos editables se corrigen directamente en el resumen, incluida la ubicación. CoDi vía Pey y el estado de cobro se muestran como información fija. Al pie se añaden correo electrónico y teléfono obligatorios, con un prefijo fijo «México +52». Se valida el formato del correo y que el teléfono tenga exactamente diez dígitos nacionales. Un valor de nueve u once dígitos mantiene deshabilitada la acción. La demo usa esos campos para validar el formulario y conserva la información de contacto fuera de la tienda pública, sin envíos de verificación.

«Crear mi cuenta» es la acción principal del alta nueva y se habilita con los campos requeridos válidos. Quien retoma una tienda guarda el borrador desde su cuenta existente. El resumen reemplaza «Cambiar algo» con controles de edición en cada campo.

El resumen usa un diseño legible y uniforme de ISyMarket en móvil y escritorio. Se retiran «Se ve», «Empieza con», «Lo primero» y «Prioridad». Una tienda nueva empieza con un catálogo vacío hasta recibir productos del comerciante. Al retomar un borrador existente se preservan sus productos, precios y configuración.

## Ver la tienda, publicarla y editar después

Una vez guardada la página, CoDIA dice y muestra «¡Ya quedó tu tienda! Está lista para que la veas. Mucho éxito con tu negocio». Abre la vista de esa tienda, con «Publicar mi tienda» cuando aún es un borrador. La publicación es una acción explícita desde esa vista y funciona antes de configurar fotos, catálogo y cobro. Una vez publicada, su dueño puede entrar a «Editar tienda». Los cambios posteriores se guardan como borrador antes de publicarse.

La estructura de la vitrina es uniforme. ISyMarket elige la paleta según categoría y subcategoría, con una paleta neutra si el giro está en revisión.

- **Fotos**. La portada y el perfil tienen controles propios. CoDIA propone un encuadre inicial. La persona puede ver el resultado, acercar, alejar, mover la imagen a ambos lados y hacia arriba o abajo, y restablecer el encuadre. Se aceptan JPG, PNG, WebP y HEIC/HEIF compatibles mediante conversión a un formato web. El archivo final respeta el límite de carga del proyecto de 5 MB.
- **Guía para fotos**. El botón abre una guía breve con formatos, límite y medidas recomendadas. Portada de 1600 × 900, perfil de 512 × 512 y producto de 1200 × 1200. Recomienda luz natural, fondo limpio, enfoque y margen para recortar.
- **Productos**. Edición de una ficha a la vez con foto, nombre, precio y tipo de oferta. Los productos habilitan stock y condición, nuevo o usado. Los servicios omiten esos campos. Una foto cargada desde el dispositivo se guarda directamente. También se puede guardar una ficha sin foto. Al editar se conservan las demás fichas y sus datos.
- **Cobro**. Sustituye «Contacto y publicar» dentro de la edición. Muestra la configuración CoDi vía Pey y «Guardar». La demo autocompleta una cuenta sintética inequívocamente marcada, sin operaciones bancarias. El flujo real conserva su configuración y estado propios.

## Criterios de aceptación

- Completar el recorrido con voz y también mediante teclado o toque. Editar una transcripción altera la confirmación siguiente.
- Verificar el flujo con código postal válido, inválido y con cero inicial, la opción alternativa de municipio y la ubicación de comercios en dos zonas distintas.
- Revisar el caso de artes gráficas, su registro pendiente y la resolución por el equipo. Una coincidencia conocida puede confirmarse directamente en el resumen.
- Probar un eslogan propio, uno sugerido y la opción de seguir sin eslogan. Verificar que una tienda nueva tenga catálogo vacío y que las existentes conserven su catálogo.
- Comprobar el resumen, la aprobación explícita antes de publicar, la recuperación de borradores anteriores y el estado real de cobros y Entrega local.
- Editar nombre, eslogan, giro y ubicación desde el resumen. Probar correo inválido y teléfonos de nueve, diez y once dígitos. Verificar que el alta existente se retome en la misma cuenta.
- Crear, ver y publicar la tienda desde su vista. Después abrir la edición y guardar una portada, un perfil y una foto de producto. Verificar una imagen HEIC real, el control de encuadre, el guardado sin URL externa, stock y condición de productos y cobro simulado.
