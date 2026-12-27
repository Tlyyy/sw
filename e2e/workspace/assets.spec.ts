import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/#/assets");
  await expect(page.getByRole("heading", { name: "资产档案", exact: true })).toBeVisible();
});

test("跨账号筛选和对比，清空选择后可按属性排序", async ({ page }) => {
  const compare = page.getByRole("button", { name: /开始对比/ });
  await expect(compare).toBeDisabled();
  for (const account of ["FC", "LG2"]) {
    await page.getByLabel("筛选账号").selectOption(account);
    await page
      .getByRole("checkbox", { name: new RegExp("^对比 " + account) })
      .first()
      .check();
  }
  await expect(compare).toContainText("2");
  await compare.click();
  const dialog = page.getByRole("dialog", { name: "资产对比" });
  await expect(dialog).toContainText("FC");
  await expect(dialog).toContainText("LG2");
  await dialog.getByRole("button", { name: "关闭" }).click();
  await page.getByRole("button", { name: "清空选择" }).click();
  await expect(compare).toBeDisabled();
  await page.getByLabel("排序或筛选").selectOption("攻击");
  const table = page.getByRole("table", { name: "宠物记录" });
  await expect(table.getByRole("columnheader", { name: "攻击" })).toHaveAttribute("aria-sort", "descending");
  await page.getByLabel("搜索档案").fill("不存在的宠物");
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(page.getByLabel("筛选账号")).toHaveValue("");
  await expect(page.getByLabel("排序或筛选")).toHaveValue("");
  await expect(page.getByLabel("搜索档案")).toHaveValue("");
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
  await expect
    .poll(() => screenshot.evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBeGreaterThan(0);
  await preview.getByRole("button", { name: "查看档案" }).click();
  await expect(preview).toContainText("装备属性");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
  ).toBe(true);
});

test("按账号批量更正宝石，刷新后仅保留已保存的修改且不记流水", async ({ page }) => {
  const open = page.getByRole("button", { name: "批量改宝石" });
  const dialog = page.getByRole("dialog", { name: "批量改宝石" });
  const accounts = dialog.getByRole("group", { name: "选择账号" });
  const select = async (name: string) => {
    const button = accounts.getByRole("button", { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  };
  const weapon = dialog.getByLabel("武器 镶嵌进度", { exact: true });
  const armor = dialog.getByLabel("衣服 镶嵌进度", { exact: true });
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await open.click();
  await select("LG1");
  const original = [await weapon.inputValue(), await armor.inputValue()];
  await select("FC");
  await weapon.fill("82");
  await armor.fill("137");
  await dialog.getByRole("button", { name: "保存修改" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await open.click();
  await select("FC");
  await expect(weapon).toHaveValue("82");
  await expect(armor).toHaveValue("137");
  await select("LG1");
  await expect(weapon).toHaveValue(original[0]);
  await expect(armor).toHaveValue(original[1]);
  await weapon.fill("17");
  page.once("dialog", (prompt) => prompt.accept());
  await dialog.getByRole("button", { name: "取消" }).click();
  await open.click();
  await select("LG1");
  await expect(weapon).toHaveValue(original[0]);
  await dialog.getByRole("button", { name: "取消" }).click();
  await page.goto("/#/ledger?view=entries");
  await expect(page.getByRole("heading", { name: "暂无流水记录" })).toBeVisible();
});

test("LG1 改段即显示两列属性，保存并刷新仍保留易成长和手填值", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "批量改宝石" });
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  async function open() {
    await page.getByRole("button", { name: "装备", exact: true }).click();
    await page.getByRole("button", { name: "批量改宝石" }).click();
    await dialog.getByRole("button", { name: "LG1", exact: true }).click();
  }
  const rows = [
    ["武器", "10", "攻击+80", "攻击+4"],
    ["衣服", "11★★", "灵力+82", "灵力+4"],
    ["头盔", "10★★", "防御+126", "防御+6"],
    ["腰带", "11★★", "速度+110", "速度+5"],
  ];
  await open();
  for (const [slot, level, effect, gain] of rows) {
    await field(slot + " 当前段位").selectOption(level);
    await expect(field(slot + " 当前效果")).toHaveValue(effect);
    await expect(field(slot + " 下次提升")).toHaveValue(gain);
  }
  await field("头盔 镶嵌进度").fill("6");
  await field("鞋子 当前效果").fill("手动校正");
  await dialog.getByRole("button", { name: "保存修改" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await open();
  for (const [slot, , effect, gain] of rows) {
    await expect(field(slot + " 当前效果")).toHaveValue(effect);
    await expect(field(slot + " 下次提升")).toHaveValue(gain);
  }
  await expect(field("头盔 镶嵌进度")).toHaveValue("6");
  await expect(field("鞋子 当前效果")).toHaveValue("手动校正");
});

test("单件装备切换宝石或易成长时重算属性，改特效不影响进度", async ({ page }) => {
  await page.getByRole("button", { name: "装备", exact: true }).click();
  await page.getByRole("button", { name: "查看 FC · 噬渊 · 武器" }).click();
  const dialog = page.getByRole("dialog", { name: "FC · 噬渊 · 武器" });
  await dialog.getByRole("button", { name: "编辑档案" }).click();
  await dialog.getByRole("combobox", { name: "宝石", exact: true }).selectOption("太阳石");
  await dialog.getByRole("combobox", { name: "当前段位" }).selectOption("10");
  await expect(dialog.getByLabel("当前效果")).toHaveValue("攻击+80");
  const count = dialog.getByLabel(/镶嵌进度/);
  await count.fill("43");
  await dialog.getByLabel(/特技与特效/).fill("清心术、易成长");
  await expect(dialog.getByLabel("当前效果")).toHaveValue("攻击+96");
  await expect(dialog.getByLabel("下次提升")).toHaveValue("攻击+4");
  await expect(count).toHaveValue("43");
  await dialog.getByRole("button", { name: "保存档案" }).click();
  await expect(dialog).toContainText("攻击+96");
});
