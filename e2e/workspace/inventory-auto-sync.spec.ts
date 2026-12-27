import { expect, test, type Page } from "@playwright/test";
import type { AccountId } from "../../src/domain/types";
import { type TestCloud, unlock, workspace } from "./mock-cloud";

const today = "2026-12-22";
const yesterday = "2026-12-21";
const iso = (time: string, date = today) => new Date(date + "T" + time + "+08:00").toISOString();

async function openBook(page: Page, baseURL: string, remote?: TestCloud) {
  await page.clock.setFixedTime(new Date(iso("12:00:00")));
  const cloud = await workspace(page, baseURL, remote, "/#/");
  await unlock(page);
  await expect(page.getByRole("heading", { name: "库存总览" })).toBeVisible();
  return cloud;
}

async function edit(page: Page, id: AccountId) {
  await page.getByRole("button", { name: id + " 盘点", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: id + " 库存" });
  await expect(dialog).toBeVisible();
  return {
    date: dialog.getByLabel("盘点日期"),
    time: dialog.getByLabel("盘点时间"),
    amount: dialog.getByLabel(id + " 银子（万）"),
    save: async () => {
      await dialog.getByRole("button", { name: "保存 " + id + " 库存" }).click();
      await expect(dialog).toBeHidden();
    },
  };
}

test("单独记账立即同步，随后单号盘点与历史更正都保留原流水", async ({ page, baseURL }) => {
  const remote = await openBook(page, baseURL!);
  await page.getByRole("button", { name: "记一笔", exact: true }).click();
  const movement = page.getByRole("dialog", { name: "记一笔" });
  await movement.getByLabel("银子（万）").fill("7");
  await movement.getByLabel("用途或备注").fill("购买材料");
  await movement.getByRole("button", { name: "保存支出" }).click();
  await expect(movement).toBeHidden();
  await expect
    .poll(() => remote.book?.entries)
    .toMatchObject([{ note: "购买材料", legs: [{ kind: "expense", resources: { silverWan: 7 } }] }]);
  const original = remote.book!.entries;

  const first = await edit(page, "FC");
  await first.date.fill(yesterday);
  // WebKit commits the date when the picker loses focus.
  await first.date.blur();
  await first.time.fill("08:15:27");
  await first.amount.fill("102");
  await first.save();
  await expect.poll(() => remote.record.revision).toBe(3);
  expect(remote.book?.snapshots).toMatchObject([
    {
      effectiveDate: yesterday,
      accountTimes: { FC: iso("08:15:27", yesterday) },
      accounts: { FC: { silverWan: 102 } },
    },
  ]);

  const correction = await edit(page, "FC");
  await correction.date.fill(yesterday);
  await correction.date.blur();
  await expect(correction.time).toHaveValue("08:15:27");
  await correction.amount.fill("101");
  await correction.save();
  await expect.poll(() => remote.book?.snapshots[0].accounts.FC?.silverWan).toBe(101);
  expect(remote.book?.snapshots[0].accountTimes).toEqual({ FC: iso("08:15:27", yesterday) });
  expect(Object.keys(remote.book!.snapshots[0].accounts)).toEqual(["FC"]);
  expect(remote.book?.entries).toEqual(original);

  await page.reload();
  await unlock(page);
  await page.getByRole("link", { name: "收支明细" }).click();
  await page.getByRole("button", { name: "流水明细", exact: true }).click();
  await expect(page.getByRole("article")).toContainText("购买材料");
  expect(remote.record.revision).toBe(4);
});

test("离线勾选两个账号盘点，重新解锁后只补传所选账号及各自时间", async ({ page, context, baseURL }) => {
  const remote = await openBook(page, baseURL!);
  await page.getByRole("button", { name: "记录今日库存" }).click();
  const dialog = page.getByRole("dialog", { name: "五号库存" });
  await dialog.getByRole("button", { name: "分别设置时间" }).click();
  for (const id of ["FC", "PT", "LG2"]) await dialog.getByLabel("盘点 " + id, { exact: true }).uncheck();
  await dialog.getByLabel("LG1 盘点时间").fill("09:25:13");
  await dialog.getByLabel("LG1 普通蛋").fill("17");
  await dialog.getByLabel("MYT 盘点时间").fill("11:31:02");
  await dialog.getByLabel("MYT 专用蛋").fill("3");
  await context.setOffline(true);
  await dialog.getByRole("button", { name: "保存所选库存" }).click();
  await expect(page.getByRole("alert")).toContainText("自动重试");
  expect(remote.book?.snapshots).toHaveLength(0);
  await page.getByRole("button", { name: "锁定账本" }).click();
  await context.setOffline(false);
  await page.reload();
  await unlock(page);
  await expect.poll(() => remote.record.revision).toBe(2);
  const [day] = remote.book!.snapshots;
  expect(day.accountTimes).toEqual({ LG1: iso("09:25:13"), MYT: iso("11:31:02") });
  expect(Object.keys(day.accounts).sort()).toEqual(["LG1", "MYT"]);
  expect(day.accounts.LG1?.regularEggs).toBe(17);
  expect(day.accounts.MYT?.dedicatedEggs).toBe(3);
});

