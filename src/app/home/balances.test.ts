import { describe, expect, it } from "vitest";
import { updateInventory } from "../../domain/inventory";
import type { InventorySnapshot } from "../../domain/types";
import { reconcile } from "../ledger/engine";
import { balances, orderedRows } from "./balances";

function point(date: string, amount: number): InventorySnapshot {
  const stock = { silverWan: 0, regularEggs: 2, dedicatedEggs: 1, innerShardCount: 0 };
  return {
    effectiveDate: date,
    recordedAt: date + "T12:00:00Z",
    accounts: {
      FC: { ...stock, silverWan: amount, innerShardCount: null },
      PT: { ...stock, silverWan: 3 },
      LG1: { ...stock },
      LG2: { ...stock },
      MYT: { ...stock },
    },
  };
}

describe("库存总表", () => {
  const first = point("2026-07-01", 10),
    last = point("2026-07-04", 8);
  const ledger = reconcile({ snapshots: [last, first], entries: [] });
  it("区分未盘点、期初和真实零值", () => {
    expect(balances(ledger).sum.balance).toBeNull();
    const opening = balances(ledger, first);
    expect(opening.sum).toMatchObject({ balance: 13, net: null, income: null, expense: null, shards: null });
    expect(opening.rows[1].balance).toBe(0);
  });
  it("使用真正的区间并保留未知的碎片数", () => {
    const summary = balances(ledger, last);
    expect(summary.sum).toMatchObject({
      days: 3,
      balance: 11,
      income: -2,
      expense: 0,
      dedicated: 5,
      regular: 10,
      shards: null,
    });
    expect(summary.rows.find((r) => r.id === "FC")?.net).toBe(-2);
  });
  it("未盘点的账号留空，保留每个账号真实盘点时间和截至所选日的余额", () => {
    const fc = "2026-07-01T00:00:00.270Z";
    const pt = "2026-07-01T06:10:00.100Z";
    const opening = updateInventory([], first.effectiveDate, [
      { id: "FC", at: fc, balance: first.accounts.FC },
      { id: "PT", at: pt, balance: first.accounts.PT },
    ]);
    const next = updateInventory(opening, last.effectiveDate, [
      { id: "FC", at: last.recordedAt, balance: last.accounts.FC },
    ]);
    const sparse = reconcile({ snapshots: next, entries: [] });
    const start = balances(sparse, opening[0]);
    expect(start.sum).toMatchObject({ observed: 2, balance: 13, income: null, shards: null });
    expect(start.rows[0]).toMatchObject({ balance: 10, recordedAt: fc });
    expect(start.rows[1]).toMatchObject({ balance: null, recordedAt: undefined, income: null });
    const current = balances(sparse, next[1]);
    expect(current.sum).toMatchObject({ balance: 11, income: -2, accounts: ["FC"], settled: ["FC"] });
    expect(current.rows.find((r) => r.id === "PT")).toMatchObject({
      balance: 3,
      recordedAt: pt,
      income: null,
    });
  });
  it("每号显示本号最近区间，合计仅计入当日完成的核算", () => {
    const intermediate = updateInventory([first], "2026-07-03", [
      { id: "PT", at: "2026-07-03T03:25:01Z", balance: { ...first.accounts.PT, silverWan: 17 } },
    ]);
    const next = updateInventory(intermediate, last.effectiveDate, [
      { id: "FC", at: last.recordedAt, balance: last.accounts.FC },
    ]);
    const sparse = reconcile({ snapshots: next, entries: [] });
    const view = balances(sparse, next[2]);
    expect(view.rows.find((r) => r.id === "PT")).toMatchObject({ balance: 17, income: 14, days: 2 });
    expect(view.rows[0]).toMatchObject({ balance: 8, income: -2, days: 3 });
    expect(view.sum).toMatchObject({ balance: 25, income: -2, days: 3 });
    const mixed = balances(reconcile({ snapshots: [...intermediate, last], entries: [] }), last);
    expect(mixed.sum).toMatchObject({ balance: 11, income: -16, from: undefined });
  });
  it("排序不影响初始顺序和每行对应的账号", () => {
    const view = balances(ledger, last);
    expect(orderedRows(view, "balance", 1).at(-1)).toMatchObject({ id: "FC", i: 0 });
    expect(orderedRows(view, "shards", -1).at(-1)?.id).toBe("FC");
    expect(view.rows[0].id).toBe("FC");
  });
});
