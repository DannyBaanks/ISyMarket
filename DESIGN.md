---
name: ISyMarket
description: Tiendas sin custodia y cobros CoDi vía Pey para comerciantes sin perfil técnico.
colors:
  paper: "#f6f2ea"
  surface: "#fcfaf6"
  sunken: "#ece5d8"
  ink: "#141a17"
  ink-secondary: "#3a453f"
  muted: "#65706a"
  line: "#dfd7c8"
  line-strong: "#c8beac"
  petroleum: "#0d5c50"
  petroleum-deep: "#08453c"
  petroleum-bright: "#47e59a"
  terra: "#a64b2a"
  success: "#1d6f46"
  warning: "#8f4700"
  danger: "#b42318"
  paper-dark: "#0b120f"
  surface-dark: "#121c18"
  ink-dark: "#eef4f0"
  ink-secondary-dark: "#c6d2cb"
  muted-dark: "#8ea197"
  line-dark: "#213029"
  console-ink: "#eef5f1"
  console-muted: "#92a89d"
  console-ground: "#0c1411"
typography:
  display:
    fontFamily: "Fraunces Variable, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(2.25rem, 1.4rem + 2.8vw, 3.65rem)"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.028em"
  headline:
    fontFamily: "Fraunces Variable, Iowan Old Style, Georgia, serif"
    fontSize: "clamp(1.6rem, 1.15rem + 1.5vw, 2.35rem)"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Fraunces Variable, Iowan Old Style, Georgia, serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.15
  body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.4
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, DejaVu Sans Mono, monospace"
    fontSize: "0.8125rem"
rounded:
  sm: "8px"
  md: "12px"
  lg: "18px"
  panel: "26px"
  pill: "999px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  s8: "72px"
components:
  button-primary:
    backgroundColor: "{colors.petroleum}"
    textColor: "{colors.surface}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.petroleum-deep}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  button-disabled:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    height: "44px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "40px"
  chip:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-secondary}"
    rounded: "{rounded.pill}"
    padding: "3px 10px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "16px 24px"
  nav-item:
    textColor: "{colors.ink-secondary}"
    padding: "0 12px"
    height: "64px"
---

# Design System: ISyMarket

## Overview

**Creative North Star: "Mostrador y consola"**

El comerciante trabaja en un mostrador: luz de calle, papel cálido, un cuaderno donde las cifras se escriben a mano. El dinero se verifica en una consola: fondo casi negro, cifras que nadie puede reescribir, un punto verde que respira mientras el banco confirma. ISyMarket es esos dos lugares a la vez, y la interfaz nunca confunde cuál de los dos está mostrando.

El sistema es editorial antes que administrativo. La tipografía hace el trabajo pesado —Fraunces para lo que se dice, Inter para lo que se opera— y el color aparece poco: verde petróleo como única voz de acento, tierra para lo que toca el bolsillo del comerciante, y un negro de obsidiana reservado para la banda donde se explica la arquitectura de confianza y para el panel del Studio. No hay adornos: ni sombras de colores, ni cristal, ni degradados de texto, ni emojis haciendo de iconos.

La densidad es la de un cuaderno bien llevado: grupos apretados, separaciones generosas, filetes de un píxel que ordenan sin encajonar. La calidez es el lado del comerciante; la precisión tipográfica es el lado del sistema. Cuando el producto duda entre verse refinado y verse firme, se ve firme.

**Key Characteristics:**
- Papel cálido y tinta oscura; verde petróleo como único acento, usado con avaricia.
- Dos voces tipográficas y una tercera de servicio: Fraunces dice, Inter opera, mono mide.
- Plano en reposo: un filete o un tono separan; la sombra aparece cuando algo responde o flota.
- Ninguna pieza ambigua: fixture se rotula, el dinero no se mueve solo, y lo que no se ha probado se dice.
- Diseñado a 390 px con un dedo y a 1440 px con prisa.

## Colors

Una paleta de papel, tinta y un solo acento; el resto son estados, no decoración.

### Primary

- **Verde petróleo del mostrador** (`#0d5c50`): acción primaria, enlaces, filete activo de la navegación, foco. En tema oscuro sube a `#47e59a` porque sobre negro el petróleo se apaga; ahí vira luz de consola.
- **Petróleo profundo** (`#08453c`): solo el estado `:hover` de un botón primario. No se usa como fondo de superficies.
- **Señal de consola** (`#47e59a`): exclusivamente dentro del mundo oscuro —banda de arquitectura, panel del Studio— para el punto que late, las cifras verificadas y los sellos del protocolo.

