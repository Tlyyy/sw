import { seedBook } from "./seed";
import { accountIds, type InventorySnapshot } from "../../src/domain/types";
import { test, expect } from "@playwright/test";

test("首页可切换库存与档案、按两次盘点间隔核算并键盘检索同名宠物", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T02:00:00Z") });
  await page.goto("/#/");
  const ids = accountIds;
  const snapshots = ["2026-07-21", "2026-12-18"].map((date, i) => ({
    effectiveDate: date,
    recordedAt: date + "T04:00:00Z",
    accounts: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          silverWan: i ? 102 : 100,
          regularEggs: 2,
          dedicatedEggs: 3,
          innerShardCount: 4,
        },
      ]),
    ) as InventorySnapshot["accounts"],
  }));
  await seedBook(page, { snapshots });
  const box = page.getByLabel("五号合计");
  await expect(box).toContainText("510");
  await expect(box).toContainText("7/21 至 12/18");
  await expect(box).toContainText("+10");
  await expect(box).not.toContainText("今日所得");
  const trend = page.locator(".trend-chart");
  await expect(trend).toContainText("12/12 至 12/18 暂无单日数据");
  await expect(trend.locator("h2")).toHaveText("收支趋势");
  await page.getByRole("button", { name: "档案", exact: true }).click();
  await expect(page.getByRole("heading", { name: "五号档案" })).toBeVisible();
  await page.getByRole("button", { name: "库存", exact: true }).click();
  await expect(page.getByRole("heading", { name: "账号概况" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const date = page.getByLabel("查看盘点日期");
  await date.selectOption("2026-07-21");
  await expect(box.locator("tfoot .balance")).toHaveText("500");
  await expect(box.locator("tfoot .income")).toHaveText("—");
  await page.getByRole("button", { name: "回到最近" }).click();
  await expect(box.locator("tfoot .balance")).toHaveText("510");
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("查找账号、宠物、技能或装备");
  await expect(input).toBeFocused();
  await input.fill("FC 神兽青蛇");
  await expect(page.locator(".results button")).toHaveCount(2);
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("神兽青蛇");
});
test("档案数量可直接进入对应分类", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "档案", exact: true }).click();
  await page.locator(".archive .supplies button").filter({ hasText: "装备" }).click();
  await expect(page.getByRole("heading", { name: "资产档案" })).toBeVisible();
  await expect(page.locator(".archive")).toContainText("太阳石");
});