for (const choice of [undefined, "采用云端", "保留本机"] as const) {
  const result = choice ? "同号冲突可选择" + choice : "不同账号合并并回传两个时刻";
  const keepLocal = choice === "保留本机";
  const finalAmount = keepLocal ? 92 : 120;
  const finalTime = keepLocal ? "10:20:30" : "08:11:52";
  test("两台设备同日盘点，联网后" + result, async ({ browser, page: other, baseURL }) => {
    const remote = await openBook(other, baseURL!);
    const page = await browser.newPage({ baseURL });
    try {
      await openBook(page, baseURL!, remote);
      const offline = await edit(other, choice ? "FC" : "LG2");
      await offline.time.fill("10:20:30");
      await offline.amount.fill("92");
      await other.context().setOffline(true);
      await offline.save();
      await expect(other.getByRole("alert")).toContainText("自动重试");
      const online = await edit(page, "FC");
      await online.time.fill("08:11:52");
      await online.amount.fill("120");
      await online.save();
      await expect.poll(() => remote.record.revision).toBe(2);
      await other.context().setOffline(false);

      if (choice) {
        await expect(other.getByRole("alert")).toContainText(/FC.*冲突|冲突.*FC/);
        await other.reload();
        await unlock(other);
        const local = await edit(other, "FC");
        await expect(local.amount).toHaveValue("92");
        await expect(local.time).toHaveValue("10:20:30");
        expect(remote.record.revision).toBe(2);
        expect(remote.book?.snapshots[0].accounts.FC?.silverWan).toBe(120);
        await other.getByRole("button", { name: "取消", exact: true }).click();
        await other.getByRole("button", { name: "数据与备份" }).click();
        const review = other.getByRole("article", { name: "FC " + today + " 库存冲突" });
        const confirm = review.getByRole("button", { name: "确认选择" });
        await expect(confirm).toBeDisabled();
        await expect(review.getByRole("row", { name: /北京时间/ }).getByRole("cell")).toHaveText([
          "10:20:30",
          "08:11:52",
        ]);
        await expect(review.getByRole("row", { name: /银子/ }).getByRole("cell")).toHaveText(["92", "120"]);
        await review.getByRole("button", { name: choice, exact: true }).click();
        await confirm.click();
        await expect(review).toHaveCount(0);
        await other.getByRole("button", { name: "完成", exact: true }).click();
        await expect.poll(() => remote.record.revision).toBe(keepLocal ? 3 : 2);
        const accepted = await edit(other, "FC");
        await expect(accepted.amount).toHaveValue(String(finalAmount));
        await expect(accepted.time).toHaveValue(finalTime);
      } else {
        await expect.poll(() => remote.record.revision).toBe(3);
        expect(remote.book?.snapshots[0].accountTimes).toEqual({ FC: iso("08:11:52"), LG2: iso("10:20:30") });
        expect(remote.book?.snapshots[0].accounts.LG2?.silverWan).toBe(92);
        await page.reload();
        await unlock(page);
        await expect(page.getByRole("button", { name: "LG2 详情" }).locator("time")).toHaveAttribute(
          "datetime",
          iso("10:20:30"),
        );
        const downloaded = await edit(page, "LG2");
        await expect(downloaded.amount).toHaveValue("92");
        await expect(downloaded.time).toHaveValue("10:20:30");
      }
      expect(remote.book?.snapshots).toHaveLength(1);
      expect(remote.book?.snapshots[0].accounts.FC?.silverWan).toBe(finalAmount);
      expect(remote.book?.snapshots[0].accountTimes?.FC).toBe(iso(finalTime));
    } finally {
      await page.close();
    }
  });
}
