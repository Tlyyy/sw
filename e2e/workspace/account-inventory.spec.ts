import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const today = "2026-12-22";
const yesterday = "2026-12-21";

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(today + "T04:00:00.000Z") });
  await page.goto("/#/");
});

async function openAccount(page: Page, id: string) {
  await page.getByRole("button", { name: id + " 盘点", exact: true }).click();
  const form = page.getByRole("dialog", { name: id + " 库存" });
  await expect(form.getByRole("spinbutton")).toHaveCount(4);
  return form;
}

async function count(page: Page, id: string, date: string, time: string, balance: string) {
  const form = await openAccount(page, id);
  await form.getByLabel("盘点日期").fill(date);
  await form.getByLabel("盘点时间").fill(time);
  await form.getByLabel(id + " 银子（万）").fill(balance);
  await form.getByRole("button", { name: "保存 " + id + " 库存" }).click();
  await expect(form).toHaveCount(0);
}

test("同日独立盘点，补记及更正不触碰其他账号，刷新与历史导出保留各自时间", async ({ page }) => {
  await count(page, "FC", yesterday, "07:08:09", "100");
  await count(page, "LG2", today, "11:21:32", "80");
  const fc = await openAccount(page, "FC");
  await expect(fc.getByLabel("盘点时间")).toHaveValue("");
  await expect(fc.getByLabel("FC 银子（万）")).toHaveValue("100");
  await fc.getByLabel("盘点时间").fill("08:10:20");
  await fc.getByLabel("FC 银子（万）").fill("106");
  await fc.getByRole("button", { name: "保存 FC 库存" }).click();
  await expect(fc).toHaveCount(0);
  await page.reload();
  const lg = await openAccount(page, "LG2");
  await expect(lg.getByLabel("盘点时间")).toHaveValue("11:21:32");
  await expect(lg.getByLabel("LG2 银子（万）")).toHaveValue("80");
  await lg.getByLabel("LG2 普通蛋").fill("37");
  await lg.getByRole("button", { name: "保存 LG2 库存" }).click();
  await expect(lg).toHaveCount(0);
  await page.goto("/#/ledger");
  await page.getByRole("button", { name: "历史库存", exact: true }).click();
  const days = page.locator("details.observation");
  await expect(days).toHaveCount(2);
  await days.first().locator("summary").click();
  await expect(days.first().locator("tbody tr")).toHaveCount(2);
  await expect(days.first().getByRole("button", { name: "修改 FC 盘点" })).toContainText("08:10:20");
  await expect(days.first().getByRole("button", { name: "修改 LG2 盘点" })).toContainText("11:21:32");
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "导出 CSV" }).click();
  const csv = await readFile(await (await downloaded).path(), "utf8");
  expect(csv).toContain('"08:10:20","FC",106');
  expect(csv).toContain('"11:21:32","LG2",80,37');
  expect(csv).toContain('"07:08:09","FC",100');
  expect(csv).not.toContain('"PT"');
  await page.getByLabel("收支账号").selectOption("LG2");
  await expect(days).toHaveCount(1);
  await page.getByLabel("收支账号").selectOption("PT");
  await expect(days).toHaveCount(0);
});

test("批量盘点分开填时间，未勾选的账号不会产生记录或被覆盖", async ({ page }) => {
  await page.getByRole("button", { name: "记录今日库存" }).click();
  const batch = page.getByRole("dialog", { name: "五号库存" });
  await batch.getByRole("button", { name: "分别设置时间" }).click();
  for (const id of ["PT", "LG1", "MYT"]) await batch.getByLabel("盘点 " + id, { exact: true }).uncheck();
  await batch.getByLabel("FC 盘点时间").fill("08:00:01");
  await batch.getByLabel("LG2 盘点时间").fill("10:10:02");
  await batch.getByLabel("FC 普通蛋").fill("17");
  await batch.getByLabel("LG2 普通蛋").fill("26");
  await batch.getByRole("button", { name: "保存所选库存" }).click();
  await expect(batch).toHaveCount(0);
  await page.getByRole("button", { name: "更新今日库存" }).click();
  await expect(batch.getByLabel("盘点 PT", { exact: true })).not.toBeChecked();
  await expect(batch.getByLabel("PT 普通蛋")).toBeDisabled();
  await batch.getByLabel("盘点 LG2", { exact: true }).uncheck();
  await batch.getByLabel("FC 盘点时间").fill("09:00:01");
  await batch.getByRole("button", { name: "保存 FC 库存" }).click();
  await expect(batch).toHaveCount(0);
  await page.reload();
  const lg = await openAccount(page, "LG2");
  await expect(lg.getByLabel("盘点时间")).toHaveValue("10:10:02");
  await expect(lg.getByLabel("LG2 普通蛋")).toHaveValue("26");
  await lg.getByRole("button", { name: "取消" }).click();
  const fc = await openAccount(page, "FC");
  await expect(fc.getByLabel("盘点时间")).toHaveValue("09:00:01");
  await expect(fc.getByLabel("FC 普通蛋")).toHaveValue("17");
});
