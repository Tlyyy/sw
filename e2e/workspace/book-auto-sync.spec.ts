import { expect, test, type Page } from "@playwright/test";
import { unlock, workspace } from "./mock-cloud";

async function record(page: Page, kind: "转账" | "收入", offline = false) {
  await page.getByRole("button", { name: "记一笔", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "记一笔" });
  await dialog.getByRole("button", { name: kind, exact: true }).click();
  await dialog.getByLabel("所属账号").selectOption("PT");
  if (kind === "转账") await dialog.getByLabel("转入账号").selectOption("LG2");
  await dialog.getByLabel("银子（万）").fill(kind === "转账" ? "8.025" : "27");
  await dialog.getByLabel("用途或备注").fill(kind === "转账" ? "转给龙宫" : "活动收益");
  // The form is lazy-loaded. Disconnect after the browser has fetched the module.
  if (offline) await page.context().setOffline(true);
  await dialog.getByRole("button", { name: "保存" + kind }).click();
  await expect(dialog).toHaveCount(0);
}

test("离线转账重启后与另一端收入合并，跨端撤销保留双方记录", async ({ browser, page, context, baseURL }) => {
  const remote = await workspace(page, baseURL!, undefined, "/#/ledger");
  await unlock(page);
  await record(page, "转账", true);
  await expect(page.getByRole("alert")).toContainText("自动重试");
  await page.getByRole("button", { name: "锁定账本" }).click();
  expect(remote.book?.entries).toHaveLength(0);

  const other = await browser.newPage({ baseURL });
  try {
    await workspace(other, baseURL!, remote, "/#/ledger");
    await unlock(other);
    await record(other, "收入");
    await expect.poll(() => remote.book?.entries.map((e) => e.note)).toEqual(["活动收益"]);
    await context.setOffline(false);
    await page.reload();
    await unlock(page);
    await page.getByRole("button", { name: "流水明细", exact: true }).click();
    await expect(page.getByRole("article").filter({ hasText: "活动收益" })).toHaveCount(1);
    await expect.poll(() => remote.book?.entries.length).toBe(3);
    const pair = remote.book!.entries.filter((e) => e.source === "transfer");
    expect(pair).toHaveLength(2);
    expect(pair[0].groupId).toBeTruthy();
    expect(pair[1].groupId).toBe(pair[0].groupId);
    expect(Object.fromEntries(pair.map((e) => [e.accountId, e.legs[0]]))).toMatchObject({
      PT: { kind: "transfer-out", resources: { silverWan: 8.025 } },
      LG2: { kind: "transfer-in", resources: { silverWan: 8.025 } },
    });

    await other.reload();
    await unlock(other);
    await other.getByRole("button", { name: "流水明细", exact: true }).click();
    const rows = other.getByRole("article").filter({ hasText: "转给龙宫" });
    await expect(rows).toHaveCount(2);
    other.once("dialog", (dialog) => dialog.accept());
    await rows.first().getByRole("button", { name: "撤销" }).click();
    await expect.poll(() => remote.book?.entries.filter((e) => e.status === "void")).toHaveLength(2);
    expect(remote.book?.entries.filter((e) => e.status === "confirmed").map((e) => e.note)).toEqual([
      "活动收益",
    ]);
    expect(remote.record.revision).toBe(4);
  } finally {
    await other.close();
  }
});

