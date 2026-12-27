import { expect, test } from "@playwright/test";
import path from "node:path";
import { seedBook } from "./seed";

test.beforeEach(async ({ page }) => {
  await page.goto("/#/goals");
  await expect(page.getByRole("heading", { name: "养成计划", exact: true })).toBeVisible();
});

test("账号深链接、试算与保存预算相互独立", async ({ page }) => {
  await page.goto("/#/goals?view=gem%7CPT");
  const accounts = page.getByRole("group", { name: "查看账号" });
  await expect(accounts.getByRole("button", { name: "PT" })).toHaveAttribute("aria-pressed", "true");
  const targets = page.getByRole("group", { name: "选择养成目标" });
  await targets.getByRole("button", { name: "宝石 14 段" }).click();
  await expect(page.getByText("PT · 14 段试算")).toBeVisible();
  await page.getByRole("button", { name: "目标与预算" }).click();
  const budget = page.getByRole("dialog", { name: "目标与预算" });
  const level = budget.getByLabel("宝石目标段位");
  await expect(level).toHaveValue("13");
  await level.selectOption("12★★");
  await budget.getByRole("button", { name: "手动预算" }).click();
  await budget.getByLabel("每号周预算").fill("99.25");
  await budget.getByRole("button", { name: "保存预算" }).click();
  await expect(budget).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("PT · 12 段★★目标")).toBeVisible();
  await expect(accounts.getByRole("button", { name: "PT" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/操作记录/)).toHaveCount(0);
  await page.getByRole("button", { name: "目标与预算" }).click();
  await expect(budget.getByLabel("每号周预算")).toHaveValue("99.25");
  await budget.getByRole("button", { name: "取消" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
  expect(
    await prices.evaluateAll((fields) => fields.map((el) => Number((el as HTMLInputElement).value))),
  ).toEqual([822, 875, 1264, 1224, 318, 264]);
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
  const stock = page.getByRole("dialog", { name: "FC 库存" });
  await stock.getByLabel("FC 银子（万）").fill("1000");
  await stock.getByLabel("FC 专用蛋").fill("10");
  await stock.getByRole("button", { name: "保存 FC 库存" }).click();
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

test("FC 小马只差皮肤，六项已完成与补购缺口按账号显示", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-27T04:00:00Z"));
  const settings = await page.evaluate(async () => {
    const path = "/src/app/model.ts";
    const { blankBook }: typeof import("../../src/app/model") = await import(path);
    return blankBook().settings;
  });
  settings.overrides["FC:snake1:skin"] = { done: true };
  for (const step of ["book", "innerDan", "ornament", "advance1", "advance2", "strengthen"]) {
    settings.overrides["FC:horse:" + step] = { done: true };
  }
  const recordedAt = "2026-12-27T02:00:00Z";
  await seedBook(page, {
    settings,
    snapshots: [
      {
        effectiveDate: "2026-12-27",
        recordedAt,
        accountTimes: { FC: recordedAt },
        accounts: { FC: { silverWan: 195, dedicatedEggs: 0, regularEggs: 0, innerShardCount: 0 } },
      },
    ],
  });

  const horse = page
    .getByRole("table", { name: "神兽毕业明细" })
    .getByRole("row")
    .filter({ hasText: "神兽龙马" });
  await horse.getByRole("button", { name: /^神兽龙马 .*#21$/ }).click();
  await expect(horse.getByText("已打书", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(horse.getByText(/6\s*\/\s*7/)).toBeVisible();
  const pending = page.getByRole("table", { name: "待办明细" });
  await expect(pending.locator("tbody tr")).toHaveCount(1);
  await expect(pending.getByRole("cell", { name: "皮肤", exact: true })).toBeVisible();
  const completed = page.locator(".beast-grid .complete");
  await expect(completed).toContainText("已完成 6 项");
  for (const label of ["打书", "换神兽内丹", "饰品", "进阶1", "进阶2", "马强化"]) {
    await expect(completed).toContainText(label);
  }
  await expect(completed).not.toContainText("皮肤");

  const summary = page.getByRole("region", { name: "账号养成明细" });
  await expect(summary).toContainText(/可用\s*195\s*万/);
  await expect(summary).toContainText(/补购\s*40\s*个蛋/);
  await expect(summary).toContainText(/约\s*220\s*万/);
  await expect(summary).toContainText(/还差\s*25\s*万/);
  for (const account of ["LG2", "LG1", "PT", "MYT"]) {
    await page.getByRole("group", { name: "查看账号" }).getByRole("button", { name: account }).click();
    await expect(horse.getByText("待打书", { exact: true }).filter({ visible: true })).toBeVisible();
  }
});

test("切换半年、一年和自选日期时逐件预测，表格能并排对照两个期限", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-27T06:00:00Z"));
  await page.goto("/#/assets");
  await page.reload();
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await page.getByRole("button", { name: "批量改宝石" }).click();
  const editor = page.getByRole("dialog", { name: "批量改宝石" });
  await editor.getByRole("button", { name: "FC", exact: true }).click();
  await editor.getByLabel("武器 镶嵌进度", { exact: true }).fill("125");
  await editor.getByRole("button", { name: "保存修改" }).click();
  await expect(editor).toBeHidden();
  await page.goto("/#/goals?view=gem-trend%7CFC");
  const trend = page.getByRole("dialog", { name: "宝石趋势" });
  const choose = (name: string) => trend.getByRole("button", { name, exact: true }).click();
  const date = trend.getByLabel("自选预测日期");
  const forecast = trend.getByRole("button", { name: "查看神秘石" }).locator(".prediction");
  await expect(date).toHaveValue("2027-06-27");
  await expect(forecast).toHaveText("9 段★★");
  await choose("1 年");
  await expect(date).toHaveValue("2027-12-27");
  await expect(forecast).toHaveText("10 段");
  await choose("按部位");
  await expect(trend.locator("tbody").first().locator(".forecast b")).toHaveText(["9 段★★", "10 段"]);
  await date.fill("2026-12-27");
  await expect(trend.getByRole("alert")).toBeVisible();
  await expect(trend.locator(".forecast")).toHaveCount(0);
  await date.fill("2028-12-27");
  await choose("图表");
  await expect(trend.locator(".history time").last()).toHaveAttribute("datetime", "2028-12-27");
  await choose("30 天");
  await expect(date).toHaveValue("2027-01-26");
  await expect(forecast).toHaveText("9 段★★");
});

test("宝石趋势只分析选中的账号，切换后区间和部位各自独立", async ({ page }) => {
  await page.goto("/#/goals?view=gem-trend%7CMYT");
  const trend = page.getByRole("dialog", { name: "宝石趋势" });
  const account = (name: string) => trend.getByRole("button", { name, exact: true });
  await expect(account("MYT")).toHaveAttribute("aria-pressed", "true");
  await expect(account("图表")).toHaveAttribute("aria-pressed", "true");
  const chart = trend.getByRole("region", { name: "宝石图表" });
  const allocation = chart.getByRole("figure", { name: "镶嵌去向" });
  const bounds = await trend.boundingBox();
  await expect(account("查看黑宝石")).toHaveAttribute("aria-pressed", "true");
  await expect(chart).not.toContainText("累计镶嵌");
  await expect(allocation).toContainText("11 段★★");
  await expect(chart.locator(".levels")).toHaveCount(2);
  await expect(chart.locator(".levels .stage b")).toHaveText(["11 段★★", "11 段★★", "11 段", "11 段★★"]);
  await expect(chart.locator("time")).toHaveCount(2);
  await expect(chart).not.toContainText("未来 30 天");
  await account("查看太阳石").click();
  await expect(allocation).toContainText("太阳石");
  await expect(allocation).toContainText("武器");
  await expect(allocation).toContainText("头盔");
  await account("13 段").click();
  await expect(chart).toContainText("13 段");
  await account("LG1").click();
  await expect(account("查看舍利子")).toHaveAttribute("aria-pressed", "true");
  await expect(allocation).toContainText("衣服");
  await account("MYT").click();
  await account("下一档").click();
  await account("按宝石种类").click();
  expect(await trend.boundingBox()).toEqual(bounds);
  await expect(trend).not.toContainText("净增");
  await expect(account("按宝石种类")).toHaveAttribute("aria-pressed", "true");
  const groups = trend.locator("tbody");
  await expect(groups).toHaveCount(4);
  await expect(groups.first()).toContainText("黑宝石");
  await expect(groups.first().locator(".label")).toHaveText(["腰带", "鞋子"]);
  await expect(groups.first().locator(".current b")).toHaveText(["11 段★★", "11 段★★"]);
  await expect(groups.first().locator(".forecast")).toHaveCount(0);
  await expect(trend.locator("tbody tr")).toHaveCount(6);
  await expect(trend.locator("dd").first()).toContainText("鞋子");
  await expect(trend.locator("dd").last()).toHaveText("—");
  await account("LG1").click();
  await expect(groups.first()).toContainText("舍利子");
  await expect(groups.first().locator(".current b")).toHaveText(["11 段", "11 段"]);
  await account("14 段").click();
  await expect(trend.locator("tbody tr").first()).toContainText("14 段");
  await account("按部位").click();
  expect(await trend.boundingBox()).toEqual(bounds);
  await expect(groups).toHaveCount(6);
  await expect(trend.locator("tbody tr").first()).toContainText("武器");
  await expect(trend.locator("tbody tr").first()).toContainText("14 段");
  await account("关闭").click();
  await page.getByRole("button", { name: "宝石趋势" }).click();
  await expect(account("MYT")).toHaveAttribute("aria-pressed", "true");
  expect(await trend.locator(".body").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});
