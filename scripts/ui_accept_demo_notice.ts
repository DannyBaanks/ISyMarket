import type { Page } from "playwright-core";

export async function acceptDemoNotice(page: Page): Promise<void> {
  const notice = page.getByRole("dialog", { name: "Antes de entrar" });
  await notice.getByRole("checkbox", { name: /He leído y acepto/ }).check();
  await notice.getByRole("button", { name: "Aceptar y continuar" }).click();
}
