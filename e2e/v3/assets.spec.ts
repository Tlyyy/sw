import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/#/assets");
  await expect(page.getByRole("heading", { name: "资产档案", exact: true })).toBeVisible();
});

test("同账号同名宠物分开维护，成长历史和原始属性可追溯", async ({ page }) => {
  await page.getByLabel("筛选账号").selectOption("LG2");
  await page.getByLabel("搜索档案").fill("雷司");
  const pets = page.getByRole("button", { name: /^查看 LG2 · 雷司/ });
  await expect(pets).toHaveCount(2);
  await pets.first().click();
  const detail = page.getByRole("dialog", { name: "LG2 · 雷司 · 编号 03" });
  await detail.getByRole("button", { name: "编辑档案" }).click();
  await detail.getByLabel("等级", { exact: true }).fill("146");
  await detail.getByLabel("成长备注").fill("核对升级记录");
  await detail.getByRole("button", { name: "保存档案" }).click();
  await expect(detail).toContainText("核对升级记录");
  await expect(detail).toContainText("145 → 146");
  await detail.getByText(/查看原始属性/).click();
  await expect(detail.locator("details").getByText("145", { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "关闭" }).click();
  await pets.last().click();
  const other = page.getByRole("dialog", { name: "LG2 · 雷司 · 编号 09" });
  await expect(other.getByText("145", { exact: true })).toBeVisible();
  await other.getByRole("button", { name: /同名对比/ }).click();
  const comparison = page.getByRole("dialog", { name: "资产对比" });
  await comparison.getByLabel("仅看不同项").check();
  await expect(comparison.getByRole("row", { name: /等级/ })).toContainText("146");
  await comparison.getByRole("button", { name: "生成分享文案" }).click();
  await expect(comparison.getByLabel("分享文案")).toHaveValue(/LG2 · 雷司 · 编号 03\n等级 146/);
});

test("更新装备宝石进度，保留两批原图与原来的进度", async ({ page }) => {
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await page.getByLabel("搜索档案").fill("FC 神秘石");
  await page.getByRole("button", { name: "查看 FC · 噬渊 · 武器" }).click();
  const detail = page.getByRole("dialog", { name: "FC · 噬渊 · 武器" });
  await expect(detail).toContainText("61 / 256");
  await detail.getByRole("button", { name: "编辑档案" }).click();
  await detail.getByLabel(/镶嵌进度/).fill("82");
  await detail.getByRole("button", { name: "保存档案" }).click();
  await expect(detail).toContainText("61 / 256 → 82 / 256");
  await expect(detail.getByRole("link")).toHaveCount(2);
  await expect(detail.getByRole("link").first()).toContainText("61 / 256");
  await expect(detail.getByRole("link").last()).toContainText("50 / 256");
  await detail.getByRole("button", { name: "详情", exact: true }).click();
  await expect(detail).toContainText("82 / 256");
  await page.reload();
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await page.getByRole("button", { name: "查看 FC · 噬渊 · 武器" }).click();
  await expect(detail).toContainText("82 / 256");
});

test("按技能定位宠物，按日期核对装备截图", async ({ page }) => {
  await page.getByLabel("筛选账号").selectOption("FC");
  await page.getByRole("button", { name: "技能", exact: true }).click();
  await page.getByLabel("搜索档案").fill("高级法术暴击");
  await page.getByRole("button", { name: /高级法术暴击/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /FC · 祸斗/ })
    .click();
  const detail = page.getByRole("dialog", { name: /FC · 祸斗/ });
  await expect(detail).toContainText("高级法术暴击");
  await detail.getByRole("button", { name: "关闭" }).click();
  await page.getByRole("button", { name: "原图", exact: true }).click();
  await page.getByLabel("搜索档案").fill("武器 2026-07-13");
  await page.getByRole("button", { name: /FC · 噬渊 · 武器/ }).click();
  const preview = page.getByRole("dialog", { name: "FC · 噬渊 · 武器" });
  await expect(preview.getByRole("link")).toHaveAttribute("href", /ScreenShot_2026-07-13_110034_308\.png/);
  const screenshot = preview.getByRole("img", { name: "ScreenShot_2026-07-13_110034_308.png", exact: true });
  await expect.poll(() => screenshot.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  await preview.getByRole("button", { name: "查看档案" }).click();
  await expect(preview).toContainText("装备属性");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
  ).toBe(true);
});
