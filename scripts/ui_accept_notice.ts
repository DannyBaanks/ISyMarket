import type { Page } from "playwright-core";

/** Enter a test storefront through the same notice a first-time visitor sees. */
export async function acceptFirstVisitNotice(page: Page) {
  const notice = page.getByRole("dialog", { name: "Antes de entrar", exact: true });
  await notice.waitFor({ state: "visible" });
  const terms = notice.getByRole("checkbox", { name: /He leído y acepto/ });
  if (await terms.isVisible()) await terms.check();
  await notice.getByRole("button", { name: "Aceptar y continuar", exact: true }).click();
  await notice.waitFor({ state: "hidden" });
}
