import type { Page } from "@playwright/test";
import type { Book } from "../../src/app/model";

/** Use the same validation and append-only storage as the development app. */
export async function seedBook(page: Page, values: Partial<Book>) {
  await page.evaluate(async (patch) => {
    if (!["127.0.0.1", "localhost"].includes(location.hostname)) throw new Error("仅限本机测试");
    const modulePath = "/src/app/storage/vault.ts";
    const { openVault }: typeof import("../../src/app/storage/vault") = await import(modulePath);
    const vault = await openVault("wanxiang-dev-v3");
    try {
      const base = await vault.read();
      await vault.save(base.id, "测试数据", { ...base.book, ...patch });
    } finally {
      vault.close();
    }
  }, values);
  await page.reload();
}
