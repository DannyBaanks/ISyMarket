// Primera visita en las entradas directas de la demo (descubre/facil/studio/tienda):
// misma capa, misma versión y mismas claves que la portada (avisos.js). Tras aceptar,
// el usuario se queda en la página a la que llegó: el destino se conserva.
import { hasConsent, showConsent } from "./avisos.js";
if (!hasConsent()) showConsent(() => document.dispatchEvent(new Event("isymarket:consent-accepted")));
