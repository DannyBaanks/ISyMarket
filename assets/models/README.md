# Modelos locales de IA (src/commerce/catalog_photo_ai.ts)

Este directorio contiene modelos de inferencia local. **Las fotos jamás salen del
proceso**: la inferencia corre con `onnxruntime-node` en la misma máquina
(CPU EP incluido en el paquete; en win32/x64 el postinstall de onnxruntime-node
no descarga nada y Bun lo bloquea por defecto sin consecuencia).

## u2netp.onnx

| Campo | Valor |
|---|---|
| Qué es | U²-Net, variante reducida **u2netp** para segmentación saliente de objetos |
| Fuente del modelo / pesos | https://github.com/xuebinqin/U-2-Net (Apache-2.0) |
| Export ONNX usado | https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx |
| Tamaño | 4 574 861 bytes |
| SHA-256 | `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` |
| Licencia | Apache-2.0 (texto completo en `LICENSE-Apache-2.0.txt`) |
| Entrada | `input.1` — 1×3×320×320 float32, RGB normalizado ImageNet |
| Salidas | d0..d6; se usa la primera (d0, 1×1×320×320) como máscara de saliencia |

El módulo que lo carga **verifica el SHA-256 antes de crear la sesión**: si el
archivo fue alterado o sustituido, la inferencia se niega (nunca se ejecuta un
modelo no verificado).

## Reemplazo / actualización

1. Descarga el nuevo `.onnx` aquí.
2. Actualiza `EXPECTED_SHA256` en `src/commerce/catalog_photo_ai.ts` con el
   hash exacto del archivo nuevo y documenta la procedencia en esta tabla.
