import { describe, expect, it } from "vitest";
import { catalog } from "../../data/catalog";
import { movementDraft, movements } from "../entries/draft";
import { updateMarket } from "../goals/transactions";
import { blankBook, currentCatalog, validateBook, voidMovement, type AssetChange } from "../model";
import { pendingData, planDataSync, resolveDataConflict } from "./dataSync";

const date = "2026-02-06";
const at = date + "T09:00:00Z";
function entry(amount: number) {
  const draft = movementDraft("PT");
  draft.resource.silverWan = amount;
  return movements(draft, date, at)[0];
}
function change(id: string, slot = 0): AssetChange {
  return { id, at, date, label: id, assetId: catalog.equipment[slot].id, equipment: { name: id } };
}

describe("全账本按记录合并", () => {
  it("旧流水不自动外发，新记账和异端收入都保留，历史差异可逐笔选择", () => {
    const old = entry(12),
      fresh = entry(34),
      other = entry(56);
    const before = validateBook({ ...blankBook(), entries: [old] });
    const local = validateBook({ ...before, entries: [old, fresh] });
    const remote = validateBook({ ...blankBook(), entries: [other] });
    const plan = planDataSync(local, remote, pendingData(before, local));
    expect(plan.upload?.entries.map((row) => row.id).sort()).toEqual([fresh.id, other.id].sort());
    expect(plan.local.entries).toHaveLength(3);
    expect(plan.conflicts).toMatchObject([{ historical: true, remote: "无记录" }]);
    const keep = resolveDataConflict(plan.local, plan.upload!, [], plan.conflicts[0], "local");
    expect(planDataSync(keep.book, plan.upload!, keep.pending).upload).toEqual(plan.local);
    const drop = resolveDataConflict(plan.local, plan.upload!, [], plan.conflicts[0], "remote");
    expect(drop.book).toEqual(plan.upload);
    expect(before.entries).toHaveLength(1);
  });

  it("第一次核对保留未上传的默认值，有基线后自动接收异端预算", () => {
    const local = blankBook(),
      remote = blankBook();
    remote.forecast = "manual";
    expect(planDataSync(local, remote).local.forecast).toBe("30");
    expect(planDataSync(local, remote, [], blankBook()).local.forecast).toBe("manual");
  });

  it("预算按字段独立处理，同字段冲突需重新核对，不能覆盖后续修改", () => {
    const base = blankBook(),
      local = blankBook(),
      remote = blankBook();
    local.settings.settings.eggPriceWan = 29;
    local.settings.gemPlan.weeklyIncomeWan = 81;
    remote.settings.gemPlan = { targetLevel: "15", weeklyIncomeWan: 99 };
    const plan = planDataSync(local, remote, pendingData(base, local), base);
    expect(plan.local.settings.gemPlan).toEqual({ targetLevel: "15", weeklyIncomeWan: 81 });
    expect(plan.upload?.settings.settings.eggPriceWan).toBe(29);
    expect(plan.upload?.settings.gemPlan.weeklyIncomeWan).toBe(99);
    expect(plan.conflicts).toHaveLength(1);
    const adopt = resolveDataConflict(plan.local, plan.upload!, plan.remaining, plan.conflicts[0], "remote");
    expect(adopt.book).toEqual(plan.upload);
    const newer = structuredClone(plan.upload!);
    newer.settings.gemPlan.weeklyIncomeWan = 105;
    expect(() => resolveDataConflict(plan.local, newer, plan.remaining, plan.conflicts[0], "local")).toThrow(
      /重新核对/,
    );
    const keep = resolveDataConflict(plan.local, plan.upload!, plan.remaining, plan.conflicts[0], "local");
    expect(planDataSync(keep.book, newer, keep.pending).upload).toBeUndefined();
  });

  it("提交期间继续编辑，前一请求已收到或未送达时均可补传", () => {
    const base = blankBook(),
      first = blankBook(),
      second = blankBook();
    first.settings.gemPlan.weeklyIncomeWan = 90;
    second.settings.gemPlan.weeklyIncomeWan = 100;
    const queue = pendingData(first, second, pendingData(base, first), { from: base, to: first });
    for (const remote of [base, first]) expect(planDataSync(second, remote, queue).upload).toEqual(second);
    const result = planDataSync(second, second, queue);
    expect(result.upload).toBeUndefined();
    expect(result.remaining).toEqual([]);
  });

  it("设备交错更新不同档案，保留同资产内的操作顺序并按云端顺序收敛", () => {
    const local = blankBook(),
      remote = blankBook();
    local.changes.push(change("甲"), change("乙"));
    remote.changes.push(change("丙", 1));
    const result = planDataSync(local, remote, pendingData(blankBook(), local), blankBook());
    expect(result.local).toEqual(result.upload);
    expect(result.local.changes.map((c) => c.id)).toEqual(["丙", "甲", "乙"]);
    expect(planDataSync(local, result.upload!, [], local).local).toEqual(result.upload);
    const old = { ...blankBook(), changes: [change("甲")] };
    expect(planDataSync(old, local).local).toEqual(local);
  });

  it("核对交错的历史档案时严格使用所选端的顺序，不让旧名称覆盖新名称", () => {
    const local = { ...blankBook(), changes: [change("旧名称"), change("新名称")] };
    const remote = { ...blankBook(), changes: [change("新名称")] };
    const row = planDataSync(local, remote).conflicts[0];
    const keep = resolveDataConflict(local, remote, [], row, "local");
    const result = planDataSync(keep.book, remote, keep.pending);
    expect(result.upload).toEqual(local);
    expect(currentCatalog(result.upload!).equipment[0].name).toBe("新名称");
  });

  it("两端独立记录行情时保留两份历史，当前六价整组核对", () => {
    const local = blankBook(),
      remote = blankBook();
    const prices = catalog.gemMarketSnapshots.at(-1)!.items;
    updateMarket(
      local,
      prices.map((row) => ({ ...row, price: 180 })),
      "manual",
    );
    updateMarket(
      remote,
      prices.map((row) => ({ ...row, price: 220 })),
      "manual",
    );
    const result = planDataSync(local, remote, pendingData(blankBook(), local), blankBook());
    expect(result.local.settings.gemPriceHistory).toHaveLength(2);
    expect(result.upload?.settings.gemPriceHistory).toHaveLength(2);
    expect(result.conflicts).toMatchObject([{ key: "prices" }]);
    expect(result.upload?.settings.gemPriceOverrides).toEqual(remote.settings.gemPriceOverrides);
    expect(result.local.settings.gemPriceOverrides).toEqual(local.settings.gemPriceOverrides);
  });

  it("只记实付的进行中神兽流水也能单独上传和撤销", () => {
    const payment = { ...entry(123), source: "beast", taskId: "PT:horse:talisman" };
    const local = validateBook({ ...blankBook(), entries: [payment] });
    const sent = planDataSync(local, blankBook(), pendingData(blankBook(), local)).upload!;
    expect(sent).toEqual(local);
    voidMovement(local, payment.id);
    const voided = planDataSync(local, sent, pendingData(sent, local), sent);
    expect(voided.upload).toEqual(local);
    expect(planDataSync(sent, local, [], sent).local).toEqual(local);
  });
});