### Secondary

- **Tierra de cocina** (`#a64b2a`): el segundo acento, gastado en una sola cosa: la etiqueta de las filas del ecosistema y el punto de "más cálido" en el campo. Nunca compite con el petróleo en el mismo elemento.

### Neutral

- **Papel de cuaderno** (`#f6f2ea`): el fondo de toda la página. No es blanco: el blanco puro se reserva para las superficies que quieren destacar.
- **Superficie de tarjeta** (`#fcfaf6`): el papel de una hoja encima de otra — tarjetas, campos, filas del catálogo.
- **Papel hundido** (`#ece5d8`): chips, bandas de modo, cápsulas, estados deshabilitados.
- **Tinta** (`#141a17`): texto principal sobre papel. 16.9:1 sobre el fondo.
- **Tinta secundaria** (`#3a453f`): prosa de apoyo, etiquetas de control, navegación en reposo. 8.9:1.
- **Tinta apagada** (`#65706a`): el mínimo permitido para texto de cuerpo (4.6:1 sobre papel, 4.9:1 sobre superficie). Placeholders y metadatos viven aquí, nunca más claro.
- **Filete** (`#dfd7c8`) y **filete fuerte** (`#c8beac`): separadores y bordes de control. El filete fuerte es el que un campo necesita para leerse como campo (3.2:1).
- **Obsidiana** (`#0c1411`) y **obsidiana elevada** (`#121e19`): el fondo del mundo consola, con su tinta `#eef5f1` y su tinta apagada `#92a89d`.

### Named Rules

**The Two Grounds Rule.** El papel y la obsidiana no se mezclan dentro de una misma superficie. Se tocan en una orilla: la banda oscura empieza donde termina una fila clara, y el Studio es de obsidiana de arriba abajo.

**The One Voice Rule.** El acento cubre menos del 10% de cualquier pantalla. Su rareza es lo que lo hace significar algo.

**The Tinted Muted Rule.** Sobre una superficie oscura, el texto secundario se tiñe del tono de esa superficie —nunca gris neutro—. El gris sobre negro se lee como suciedad, no como jerarquía.

## Typography

**Display Font:** Fraunces Variable (con Iowan Old Style, Georgia)
**Body Font:** Inter Variable (con system-ui)
**Label/Mono Font:** mono del sistema (ui-monospace)

**Character:** Fraunces trae la voz de la casa: una serif de contraste alto, con carácter editorial pero sin ceremonia, que hace que "Tu tienda lista hoy" suene a periódico local y no a folleto. Inter hace todo lo demás con la neutralidad de una herramienta bien hecha. El mono no es decoración: aparece solo donde hay un identificador, un hash, un SKU o una columna de cifras.

### Hierarchy

- **Display** (600, `clamp(2.25rem, 1.4rem + 2.8vw, 3.65rem)`, 1.05, -0.028em): el `h1` de la portada y títulos de página. Máximo 14ch de medida para que respire en tres líneas.
- **Headline** (600, `clamp(1.6rem, 1.15rem + 1.5vw, 2.35rem)`, 1.12, -0.02em): cabeceras de sección. 680px de medida máxima.
- **Title** (600, 1.375rem, 1.15): nombres de negocio, cifras destacadas, encabezados de tarjeta.
- **Body** (400, 0.9375rem, 1.5): prosa de interfaz. 54–66ch según el contenedor; nada más ancho.
- **Label** (600, 0.8125rem, 1.4): etiquetas de campo y de sección. Sin mayúsculas sostenidas ni tracking disfrazado de sistema.

### Named Rules

**The Two Voices Rule.** Fraunces dice, Inter opera. Un control, un importe o un mensaje de estado nunca se compone en Fraunces; un titular nunca se compone en Inter.

**The Tabular Money Rule.** Las cifras se componen con `tabular-nums`. Fraunces no tiene cifras tabulares, así que un importe que cambia nunca se pone en la display: el total deja de temblar solo si está en Inter.

**The Measured Rule.** Mono solo para lo que se copia o se compara carácter por carácter: ids de contrato, hashes, SKUs, CLABE enmascarada, código. Un texto "técnico" en mono es un disfraz.

## Layout

