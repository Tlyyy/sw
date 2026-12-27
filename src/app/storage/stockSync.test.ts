import { describe, expect, it } from "vitest";
import { updateInventory } from "../../domain/inventory";
import type { AccountId, InventoryDay } from "../../domain/types";
import { blankBook } from "../model";
import { planAutoSync } from "./autoSync";
import { pendingStock, planStockSync, reading, resolveReading } from "./stockSync";
import type { Revision } from "./vault";

const date = "2026-12-27";
const at = date + "T01:00:00.028Z";
function put(days: InventoryDay[], id: AccountId, silverWan: number, time = at) {
  return updateInventory(days, time.slice(0, 10), [
    {
      at: time,
      id,
      balance: { silverWan, regularEggs: 3, dedicatedEggs: 2, innerShardCount: null },
    },
  ]);
}
const revision = (snapshots: InventoryDay[]): Revision => ({
  id: 1,
  at,
  label: "本地测试",
  book: { ...blankBook(), snapshots },
});

describe("盘点自动同步", () => {
  it("只排队实际改变的账号，时间改动精确到毫秒，不受同日其他账号最大时间影响", () => {
    const initial = put(put([], "FC", 13), "PT", 15);
    const local = put(initial, "FC", 13, date + "T01:00:00.029Z");
    const pending = pendingStock(initial, local);
    expect(pending).toEqual([{ date, id: "FC", base: reading(initial, date, "FC") }]);
    const remote = put(initial, "PT", 21, date + "T10:00:00.042Z");
    const result = planStockSync(local, remote, pending, initial);
    expect(result.upload).toEqual(result.local);
    expect(result.local[0].accountTimes).toEqual({
      FC: date + "T01:00:00.029Z",
      PT: date + "T10:00:00.042Z",
    });
    expect(result.local[0].accounts.PT?.silverWan).toBe(21);
    expect(remote[0].accounts.FC?.silverWan).toBe(13);
    expect(planStockSync(local, result.upload!, pending, initial).upload).toBeUndefined();
  });

  it("离线连改保留最初基线，已提交但尚未回读的中间值允许接续，其他值产生冲突", () => {
    const original = put([], "FC", 5);
    const first = put(original, "FC", 10);
    const last = put(first, "FC", 17);
    const edits = pendingStock(original, first);
    const queued = pendingStock(first, last, edits, { from: original, to: first });
    expect(queued).toHaveLength(1);
    for (const real of [original, first]) {
      expect(planStockSync(last, real, queued, original).upload).toEqual(last);
    }
    expect(planStockSync(last, first, pendingStock(first, last, edits), original).conflicts).toHaveLength(1);
    expect(planStockSync(last, put(first, "FC", 11), queued, original).conflicts).toHaveLength(1);
    const further = put(last, "FC", 27);
    const again = pendingStock(last, further, queued, { from: first, to: last });
    for (const actual of [first, last]) expect(planStockSync(further, actual, again).upload).toEqual(further);
    expect(planStockSync(further, original, again).conflicts).toHaveLength(1);
  });

  it("相同账号不同日期可以合并，冲突时其余账号与日期继续同步，保留本机要再核对云端", () => {
    const original = put([], "LG1", 1);
    const local = put(put(put(original, "LG1", 2), "PT", 3), "LG1", 4, "2026-12-26T08:00:00Z");
    const remote = put(put(original, "LG1", 9), "MYT", 7);
    const plan = planStockSync(local, remote, pendingStock(original, local), original);
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.remaining.map((r) => r.id)).toEqual(["LG1"]);
    expect(plan.local[1].accounts.LG1?.silverWan).toBe(2);
    expect(plan.upload![1].accounts.LG1?.silverWan).toBe(9);
    for (const days of [plan.local, plan.upload!]) {
      expect(days[0].accounts.LG1?.silverWan).toBe(4);
      expect(days[1].accounts.PT?.silverWan).toBe(3);
      expect(days[1].accounts.MYT?.silverWan).toBe(7);
    }
    const row = plan.conflicts[0];
    const keep = resolveReading(plan.local, plan.remaining, row, "local");
    expect(planStockSync(keep.days, plan.upload!, keep.pending).upload).toEqual(keep.days);
    const changedAgain = put(plan.upload!, "LG1", 91);
    expect(planStockSync(keep.days, changedAgain, keep.pending).conflicts).toHaveLength(1);
    const use = resolveReading(plan.local, plan.remaining, row, "remote");
    expect(use.pending).toHaveLength(0);
    expect(use.days).toEqual(plan.upload);
  });

  it("采用云端缺失记录仅移除该号，其他账号时间不变，过期选择不能覆盖新记录", () => {
    const original = put(put([], "FC", 10), "LG2", 23);
    const local = put(original, "FC", 4);
    const remote = put([], "LG2", 23);
    const plan = planStockSync(local, remote, pendingStock(original, local), original);
    expect(plan.conflicts[0].remote).toBeNull();
    expect(resolveReading(local, plan.remaining, plan.conflicts[0], "remote").days).toEqual(remote);
    expect(() => resolveReading(original, plan.remaining, plan.conflicts[0], "remote")).toThrow(/已更新/);
  });

  it("只合入新盘点，不把本机旧库存、偏好和历史覆盖到服务端，反向也不覆盖未同步数据", () => {
    const baseline = put([], "PT", 11);
    const prior = put(baseline, "PT", 35);
    const updated = put(prior, "MYT", 31);
    const state = revision(updated);
    state.book.forecast = "manual";
    state.stockBase = baseline;
    state.pendingStock = pendingStock(prior, updated);
    const server = revision(put(baseline, "PT", 50)).book;
    const result = planAutoSync(state, server);
    expect(result.upload).toEqual({ ...server, snapshots: put(server.snapshots, "MYT", 31) });
    expect(result.local).toEqual(state.book);
    expect(result.state.stockBase).toEqual(result.upload?.snapshots);
    expect(result.state.pendingStock).toHaveLength(0);
    expect(result.label).toBe("库存已同步");
  });

  it("宝石队列异常不阻断库存上传，保留待核对的宝石", () => {
    const state = revision(put([], "PT", 8));
    state.pendingGems = ["missing"];
    state.pendingStock = pendingStock([], state.book.snapshots);
    const result = planAutoSync(state, blankBook());
    expect(result.upload?.snapshots).toEqual(state.book.snapshots);
    expect(result.state.pendingGems).toEqual(["missing"]);
    expect(result.warning).toContain("宝石");
  });
});
