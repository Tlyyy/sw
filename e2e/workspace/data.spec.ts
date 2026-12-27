import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { accountIds, type InventorySnapshot } from "../../src/domain/types";
import { seedBook } from "./seed";

const day = "2026-12-22";
function point(date: string, amount: number): InventorySnapshot {
  return {
    effectiveDate: date,
    recordedAt: date + "T02:00:00Z",
    accounts: Object.fromEntries(
      accountIds.map((id) => [
        id,
        {
          silverWan: amount,
          dedicatedEggs: 3,
          regularEggs: 7,
          innerShardCount: 12,
        },
      ]),
    ) as InventorySnapshot["accounts"],
  };
}
async function init(p: Page) {
  await p.clock.install({ time: new Date(day + "T05:03:01Z") });
  await p.goto("/#/");
  await expect(p.getByRole("heading", { name: "库存总览" })).toBeVisible();
}
async function balances(p: Page, value: number) {
  await p.getByRole("button", { name: /记录今日库存|更新今日库存/ }).click();
  await p.getByLabel("FC 银子（万）").fill(String(value));
  await p.getByRole("button", { name: "保存五号库存" }).click();
}
async function exportBook(p: Page) {
  const start = p.waitForEvent("download");
  await p.getByRole("button", { name: "导出账本" }).click();
  const result = await start;
  return JSON.parse(await readFile(await result.path(), "utf8"));
}
test("当前账本导出、版本历史、回滚与备份校验，忽略旧分区", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("sw.app.inventory.v2", "unrelated");
  });
  await init(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const snapshots = [point("2026-12-21", 100), point(day, 104)];
  await seedBook(page, { snapshots });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const totals = page.locator("tfoot").first();
  await expect(totals).toContainText("+20");
  await expect(totals).toContainText("520");
  await button("数据与备份").click();
  const backup = await exportBook(page);
  expect(backup.book.snapshots).toEqual(snapshots);
  expect(backup.book).not.toHaveProperty("sources");
  await button("关闭").click();
  await balances(page, 204);
  await expect(totals).toContainText("+120");
  await page.reload();
  await expect(totals).toContainText("+120");
  await button("数据与备份").click();
  await button("查看").click();
  await button("导入并保留原版本").click();
  await expect(totals).toContainText("+20");
  await button("数据与备份").click();
  const upload = page.locator("input[type=file]");
  const choose = (data: unknown) =>
    upload.setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await choose({ format: "sw-workspace-backup", version: 2 });
  await expect(page.getByRole("alert")).toContainText("版本");
  await choose({ ...backup, digest: "bad" });
  await expect(page.getByRole("alert")).toContainText("校验");
  await choose(backup);
  await expect(page.getByRole("dialog")).toContainText("2 天库存");
  await button("导入并保留原版本").click();
  await button("数据与备份").click();
  expect((await exportBook(page)).digest).toEqual(backup.digest);
  expect(await page.evaluate(() => localStorage.getItem("sw.app.inventory.v2"))).toBe("unrelated");
});

test("本机版本按需分批加载，打开最早的版本可以返回", async ({ page }) => {
  await init(page);
  for (const amount of [11, 22, 33, 44, 55, 66]) {
    await balances(page, amount);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "数据与备份" }).click();
  const dialog = page.getByRole("dialog");
  const rows = dialog.getByRole("button", { name: "查看", exact: true });
  await expect(rows).toHaveCount(4);
  await dialog.getByRole("button", { name: "更早的版本" }).click();
  await expect(rows).toHaveCount(5);
  await rows.last().click();
  await expect(dialog).toContainText("本机版本 1");
  await dialog.getByRole("button", { name: "返回" }).click();
  await expect(dialog).toContainText("本机版本 6");
  await expect(rows).toHaveCount(5);
});

test("另一个窗口写入后，过期表单不能修改较新的账本", async ({ page, context }) => {
  await init(page);
  const other = await context.newPage();
  await init(other);
  await balances(page, 567);
  await expect(page.locator("tfoot").first()).toContainText("567");
  const dialog = other.waitForEvent("dialog");
  other.once("dialog", async (d) => {
    await d.accept();
  });
  await balances(other, 42);
  expect((await dialog).message()).toContain("另一个窗口");
  await other.reload();
  await expect(other.locator("tfoot").first()).toContainText("567");
});

test("首页与四个入口完整加载，桌面和手机表单不出界", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await init(page);
  for (const [name, title] of [
    ["总览", "库存总览"],
    ["收支明细", "收支明细"],
    ["养成计划", "养成计划"],
    ["资产档案", "资产档案"],
  ]) {
    await page.getByRole("navigation").getByText(name, { exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator("img[src*='图片']")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
  }
  await page.getByRole("navigation").getByText("总览").click();
  await page.getByRole("button", { name: "记录今日库存" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("spinbutton")).toHaveCount(20);
  expect(await sheet.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await sheet.getByRole("button", { name: "取消" }).click();
  await expect(sheet).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("两个账号间转移同步撤销，保留原始流水", async ({ page }) => {
  await init(page);
  await page.getByRole("button", { name: "记一笔" }).click();
  await page.getByRole("button", { name: "转账", exact: true }).click();
  await page.getByLabel("所属账号").selectOption("PT");
  await page.getByLabel("转入账号").selectOption("LG2");
  await page.getByLabel("银子（万）", { exact: true }).fill("8.025");
  await page.getByRole("button", { name: "保存转账" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("navigation").getByText("收支明细").click();
  await page.getByRole("button", { name: "流水明细" }).click();
  await expect(page.getByRole("button", { name: /撤销/ })).toHaveCount(2);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: /撤销/ }).first().click();
  await expect(page.getByText("已撤销", { exact: true }).filter({ visible: true })).toHaveCount(2);
  await page.getByRole("button", { name: "数据与备份" }).click();
  const result = await exportBook(page);
  expect(result.book.entries.map((r: { status: string }) => r.status)).toEqual(["void", "void"]);
});