Un solo contenedor de 1180 px con 24 px de aire lateral (16 px por debajo de 760 px) y una barra superior de 1240 px. La página se compone en bandas horizontales que se apilan: portada, selector de intención, pilares editoriales en cuatro columnas, filas de ecosistema en dos columnas, banda oscura, mercado vivo, cierre. Cada banda se separa con 48–72 px de aire, no con cajas.

El ritmo de espaciado es la escala de 4/8/12/16/24/32/48/72. Un grupo relacionado se aprieta a 8–12 px; dos grupos distintos se separan con 32 px o más. Siempre hay más aire encima de un titular que debajo.

La barra superior mide 64 px; por debajo de 1020 px pasa a 112 px y a dos filas (marca + cuenta, y la franja de navegación). Esa franja se desplaza horizontalmente con el borde derecho difuminado como única señal, y la sección activa se desplaza a la vista al cambiar de ruta. Por debajo de 640 px las dos superficies de producto (Modo Fácil, Studio) se mudan dentro de la franja: cinco controles y un selector no caben, y nada desaparece.

Puntos de quiebre en uso: 520, 560, 640, 720, 760, 900, 980, 1020, 1180 px.

### Named Rules

**The 44-Point Rule.** Todo control mide 44 px de alto cuando el puntero es un dedo (`pointer: coarse`); con ratón puede bajar a 40. Un objetivo de 24 px es el mínimo legal, no la meta.

**The Band Rule.** La página se divide en bandas horizontales; una tarjeta nunca contiene otra tarjeta, y una sección nunca se dibuja como una cuadrícula de cajas iguales.

## Elevation & Depth

**Plana en reposo.** La profundidad no se simula con sombras: se resuelve con un filete de un píxel y con el tono de la superficie. Una tarjeta es papel sobre papel y se distingue porque su borde es visible, no porque flote.

La sombra es una respuesta, nunca un estado: aparece al pasar el cursor sobre algo que se puede abrir, al enfocar un campo, y en el único objeto que flota de verdad sobre la página —la tarjeta de telemetría del hero, que representa un dispositivo—. Las bandas de página (la oscura y el cierre) se sostienen con su borde y su tono, sin sombra en reposo.

### Shadow Vocabulary

- **`--shadow-1`** (`0 1px 2px rgb(23 32 29 / .06), 0 1px 1px rgb(23 32 29 / .04)`): el peso de un botón primario; casi un susurro.
- **`--shadow-2`** (`0 10px 30px -12px rgb(23 32 29 / .22), 0 2px 6px rgb(23 32 29 / .06)`): respuesta a la interacción (tarjeta que se levanta) y el diálogo de confirmación.

### Named Rules

**The Flat-at-Rest Rule.** En reposo hay borde o tono; no hay sombra. Si una superficie necesita una sombra para separarse, el problema es el tono o el filete.

**The One Declaration Rule.** Un elemento declara su elevación una sola vez: borde **o** sombra, nunca ambos en reposo. Un borde de 1 px bajo una sombra ancha es una tarjeta fantasma.

## Shapes

El lenguaje de forma es el de una hoja de papel con esquinas suavizadas: radio de 12 px en tarjetas y campos, 8 px en controles pequeños, 18 px en bloques medianos, y cápsulas completas solo para etiquetas y chips de una línea.

Las bandas a escala de página (la oscura, el cierre, el panel del Studio) llegan a 24–26 px: es el único lugar donde un radio grande está permitido, porque el objeto no es una tarjeta sino una hoja entera.

Los bordes son de un píxel y siempre completos. No hay barras de color en un solo lado, ni cortes diagonales, ni máscaras geométricas. La única excepción son las pestañas de color de la vitrina: un filete superior de 5 px que dice a qué categoría pertenece un producto, y que se lee como pestaña de ficha, no como barra de estado.

## Components

### Buttons

- **Shape:** esquina de 8 px (radio `sm`), 44 px de alto, relleno lateral de 16 px.
- **Primary:** fondo petróleo, texto de superficie, `--shadow-1`. Es la acción que el comerciante debe poder tomar sin pensar: "Crear mi tienda", "Publicar", "Siguiente paso".
- **Hover / Focus:** el fondo baja a petróleo profundo y sube 1 px en `:active`; el foco es un anillo de 2 px del acento con 2 px de separación, visible en todos los controles, también sobre fondo oscuro.
- **Secondary:** fondo de superficie con filete fuerte; al pasar el cursor el filete se acerca a la tinta. **Ghost:** sin borde ni fondo, texto tinta secundaria, tinte de papel hundido al pasar el cursor.
- **Disabled:** fondo hundido, texto apagado, sin sombra. Un botón deshabilitado tiene que seguir siendo legible: `opacity: .5` lo dejaba en ~2:1 y se retiró.

