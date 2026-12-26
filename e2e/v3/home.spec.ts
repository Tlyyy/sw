import { test, expect } from "@playwright/test";

test("首页可切换库存与档案、按两次盘点间隔核算并键盘检索同名宠物", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T02:00:00Z") });
  await page.addInitScript(() => {
    const ids = ["FC", "LG1", "PT", "LG2", "MYT"];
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
      ),
    }));
    localStorage.setItem("sw.app.inventory.v2", JSON.stringify({ version: 2, snapshots }));
  });
  await page.goto("/#/");
  await page.getByRole("button", { name: "预览旧版记录" }).click();
  await page.getByRole("button", { name: "导入并保留原版本" }).click();
  const box = page.getByLabel("五号合计");
  await expect(box).toContainText("510");
  await expect(box).toContainText("上次区间所得");
  await expect(box).toContainText("+10");
  await expect(box).not.toContainText("今日所得");
  await expect(page.getByText(/截至 12\/18/).first()).toBeVisible();
  await page.getByRole("button", { name: "档案", exact: true }).click();
  await expect(page.getByRole("heading", { name: "五号档案" })).toBeVisible();
  await page.getByRole("button", { name: "库存", exact: true }).click();
  await expect(page.getByRole("heading", { name: "账号概况" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
  await page.locator(".initial .supplies button").filter({ hasText: "装备" }).click();
  await expect(page.getByRole("heading", { name: "资产档案" })).toBeVisible();
  await expect(page.locator(".archive")).toContainText("太阳石");
});

test("角色窗口切换账号后，记账、养成和装备都指向当前角色", async ({ page }) => {
  await page.goto("/#/");
  const home = page.getByRole("navigation").getByText("首页", { exact: true });
  const role = page.getByRole("region", { name: "角色窗口" });
  const selected = role.getByRole("button", { name: "切换到 LG2" });
  await selected.click();
  await role.getByRole("button", { name: "小马", exact: true }).click();
  await expect(role.locator(".feature")).toContainText("神兽龙马");
  await expect(role.locator(".pet-skills .skill")).toHaveCount(12);
  const gearSlots = role.getByRole("button", { name: /^切换至/ });
  await expect(gearSlots).toHaveCount(6);
  const switchGear = role.getByRole("button", { name: "切换至鞋子" });
  await switchGear.click();
  await expect(switchGear).toHaveAttribute("aria-current", "true");
  await expect(role.getByRole("button", { name: /^鞋子 .* 装备档案/ })).toBeVisible();
  await role.getByRole("button", { name: "切换至武器" }).click();
  const petImage = role.locator(".character .source-panel img");
  const panelUrl = await petImage.getAttribute("src");
  await role.getByRole("button", { name: "查看宠物详情" }).click();
  await expect(petImage).not.toHaveAttribute("src", panelUrl!);
  await role.getByRole("button", { name: "返回宠物面板" }).click();
  await expect(petImage).toHaveAttribute("src", panelUrl!);
  await page.getByRole("button", { name: "记一笔" }).click();
  await expect(page.getByLabel("所属账号")).toHaveValue("LG2");
  await page.getByRole("button", { name: "取消" }).click();
  await role.getByRole("button", { name: /去养成|查看养成/ }).click();
  await expect(
    page.getByRole("group", { name: "查看账号" }).getByRole("button", { name: "LG2" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("group", { name: "选择神兽" }).getByRole("button", { name: /神兽龙马/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await home.click();
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect(role.locator(".feature")).toContainText("神兽龙马");
  await role.getByRole("button", { name: /^武器 / }).click();
  await expect(page.getByRole("dialog", { name: /LG2 · .* · 武器/ })).toBeVisible();
});
