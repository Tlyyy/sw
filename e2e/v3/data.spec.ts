import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const ids = ["FC", "LG1", "PT", "LG2", "MYT"];
const day = "2026-12-22";
function point(date: string, amount: number) {
  return {
    effectiveDate: date,
    recordedAt: date + "T02:00:00Z",
    accounts: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          silverWan: amount,
          dedicatedEggs: 3,
          regularEggs: 7,
          innerShardCount: 12,
        },
      ]),
    ),
  };
}
const old = {
  "sw.app.inventory.v2": JSON.stringify({
    version: 2,
    snapshots: [point("2026-12-21", 100), point(day, 104)],
  }),
  "sw.app.publish.v1": JSON.stringify({ draft: "需要原样保留的草稿" }),
  "sw.app.settings.v2": JSON.stringify({ version: 2, overrides: { "FC:snake1:skin": { done: true } } }),
  "sw.app.inventory.v1.recovery.193": "{bad original",
};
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
test("本机旧分区只读迁移、跨版本原文留档、回滚与重新导入", async ({ page }) => {
  await page.addInitScript((values) => {
    if (sessionStorage.getItem("fixture")) return;
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    sessionStorage.setItem("fixture", "1");
  }, old);
  await init(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("预览旧版记录").click();
  await expect(page.getByRole("dialog")).toContainText("2 天库存");
  await button("导入并保留原版本").click();
  await expect(page.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("+20");
  await expect(page.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("520");
  await button("数据与备份").click();
  const backup = await exportBook(page);
  expect(backup.book.publish.draft).toBe("需要原样保留的草稿");
  expect(JSON.parse(backup.book.sources[0].raw).parts).toEqual(old);
  expect(backup.book.settings.overrides["FC:snake1:skin"].done).toBe(true);
  await button("关闭").click();
  await balances(page, 204);
  await expect(page.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("+120");
  await page.reload();
  await expect(page.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("+120");
  await button("数据与备份").click();
  await button("查看").click();
  await button("导入并保留原版本").click();
  await expect(page.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("+20");
  await button("数据与备份").click();
  const upload = page.locator("input[type=file]");
  await upload.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...backup, digest: "bad" })),
  });
  await expect(page.getByRole("alert")).toContainText("校验");
  await upload.setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await button("导入并保留原版本").click();
  await button("数据与备份").click();
  expect((await exportBook(page)).digest).toEqual(backup.digest);
  expect(
    await page.evaluate(
      (keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])),
      Object.keys(old),
    ),
  ).toEqual(old);
});

test("另一个窗口写入后，过期表单不能修改较新的账本", async ({ page, context }) => {
  await init(page);
  const other = await context.newPage();
  await init(other);
  await balances(page, 567);
  await expect(page.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("567");
  const dialog = other.waitForEvent("dialog");
  other.once("dialog", async (d) => {
    await d.accept();
  });
  await balances(other, 42);
  expect((await dialog).message()).toContain("另一个窗口");
  await other.reload();
  await expect(other.getByRole("region", { name: "五号合计" }).locator("tfoot")).toContainText("567");
});

test("首页与四个入口完整加载，桌面和手机表单不出界", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await init(page);
  for (const [name, title] of [
    ["首页", "库存总览"],
    ["收支", "收支账本"],
    ["计划", "养成计划"],
    ["资产", "资产档案"],
  ]) {
    await page.getByRole("navigation").getByText(name, { exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator("img")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled" });
  }
  await page.getByRole("navigation").getByText("首页").click();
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
  await page.getByRole("navigation").getByText("收支").click();
  await page.getByRole("button", { name: "流水明细" }).click();
  await expect(page.locator(".movement")).toHaveCount(2);
  page.once("dialog", (d) => d.accept());
  await page.locator(".movement").first().getByRole("button", { name: /撤销/ }).click();
  await expect(page.locator(".movement").getByText("已撤销", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "数据与备份" }).click();
  const result = await exportBook(page);
  expect(result.book.entries.map((r: { status: string }) => r.status)).toEqual(["void", "void"]);
});
