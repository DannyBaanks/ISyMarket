import { HttpPeyClient, PeyError } from "../src/payments/pey_client";

// A status check never activates live payments or copies credentials into Studio.
const descriptions = {
  ACTIVE: "La cuenta de Pey está activa.",
  PENDING: "Pey recibió la cuenta y aún no inicia el registro.",
  PROCESSING: "El registro de CoDi sigue en proceso.",
  ERROR: "Pey informó un error de registro. Consulta los detalles en el portal de Pey.",
};
const failure = (message:string) => ({ok:false, message});
const mismatch = "Pey no encontró esa cuenta con esta API key. Comprueba el bankAccountId y que la clave esté vinculada a esa cuenta CoDi.";

export async function verifyPey(rawKey: unknown, rawId: unknown) {
  const id = typeof rawId === "string" ? rawId.replace(/[\s\u200B]+/g,"") : "";
  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  // Only the bank account ULID can enter the URL. Never send a pasted CLABE or API key as an ID.
  if (/^\d{18}$/.test(id.replace(/-/g,""))) return failure("Parece una CLABE. Busca el ID de cuenta de Pey (bankAccountId) de 26 caracteres.");
  if (!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(id)) return failure("Revisa el ID de cuenta de Pey. Debe tener 26 caracteres (ULID).");
  if (!/^[\x21-\x7e]{1,2048}$/.test(key) || key===id || /^\d{18}$/.test(key.replace(/-/g,"")))
    return failure("Pega únicamente la API key de Pey, sin el prefijo Bearer ni espacios internos.");
  try {
    const account = await new HttpPeyClient(key).getBankAccount(id);
    if (!account) return failure(mismatch);
    const status = account.codiStatus.toUpperCase();
    if (account.id.toUpperCase() !== id.toUpperCase() || !Object.hasOwn(descriptions,status))
      return failure("La respuesta de Pey no permite confirmar el estado de esta cuenta.");
    return {ok:true, status, message:descriptions[status as keyof typeof descriptions] + " La demo sigue en simulación."};
  } catch (error) {
    // Do not reflect provider response bodies, account details or tokens.
    if (error instanceof PeyError) {
      switch (error.httpStatus) {
        case 400: return failure("Pey rechazó el identificador. Copia el bankAccountId de la cuenta CoDi.");
        case 401:
        case 403: return failure("Pey rechazó la API key. Revisa la clave y sus permisos en Desarrollador.");
        case 404: return failure(mismatch);
        case 429: return failure("Pey alcanzó el límite de consultas. Espera un momento antes de reintentar.");
        case null: return failure("No se pudo contactar a Pey. Comprueba tu conexión y vuelve a intentarlo.");
        case 200: return failure("Pey devolvió una respuesta incompleta. Vuelve a intentarlo más tarde.");
      }
    }
    return failure("Pey no pudo completar la consulta. Vuelve a intentarlo más tarde.");
  }
}

if (import.meta.main) {
  const result = await verifyPey(process.env.PEY_API_KEY,process.env.PEY_ACCOUNT_ID);
  console.log(result.message);
  if (!result.ok) process.exitCode = 1;
}
