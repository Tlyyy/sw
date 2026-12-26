import { expect, test } from "@playwright/test";
import path from "node:path";

test.beforeEach(async ({ page }) => {
  await page.goto("/#/goals");
  await expect(page.getByRole("heading", { name: "养成计划", exact: true })).toBeVisible();
});

test("本地识别六项行情，确认人工修正后保存，刷新后可追溯", async ({ page }) => {
  const market = page.getByRole("dialog", { name: "宝石行情" });
  const prices = market.getByRole("spinbutton");
  const external: string[] = [];
  page.on("request", (request) => {
    if (/^https?:\/\/(?!127\.0\.0\.1|localhost)/.test(request.url())) external.push(request.url());
  });
  await page.getByRole("button", { name: "宝石行情" }).click();
  await market
    .locator('input[type="file"]')
    .setInputFiles(path.resolve("e2e/fixtures/gem-market-real-228x251.png"));
  await expect(market.getByText(/对照截图核对六项价格/)).toBeVisible({ timeout: 20_000 });
  await expect(prices).toHaveCount(6);
  expect(await prices.evaluateAll((fields) => fields.map((el) => Number((el as HTMLInputElement).value)))).toEqual(
    [822, 875, 1264, 1224, 318, 264],
  );
  await prices.first().fill("823");
  await market.getByRole("button", { name: "确认并应用六项价格" }).click();
  await expect(market).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "宝石行情" }).click();
  await expect(prices.first()).toHaveValue("823");
  await market.getByText(/行情记录 · 1 次/).click();
  await expect(market.getByText(/太阳石 823/)).toBeVisible();
  expect(external).toEqual([]);
});

test("神兽与宝石进度只按实付入账，同时更新资产成长历史", async ({ page }) => {
  await page.getByRole("button", { name: "录入库存" }).first().click();
  const stock = page.getByRole("dialog", { name: "五号库存" });
  await stock.getByLabel("FC 银子（万）").fill("1000");
  await stock.getByLabel("FC 专用蛋").fill("10");
  await stock.getByRole("button", { name: "保存五号库存" }).click();
  await expect(stock).toHaveCount(0);
  const skin = page.getByRole("button", { name: /记录 .*皮肤 #13/ });
  await skin.click();
  const beast = page.getByRole("dialog", { name: "记录神兽养成" });
  await expect(beast.getByLabel("用掉专用蛋")).toHaveValue("10");
  await expect(beast.getByLabel(/实际补购/)).toHaveValue("");
  await beast.getByLabel(/实际补购/).fill("152.5");
  await beast.getByRole("button", { name: "确认记录" }).click();
  await expect(beast).toHaveCount(0);
  await expect(skin).toHaveCount(0);
  await expect(page.getByText(/可用 847.5 万银子/)).toBeVisible();

  await page.getByRole("button", { name: /宝石 13 段/ }).click();
  await page.getByRole("button", { name: "记录武器镶嵌" }).click();
  const gem = page.getByRole("dialog", { name: "记录宝石镶嵌" });
  await gem.getByLabel(/本次镶嵌/).fill("5");
  await gem.getByLabel(/实际支出/).fill("1.25");
  await gem.getByRole("button", { name: "确认记录" }).click();
  await expect(gem).toHaveCount(0);
  await expect(page.getByText(/FC 操作记录 · 2 笔/)).toBeVisible();

  await page.goto("/#/ledger");
  await page.getByRole("button", { name: "流水明细" }).click();
  const entries = page.locator(".movement");
  await expect(entries).toHaveCount(2);
  await expect(entries.filter({ hasText: "皮肤" })).toContainText("152.5 万银子");
  await expect(entries.filter({ hasText: "皮肤" })).toContainText("专用蛋 10 个");
  await expect(entries.filter({ hasText: "神秘石" })).toContainText("1.25 万银子");

  await page.goto("/#/assets");
  await page.getByRole("button", { name: "查看 FC · 神兽青蛇 · 1蛇" }).click();
  const detail = page.getByRole("dialog");
  await detail.getByRole("button", { name: "成长历史" }).click();
  await expect(detail.getByText(/关联流水.*152.5/)).toBeVisible();
  await detail.getByRole("button", { name: "关闭" }).click();
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await page.getByRole("button", { name: "查看 FC · 噬渊 · 武器" }).click();
  await detail.getByRole("button", { name: "成长历史" }).click();
  await expect(detail.getByText(/关联流水.*1.25/)).toBeVisible();
  await expect(detail.getByText(/66 \/ 256/)).toBeVisible();
});
