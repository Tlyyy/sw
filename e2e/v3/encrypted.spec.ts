import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { instantWorkspaceId } from "../../instant.config";
import { deriveCapability, deriveRootKey, encryptWorkspace } from "../../src/sync/crypto";

const password = " synthetic password · 保留空格 ";

async function fixture(payload: unknown) {
  const key = await deriveRootKey(password);
  const record = {
    id: instantWorkspaceId,
    cryptoVersion: 2,
    payloadVersion: 1,
    revision: 5,
    mutationId: crypto.randomUUID(),
    writerId: crypto.randomUUID(),
    updatedAt: Date.now(),
  };
  const { id: _id, ...metadata } = record;
  const encrypted = await encryptWorkspace(key, payload, {
    ...metadata,
    capability: await deriveCapability(key),
  });
  const body = { format: "wanxiang-encrypted", version: 1, kind: "v3", record: { ...record, ...encrypted } };
  return { name: "合成加密备份.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(body)) };
}

async function download(page: Page, name: string) {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await waiting;
  return JSON.parse(await readFile(await file.path(), "utf8"));
}

test("加密备份可断网恢复，重试和退出均清空密码，确认后保留旧版本", async ({ page, context, browserName }) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/#/");
  await expect(page.locator(".portraits img")).toHaveCount(15);
  const portraitUrls = new Set(await page.locator(".portraits img").evaluateAll((images) =>
    images.map((image) => (image as HTMLImageElement).src),
  ));
  await button("数据与备份").click();
  const original = await download(page, "导出账本");
  const file = await fixture(original);
  await button("完成").click();
  await page.getByRole("button", { name: /记录今日库存/ }).click();
  await page.getByLabel("FC 银子（万）").fill("214");
  await button("保存五号库存").click();
  await button("数据与备份").click();
  await expect(page.getByRole("dialog")).toContainText("本机版本 1");

  const requests: string[] = [];
  let rerender = false;
  page.on("request", (request) => {
    // Restoring the empty book brings back the initial roster. Some engines
    // re-request its static images when offline. Decryption must not do so.
    if (rerender && request.method() === "GET" && request.resourceType() === "image"
      && portraitUrls.has(request.url())) return;
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  // WebKit's offline emulation also rejects local File.text() blob reads.
  if (browserName === "webkit") await context.route(/^https?:/, (route) => route.abort("internetdisconnected"));
  else await context.setOffline(true);
  const upload = page.locator("input[type=file]");
  const input = page.getByLabel("备份原密码");
  await upload.setInputFiles(file);
  await input.fill(password);
  await button("关闭").click();
  await upload.setInputFiles(file);
  await expect(input).toHaveValue("");
  await input.fill("wrong-fixture");
  await button("解密并预览").click();
  await expect(page.getByRole("alert")).toContainText("无法解密");
  await expect(input).toHaveValue("");
  await input.fill(password);
  await input.press("Enter");
  await expect(page.getByRole("dialog", { name: "核对导入内容" })).toContainText("0 天库存");
  expect(await download(page, "下载导入原文")).toEqual(original);
  await button("返回").click();
  await expect(page.getByRole("dialog")).toContainText("本机版本 1");
  await upload.setInputFiles(file);
  await expect(input).toHaveValue("");
  await input.fill(password);
  await button("解密并预览").click();
  await expect(page.getByRole("dialog", { name: "核对导入内容" })).toBeVisible();
  expect(requests).toEqual([]);
  rerender = true;
  await button("导入并保留原版本").click();
  await button("数据与备份").click();
  await expect(page.getByRole("dialog")).toContainText("本机版本 2");
  const restored = await download(page, "导出账本");
  expect(restored.book).toEqual(original.book);
  expect(JSON.stringify(restored)).not.toContain(password);
  await button("查看").click();
  await expect(page.getByRole("dialog", { name: "核对导入内容" })).toContainText("1 天库存");
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(password);
  expect(requests).toEqual([]);
});
