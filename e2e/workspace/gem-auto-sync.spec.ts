import { expect, test, type Page } from "@playwright/test";
import type { Book } from "../../src/app/model";

// The server lives in the test process, separate from the browser's real IndexedDB.
// Reloading the app must neither reset this copy nor re-submit a saved change.
type TestCloud = { record: { revision: number }; book?: Book };

async function workspace(page: Page, baseURL: string, remote: TestCloud = { record: { revision: 1 } }) {
  const host = new URL(baseURL).host;
  await page.route((url) => url.host !== host, (route) => route.abort());
  await page.routeWebSocket((url) => url.host !== host, (ws) => ws.close());
  await page.exposeFunction("testGemCloud", (book: Book, base?: string) => {
    if (base !== undefined) {
      if (base !== String(remote.record.revision)) throw new Error("云端版本有变化");
      remote.record.revision++;
      remote.book = book;
    } else remote.book ??= book;
    return remote;
  });
  await page.route((url) => url.pathname === "/src/app/storage/cloud.ts", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
        import { blankBook } from "/src/app/model.ts";
        export const identity = (record) => String(record.revision);
        export const fetchCopy = () => window.testGemCloud(blankBook());
        export const unlock = async () => ({ key: {}, copy: await fetchCopy() });
        export const publishCopy = async (key, base, book, beforeWrite) => {
          if (!navigator.onLine) throw new Error("连接云端超时");
          await beforeWrite?.();
          return window.testGemCloud(book, base);
        };
      `,
    }),
  );
  await page.route((url) => url.pathname === "/src/app/shell/useSession.ts", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/export const local = [^;]+;/, "export const local = false;");
    await route.fulfill({ response, body });
  });
  await page.goto("/#/assets");
  return remote;
}

async function editFC(page: Page) {
  await page.getByLabel("工作区访问密码").fill("synthetic workspace");
  await page.getByRole("button", { name: "解锁账本" }).click();
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await page.getByRole("button", { name: "批量改宝石" }).click();
  const dialog = page.getByRole("dialog", { name: "批量改宝石" });
  await dialog.getByRole("button", { name: "FC", exact: true }).click();
  return {
    weapon: dialog.getByLabel("武器 镶嵌进度", { exact: true }),
    save: async () => {
      await dialog.getByRole("button", { name: "保存修改" }).click();
      await expect(dialog).toBeHidden();
    },
  };
}

test("保存单号宝石后自动同步，重新解锁保留进度且不重复提交", async ({ page, baseURL }) => {
  const remote = await workspace(page, baseURL!);
  const editor = await editFC(page);
  await editor.weapon.fill("82");
  await editor.save();
  await expect.poll(() => remote.record.revision).toBe(2);
  expect(remote.book?.changes).toMatchObject([
    { assetId: "FC:equipment:武器", equipment: { gem: { progress: { current: 82 } } } },
  ]);
  expect(remote.book?.entries).toHaveLength(0);
  await page.reload();
  await expect((await editFC(page)).weapon).toHaveValue("82");
  expect(remote.record.revision).toBe(2);
});

for (const restart of [false, true]) {
  test(`离线保存宝石，${restart ? "重新解锁" : "网络恢复"}后自动补传`, async ({ page, context, baseURL }) => {
    const remote = await workspace(page, baseURL!);
    const editor = await editFC(page);
    await editor.weapon.fill("93");
    await context.setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await editor.save();
    await expect(page.getByRole("alert")).toContainText("自动重试");
    expect(remote.book?.changes).toHaveLength(0);
    if (restart) await page.getByRole("button", { name: "锁定账本" }).click();
    await context.setOffline(false);
    if (restart) {
      await page.reload();
      await expect((await editFC(page)).weapon).toHaveValue("93");
    }
    await expect.poll(() => remote.book?.changes[0]?.equipment?.gem?.progress?.current).toBe(93);
    expect(remote.record.revision).toBe(2);
  });
}

test("两台设备同时修改同一颗宝石时保留两边进度并提示冲突", async ({ browser, page, baseURL }) => {
  const remote = await workspace(page, baseURL!);
  const first = await editFC(page);
  await first.weapon.fill("82");
  const other = await browser.newPage({ baseURL });
  try {
    await workspace(other, baseURL!, remote);
    const second = await editFC(other);
    await second.weapon.fill("93");
    await first.save();
    await expect.poll(() => remote.record.revision).toBe(2);
    await second.save();
    await expect(other.getByRole("alert")).toContainText(/FC.*武器.*冲突/);
    expect(remote.book?.changes).toHaveLength(1);
    expect(remote.book?.changes[0].equipment?.gem?.progress?.current).toBe(82);
    await other.reload();
    await expect((await editFC(other)).weapon).toHaveValue("93");
    expect(remote.record.revision).toBe(2);
  } finally {
    await other.close();
  }
});
