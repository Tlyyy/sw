import type { Page } from "@playwright/test";
import type { Book } from "../../src/app/model";

// The server lives in the test process, separate from the browser's real IndexedDB.
// Reloading the app must neither reset this copy nor re-submit a saved change.
export type TestCloud = { record: { revision: number }; book?: Book };

export async function workspace(
  page: Page,
  baseURL: string,
  remote: TestCloud = { record: { revision: 1 } },
  path = "/#/assets",
) {
  const host = new URL(baseURL).host;
  await page.route(
    (url) => url.host !== host,
    (route) => route.abort(),
  );
  await page.routeWebSocket(
    (url) => url.host !== host,
    (ws) => ws.close(),
  );
  await page.exposeFunction("testCloud", (book: Book, base?: string) => {
    if (base !== undefined) {
      if (base !== String(remote.record.revision)) throw new Error("云端版本有变化");
      remote.record.revision++;
      remote.book = book;
    } else remote.book ??= book;
    return remote;
  });
  await page.route(
    (url) => url.pathname === "/src/app/storage/cloud.ts",
    (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `
        import { blankBook } from "/src/app/model.ts";
        export const identity = (record) => String(record.revision);
        export const fetchCopy = () => window.testCloud(blankBook());
        export const unlock = async () => ({ key: {}, copy: await fetchCopy() });
        export const publishCopy = async (key, base, book, beforeWrite) => {
          if (!navigator.onLine) throw new Error("连接云端超时");
          await beforeWrite?.();
          return window.testCloud(book, base);
        };
      `,
      }),
  );
  await page.route(
    (url) => url.pathname === "/src/app/shell/useSession.ts",
    async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        /export const local = [^;]+;/,
        "export const local = false;",
      );
      await route.fulfill({ response, body });
    },
  );
  await page.goto(path);
  return remote;
}

export async function unlock(page: Page) {
  await page.getByLabel("工作区访问密码").fill("synthetic workspace");
  await page.getByRole("button", { name: "解锁账本" }).click();
}