### Chips

- **Style:** cápsula sobre papel hundido, texto tinta secundaria, un punto de 6 px del color del estado como única seña.
- **State:** los tonos son semánticos y estables — verde para lo que vive o está pagado, tierra para lo que espera revisión, rojo para lo que falló. El mismo estado tiene el mismo color en toda la aplicación.

### Cards / Containers

- **Corner Style:** 12 px; 16 px en las filas de catálogo y del ticket.
- **Background:** superficie de tarjeta sobre papel; la tarjeta deshabilitada es transparente con filete discontinuo.
- **Shadow Strategy:** ninguna en reposo; `--shadow-2` al pasar el cursor si la tarjeta se abre.
- **Border:** siempre 1 px de `--line` a `--line-strong`.
- **Internal Padding:** 16–24 px; el catálogo usa 12 px porque sus filas son densas.

### Inputs / Fields

- **Style:** fondo de superficie, filete fuerte de 1 px (3.2:1, el mínimo que lee como campo), radio de 8 px, 40 px de alto y 44 en puntero grueso.
- **Focus:** filete del acento más un halo de `--acc-soft` de 3 px; nunca se elimina el anillo.
- **Error / Disabled:** error con filete y halo de peligro y un mensaje que nombra el problema; deshabilitado con fondo hundido y texto apagado, jamás translúcido.

### Navigation

- **Style:** franja de texto en Inter de 13 px, tinta secundaria en reposo y tinta plena con el peso en 600 en la sección activa; el indicador es un filete de 2 px del acento pegado a la base.
- **Mobile:** dos filas, franja desplazable con borde derecho difuminado, superficies de producto dentro de la franja.

### Telemetry Card

La tarjeta de la portada es el único objeto que flota: fondo de obsidiana, filete de señal al 18%, radio de 24 px y una sombra ancha. Contiene la cifra "0% custodia", un gráfico dibujado a mano con órbita y un pie de tres pasos numerados —los únicos números de serie legítimos del sistema, porque describen un orden real: pedido, cobro, recibo.

### Magnetic Field

Un lienzo fijo detrás de la página dibuja una retícula de trazos cortos que responde al puntero como un campo magnético. Es textura, no espectáculo: se enmascara para concentrarse alrededor de la tarjeta de telemetría, se apaga bajo la columna de texto con un velo de papel y usa cuatro tonos del mundo en tema claro. Con `prefers-reduced-motion` dibuja un solo cuadro estático.

## Do's and Don'ts

### Do:
- **Do** usar papel cálido `#f6f2ea` como fondo y reservar el blanco para lo que debe destacar.
- **Do** componer titulares en Fraunces y controles en Inter; importes siempre con cifras tabulares.
- **Do** separar con un filete de 1 px y un cambio de tono; dejar la sombra para la respuesta y para el único objeto que flota.
- **Do** rotular el modo prueba donde sea visible: "MODO PRUEBA: los cobros CoDi son sintéticos y no mueven dinero".
- **Do** escribir en español de México, con acentos y comillas angulares «así», y explicar lo técnico por lo que hace: "un sistema que conecta un programa con otro", no su acrónimo.
- **Do** verificar texto de cuerpo a 4.5:1 y texto grande a 3:1 con valores medidos, no a ojo.

### Don't:
- **Don't** poner una etiqueta pequeña en mayúsculas encima de un titular. El titular se sostiene solo; si necesita un antetítulo, el titular no está diciendo lo suficiente.
- **Don't** numerar opciones paralelas con 01/02/03. Los números solo describen un orden que el lector necesita.
- **Don't** usar emojis, glifos Unicode ni caracteres tipográficos como iconos: los iconos son máscaras CSS dibujadas, con un solo grosor de trazo.
- **Don't** usar degradados de texto, cristal o desenfoque decorativo, y **don't** declarar borde y sombra a la vez sobre la misma caja en reposo.
- **Don't** poner gris neutro sobre superficie oscura; tíñelo del tono de esa superficie.
- **Don't** mostrar fondos, precios, clientes, testimonios o métricas que no existan. Lo no demostrado se rotula como no demostrado; el fixture, como fixture.
- **Don't** permitir que un agente firme, acepte, adjudique o cobre: esas acciones son humanas y la interfaz nunca ofrece un atajo hacia ellas.