test("神兽养成与实付流水一并上传，撤销同步还原任务和档案进度", async ({ page, baseURL }) => {
  const remote = await workspace(page, baseURL!, undefined, "/#/goals");
  await unlock(page);
  await page.getByRole("button", { name: /记录 .*皮肤 #13/ }).click();
  const beast = page.getByRole("dialog", { name: "记录神兽养成" });
  await beast.getByLabel(/实际补购/).fill("152.5");
  await beast.getByRole("button", { name: "确认记录" }).click();
  await expect.poll(() => remote.record.revision).toBe(2);
  const [change] = remote.book!.changes;
  expect(change.pet?.beastProgress?.skin).toBe(true);
  expect(remote.book?.settings.overrides[change.taskId!]?.done).toBe(true);
  expect(remote.book?.entries).toMatchObject([
    {
      id: change.entryId,
      taskId: change.taskId,
      source: "beast",
      legs: [{ resources: { silverWan: 152.5 } }],
    },
  ]);
  await page.getByRole("link", { name: "收支明细" }).click();
  await page.getByRole("button", { name: "流水明细", exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("article").getByRole("button", { name: "撤销" }).click();
  await expect.poll(() => remote.record.revision).toBe(3);
  expect(remote.book?.changes).toMatchObject([{ id: change.id, voidedAt: expect.any(String) }]);
  expect(remote.book?.entries).toMatchObject([{ id: change.entryId, status: "void" }]);
  expect(remote.book?.settings.overrides[change.taskId!]?.done).toBe(false);
});

test("离线连续保存预算与行情，联网后一次补传目标、价格与历史", async ({ page, baseURL, context }) => {
  const remote = await workspace(page, baseURL!, undefined, "/#/goals");
  await unlock(page);
  await page.getByRole("button", { name: "目标与预算" }).click();
  const budget = page.getByRole("dialog", { name: "目标与预算" });
  await budget.getByLabel("宝石目标段位").selectOption("12★★");
  await budget.getByLabel(/普通蛋单价/).fill("1.08");
  await budget.getByRole("button", { name: "手动预算" }).click();
  await budget.getByLabel("每号周预算").fill("99.25");
  await context.setOffline(true);
  await budget.getByRole("button", { name: "保存预算" }).click();
  await expect(budget).toHaveCount(0);

  await page.getByRole("button", { name: "宝石行情" }).click();
  const market = page.getByRole("dialog", { name: "宝石行情" });
  await market.getByLabel("太阳石单价").fill("823");
  await market.getByRole("button", { name: "确认并应用六项价格" }).click();
  await expect(market).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("自动重试");
  expect(remote.record.revision).toBe(1);
  await context.setOffline(false);
  await expect.poll(() => remote.record.revision).toBe(2);
  expect(remote.book?.forecast).toBe("manual");
  expect(remote.book?.settings).toMatchObject({
    gemPlan: { targetLevel: "12★★", weeklyIncomeWan: 99.25 },
    settings: { eggPriceWan: 1.08 },
    gemPriceOverrides: { 太阳石: 823 },
    gemPriceHistory: [{ source: "manual", items: expect.arrayContaining([{ name: "太阳石", price: 823 }]) }],
  });
});

test("两端周预算冲突时只核对该字段，保留本机预算及双方各自改动的单价和目标", async ({
  browser,
  page,
  context,
  baseURL,
}) => {
  async function editBudget(device: Page, amount: string) {
    await unlock(device);
    await device.getByRole("button", { name: "目标与预算" }).click();
    const dialog = device.getByRole("dialog", { name: "目标与预算" });
    await dialog.getByRole("button", { name: "手动预算" }).click();
    await dialog.getByLabel("每号周预算").fill(amount);
    return dialog;
  }
  const remote = await workspace(page, baseURL!, undefined, "/#/goals");
  const local = await editBudget(page, "101");
  await local.getByLabel(/普通蛋单价/).fill("1.08");
  await context.setOffline(true);
  await local.getByRole("button", { name: "保存预算" }).click();
  await expect(page.getByRole("alert")).toContainText("自动重试");
  const other = await browser.newPage({ baseURL });
  try {
    await workspace(other, baseURL!, remote, "/#/goals");
    const online = await editBudget(other, "127");
    await online.getByLabel("宝石目标段位").selectOption("12★★");
    await online.getByRole("button", { name: "保存预算" }).click();
    await expect.poll(() => remote.book?.settings.gemPlan.weeklyIncomeWan).toBe(127);
  } finally {
    await other.close();
  }
  await context.setOffline(false);
  await expect(page.getByRole("alert")).toContainText(/每号周预算.*冲突/);
  expect(remote.book?.settings.settings.eggPriceWan).toBe(1.08);
  expect(remote.book?.settings.gemPlan).toEqual({ targetLevel: "12★★", weeklyIncomeWan: 127 });

  await page.reload();
  await unlock(page);
  await page.getByRole("alert").filter({ hasText: /每号周预算.*冲突/ }).click();
  const pending = page.getByRole("dialog").getByText("待同步 1 项", { exact: true });
  await expect(pending).toBeVisible();
  const review = page.getByRole("article", { name: /每号周预算.*冲突/ });
  await expect(review.locator("dd")).toHaveText(["101", "127"]);
  const confirm = review.getByRole("button", { name: "确认选择" });
  await expect(confirm).toBeDisabled();
  await review.getByRole("button", { name: "保留本机" }).click();
  await confirm.click();
  await expect(review).toHaveCount(0);
  await expect(pending).toHaveCount(0);
  expect(remote.book?.settings.gemPlan).toEqual({ targetLevel: "12★★", weeklyIncomeWan: 101 });
  expect(remote.book?.settings.settings.eggPriceWan).toBe(1.08);
  await page.getByRole("button", { name: "完成", exact: true }).click();
  await page.getByRole("button", { name: "目标与预算" }).click();
  await expect(local.getByLabel("宝石目标段位")).toHaveValue("12★★");
  await expect(local.getByLabel("每号周预算")).toHaveValue("101");
});