test("表格切换账号后，记账、养成和装备都指向当前角色", async ({ page }) => {
  await page.goto("/#/");
  const home = page.getByRole("navigation").getByText("总览", { exact: true });
  await expect(page.locator("img")).toHaveCount(0);
  await expect(page.getByRole("table").first().locator("tbody tr")).toHaveCount(5);
  await page.getByRole("button", { name: "LG2 详情", exact: true }).click();
  const role = page.getByRole("region", { name: "账号档案" });
  const selected = role.getByRole("button", { name: "切换到 LG2" });
  await selected.click();
  await role.getByRole("button", { name: "小马", exact: true }).click();
  await expect(role.locator(".feature")).toContainText("神兽龙马");
  await expect(role.locator("img")).toHaveCount(0);
  await expect(role.locator(".equipment button")).toHaveCount(6);
  await expect(role.getByRole("button", { name: /^鞋子 .* 装备档案/ })).toBeVisible();
  await page.getByRole("button", { name: "记一笔" }).click();
  await expect(page.getByLabel("所属账号")).toHaveValue("LG2");
  await page.getByRole("button", { name: "取消" }).click();
  await role.getByRole("button", { name: /去养成|查看养成/ }).click();
  await expect(
    page.getByRole("group", { name: "查看账号" }).getByRole("button", { name: "LG2" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("table", { name: "神兽毕业明细" }).getByRole("button", { name: /^神兽龙马 / }),
  ).toHaveAttribute("aria-pressed", "true");
  await home.click();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(role.locator(".feature")).toContainText("神兽龙马");
  await role.getByRole("button", { name: /^武器 / }).click();
  await expect(page.getByRole("dialog", { name: /LG2 · .* · 武器/ })).toBeVisible();
});

test("从单号库存查看各号物品，按数量排序后仍能进入正确档案", async ({ page }) => {
  await page.goto("/#/");
  await expect(page.getByRole("button", { name: /导入.*账本/ })).toHaveCount(1);
  await expect(page.locator(".sheet .note")).toHaveCount(0);
  await page.getByRole("button", { name: "记录今日库存" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator(".hint")).toHaveCount(0);
  await sheet.getByLabel("PT 普通蛋", { exact: true }).fill("51");
  await sheet.getByLabel("FC 专用蛋", { exact: true }).fill("8");
  await sheet.getByRole("button", { name: "保存五号库存" }).click();
  const stock = page.getByRole("region", { name: "单号库存" });
  await expect(stock.getByRole("button", { name: /专用蛋.*8/ })).toBeVisible();
  await stock.getByRole("button", { name: "查看 PT 库存" }).click();
  await expect(stock.getByRole("button", { name: /专用蛋.*0/ })).toBeVisible();
  await stock.getByRole("button", { name: /普通蛋.*51/ }).click();
  const table = page.getByRole("table", { name: "五号库存与区间收支" });
  await table.getByRole("button", { name: "普通蛋", exact: true }).click();
  await expect(table.locator("tbody tr").first()).toContainText("PT");
  await table.getByRole("button", { name: "PT 详情" }).click();
  await expect(page.getByRole("button", { name: "切换到 PT" })).toHaveAttribute("aria-pressed", "true");
  await stock.getByRole("button", { name: /银子余额/ }).click();
  await expect(table.getByRole("columnheader", { name: "所得" })).toBeVisible();
  await page.reload();
  await stock.getByRole("button", { name: "查看 PT 库存" }).click();
  await expect(stock.getByRole("button", { name: /普通蛋.*51/ })).toBeVisible();
});

test("单号库存按各自盘点时刻回看，区分零和缺项，记账与刷新都选对账号", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-22T04:00:00Z"));
  await page.goto("/#/");
  const previous = "2026-12-21T00:15:10.000Z";
  const pt = "2026-12-22T02:05:09.000Z";
  const myt = "2026-12-22T03:18:26.000Z";
  await seedBook(page, {
    ui: { recentAccount: "FC" },
    snapshots: [
      {
        effectiveDate: "2026-12-21",
        recordedAt: previous,
        accountTimes: { PT: previous },
        accounts: { PT: { silverWan: 270, regularEggs: 51, dedicatedEggs: 6, innerShardCount: 1 } },
      },
      {
        effectiveDate: "2026-12-22",
        recordedAt: myt,
        accountTimes: { PT: pt, MYT: myt },
        accounts: {
          PT: { silverWan: 199, regularEggs: 0, dedicatedEggs: 21, innerShardCount: null },
          MYT: { silverWan: 76, regularEggs: 9, dedicatedEggs: 3, innerShardCount: 8 },
        },
      },
    ],
  });
  const stock = page.getByRole("region", { name: "单号库存" });
  const picker = stock.getByRole("group", { name: "选择库存账号" });
  const account = (id: string) => picker.getByRole("button", { name: "查看 " + id + " 库存" });
  const amounts = stock.getByRole("button", { name: /银子余额|普通蛋|专用蛋|内丹碎片/ }).locator("b");
  const time = stock.locator("time[datetime]");
  await expect(picker.getByRole("button")).toHaveCount(5);
  // FC has no observation. The newest observation belongs to MYT, even though PT is listed first.
  await expect(account("MYT")).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveAttribute("datetime", myt);
  await expect(amounts).toHaveText(["76", "9", "3", "8"]);
  await account("PT").click();
  await expect(account("MYT")).toHaveAttribute("aria-pressed", "false");
  await expect(account("PT")).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveAttribute("datetime", pt);
  await expect(amounts).toHaveText(["199", "0", "21", "—"]);

  await page.getByLabel("查看盘点日期").selectOption("2026-12-21");
  await expect(account("PT")).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveAttribute("datetime", previous);
  await expect(amounts).toHaveText(["270", "51", "6", "1"]);
  await account("MYT").click();
  await expect(amounts).toHaveText(["—", "—", "—", "—"]);
  await expect(time).toHaveCount(0);
  await page.getByRole("button", { name: "回到最近" }).click();
  await expect(time).toHaveAttribute("datetime", myt);
  await expect(amounts).toHaveText(["76", "9", "3", "8"]);

  await account("PT").click();
  await page.getByRole("button", { name: "记一笔", exact: true }).click();
  const movement = page.getByRole("dialog", { name: "记一笔" });
  await expect(movement.getByLabel("所属账号")).toHaveValue("PT");
  await movement.getByLabel("银子（万）").fill("1");
  await movement.getByRole("button", { name: "保存支出" }).click();
  await expect(movement).toBeHidden();
  await account("MYT").click();
  await page.reload();
  await expect(account("PT")).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveAttribute("datetime", pt);
  await expect(amounts).toHaveText(["199", "0", "21", "—"]);
});

test("异常输入显示在对话框内，确认后可创建流水", async ({ page }) => {
  await page.goto("/#/");
  await page.getByRole("button", { name: "记一笔", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: "保存支出" }).click();
  await expect(form.getByRole("alert")).toContainText("至少填写一种资源");
  await form.getByLabel("银子（万）", { exact: true }).fill("1.25");
  await form.getByRole("button", { name: "保存支出" }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole("link", { name: "收支明细" }).click();
  await page.getByRole("button", { name: "流水明细", exact: true }).click();
  await expect(page.locator(".movement")).toContainText("1.25 万银子");
});

test("切换深浅外观时不刷新、不丢失正在编辑的库存", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/#/");
  await page.getByRole("button", { name: "记录今日库存" }).click();
  const amount = page.getByLabel("FC 银子（万）", { exact: true });
  await amount.fill("36.2");
  const form = page.getByRole("dialog");
  const light = await form.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(form).not.toHaveCSS("background-color", light);
  await expect(amount).toHaveValue("36.2");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(form).toHaveCSS("background-color", light);
  await expect(amount).toHaveValue("36.2");
});
