import { HttpPeyClient } from "../src/payments/pey_client";

// A status check never activates live payments or copies credentials into Studio.
export async function checkPey(key: string, id: string) {
  if (!key || /\s/.test(key) || !/^[\w-]{1,120}$/.test(id) || /^\d{18}$/.test(id)) return null;
  try {
    const account = await new HttpPeyClient(key).getBankAccount(id);
    if (account?.id === id && ["PENDING","PROCESSING","ACTIVE","ERROR"].includes(account.codiStatus)) {
      return account.codiStatus;
    }
  } catch { /* Never echo provider errors or account details. */ }
  return null;
}

if (import.meta.main) {
  const result = await checkPey(process.env.PEY_API_KEY ?? "", process.env.PEY_ACCOUNT_ID ?? "");
  if (result) console.log("Pey · estado de la cuenta " + result + ". El cobro sigue en simulación.");
  else {
    console.error("No se pudo comprobar la cuenta en Pey. Revisa el identificador y la clave en el portal.");
    process.exitCode = 1;
  }
}
