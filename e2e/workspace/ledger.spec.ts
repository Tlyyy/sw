import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const today = "2026-12-22";
const yesterday = "2026-12-21";
const ledger = (page: Page) => page.locator(".page.ledger");
const button = (page: Page, name: string) => ledger(page).getByRole("button", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-22T04:00:00.000Z") });
  await page.goto("/#/ledger");
  await expect(ledger(page).getByRole("heading", { name: "收支明细" })).toBeVisible();
});

async function inventory(page: Page, date: string, silver: number) {
  await button(page, "盘点库存").click();
  const dialog = page.getByRole("dialog", { name: "五号库存" });
  await dialog.getByLabel("盘点日期").fill(date);
  await dialog.getByLabel("盘点时间").fill("10:00:00");
  await dialog.getByLabel("FC 银子（万）", { exact: true }).fill(String(silver));
  await dialog.getByRole("button", { name: "保存五号库存" }).click();
  await expect(dialog).toHaveCount(0);
}

async function record(page: Page, kind: "支出" | "收入", silver: number, time: string, note: string) {
  await button(page, "记一笔").click();
  const dialog = page.getByRole("dialog", { name: "记一笔" });
  await dialog.getByRole("button", { name: kind, exact: true }).click();
  await dialog.getByLabel("所属账号").selectOption("FC");
  await dialog.getByLabel("发生时间").fill(time);
  await dialog.getByLabel("银子（万）", { exact: true }).fill(String(silver));
  await dialog.getByLabel("用途或备注").fill(note);
  await dialog.getByRole("button", { name: "保存" + kind }).click();
  await expect(dialog).toHaveCount(0);
}

test("盘点前后按时间核算，标记收入不重复，日周月、账号及导出共用结果", async ({ page }) => {
  await inventory(page, yesterday, 100);
  await inventory(page, today, 106);
  await record(page, "支出", 20, "09:00:00", "神兽打书");
  await record(page, "收入", 26, "10:00:00", "完成活动");
  await record(page, "支出", 3, "11:00:00", "购买材料");
  const figures = ledger(page).locator(".figures strong");
  for (const period of ["日", "周", "月"]) {
    await button(page, period).click();
    await expect(figures).toHaveText(["+26", "23", "+6", "3"]);
  }
  await ledger(page).getByLabel("收支账号").selectOption("PT");
  await expect(figures).toHaveText(["0", "0", "0", "0"]);
  await ledger(page).getByLabel("收支账号").selectOption("FC");
  await button(page, "30 天").click();
  await expect(ledger(page).getByLabel("选择日期查看当日明细").getByRole("button")).toHaveCount(30);
  await button(page, "1 笔待核算").click();
  const movements = ledger(page).getByRole("article");
  await expect(movements).toHaveCount(1);
  await expect(movements).toContainText("购买材料");
  await button(page, "清除筛选").click();
  await expect(movements).toHaveCount(3);
  await ledger(page).getByLabel("搜索流水").fill("打书");
  await expect(movements).toHaveCount(1);
  const downloaded = page.waitForEvent("download");
  await button(page, "导出 CSV").click();
  const file = await downloaded;
  const csv = await readFile(await file.path(), "utf8");
  expect(csv).toContain("神兽打书");
  expect(csv).not.toContain("购买材料");
  await page.reload();
  await expect(figures).toHaveText(["+26", "23", "+6", "3"]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
  ).toBe(true);
});

test("更正一个号不会提前结算其他号的支出，重新盘点才更新截止时间", async ({ page }) => {
  await inventory(page, yesterday, 100);
  await inventory(page, today, 106);
  await record(page, "支出", 20, "11:00:00", "购买材料");
  await ledger(page).getByLabel("收支账号").selectOption("FC");
  const figures = ledger(page).locator(".figures strong");
  await expect(figures).toHaveText(["+6", "20", "+6", "20"]);
  await ledger(page).getByLabel("收支账号").selectOption("PT");
  const dialog = page.getByRole("dialog", { name: "PT 库存" });
  await button(page, "盘点库存").click();
  await expect(dialog.getByLabel("盘点时间")).toHaveValue(/10:00/);
  await expect(dialog.getByLabel("FC 银子（万）")).toHaveCount(0);
  await dialog.getByLabel("PT 银子（万）").fill("5");
  await dialog.getByRole("button", { name: "按保存时刻重新盘点" }).click();
  await dialog.getByRole("button", { name: "保存 PT 库存" }).click();
  await expect(dialog).toHaveCount(0);
  await ledger(page).getByLabel("收支账号").selectOption("FC");
  await expect(figures).toHaveText(["+6", "20", "+6", "20"]);
  await button(page, "盘点库存").click();
  const fc = page.getByRole("dialog", { name: "FC 库存" });
  await expect(fc.getByLabel("盘点时间")).toHaveValue(/10:00/);
  await fc.getByRole("button", { name: "按保存时刻重新盘点" }).click();
  await fc.getByLabel("FC 银子（万）").fill("86");
  await fc.getByRole("button", { name: "保存 FC 库存" }).click();
  await expect(figures).toHaveText(["+6", "20", /14/, "0"]);
});

test("跨日所得只在整段可核算时计入，历史盘点可回看并补记", async ({ page }) => {
  await inventory(page, "2026-12-20", 100);
  await inventory(page, today, 115);
  await button(page, "周").click();
  const income = ledger(page).locator(".figures strong").first();
  await expect(income).toHaveText("+15");
  await button(page, "日").click();
  await expect(income).toHaveText("—");
  await expect(ledger(page).getByText(/跨期未计入/)).toBeVisible();
  await button(page, "历史库存").click();
  await ledger(page).locator(".observation summary").filter({ hasText: "2026-12-20" }).click();
  await button(page, "补记流水").click();
  const dialog = page.getByRole("dialog", { name: "记一笔" });
  await expect(dialog.getByLabel("发生日期")).toHaveValue("2026-12-20");
  await dialog.getByRole("button", { name: "关闭" }).click();
  await button(page, "修改盘点").click();
  const inventoryDialog = page.getByRole("dialog", { name: "五号库存" });
  await expect(inventoryDialog.getByLabel("FC 银子（万）", { exact: true })).toHaveValue("100");
  await inventoryDialog.getByRole("button", { name: "关闭" }).click();
  await button(page, "当日收支").click();
  await expect(ledger(page).getByLabel("报表日期")).toHaveValue("2026-12-20");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
  ).toBe(true);
});

test("收益日历可翻月、保留缺盘和跨日标识，并从日期打开单日收支", async ({ page }) => {
  await inventory(page, "2026-12-19", 90);
  await inventory(page, yesterday, 100);
  await inventory(page, today, 108);
  const calendar = button(page, "收益日历");
  await expect(calendar).toHaveAttribute("aria-expanded", "false");
  await calendar.click();
  await expect(button(page, "2026-12-20 缺盘")).toBeVisible();
  await expect(button(page, "2026-12-21 跨日")).toBeVisible();
  await button(page, "日历上个月").click();
  await expect(button(page, "2026-11-30 缺盘")).toBeVisible();
  await button(page, "日历下个月").click();
  await button(page, "2026-12-22 +8").click();
  await expect(calendar).toHaveAttribute("aria-expanded", "false");
  await expect(button(page, "日")).toHaveAttribute("aria-pressed", "true");
  await expect(ledger(page).locator(".figures strong").first()).toHaveText("+8");
});

test("趋势键盘选日和日期链接使用同一报表，按账号导出历史库存", async ({ page }) => {
  await inventory(page, yesterday, 20);
  await inventory(page, today, 32);
  await page.goto("/#/ledger?view=FC");
  const scope = ledger(page).getByLabel("收支账号");
  await expect(scope).toHaveValue("FC");
  const plot = ledger(page).getByLabel("选择日期查看当日明细");
  await plot.getByRole("button").last().focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(ledger(page).getByLabel("报表日期")).toHaveValue(yesterday);
  await expect(ledger(page).locator(".figures strong").first()).toHaveText("—");
  await button(page, "历史库存").click();
  await ledger(page).getByLabel("起始日期").fill(today);
  await expect(ledger(page).locator(".observation")).toHaveCount(1);
  const downloaded = page.waitForEvent("download");
  await button(page, "导出 CSV").click();
  const csv = await readFile(await (await downloaded).path(), "utf8");
  expect(csv).toContain('"FC",32');
  expect(csv).not.toContain("MYT");
  expect(csv).not.toContain(yesterday);
  await page.goto("/#/ledger?view=" + today);
  await expect(button(page, "日")).toHaveAttribute("aria-pressed", "true");
  await expect(ledger(page).locator(".figures strong").first()).toHaveText("+12");
});
