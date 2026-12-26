import { describe, expect, it } from "vitest";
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
    const summary = balances(ledger, last, first);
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
  it("排序不影响初始顺序和每行对应的账号", () => {
    const view = balances(ledger, last, first);
    expect(orderedRows(view, "balance", 1).at(-1)).toMatchObject({ id: "FC", i: 0 });
    expect(orderedRows(view, "shards", -1).at(-1)?.id).toBe("FC");
    expect(view.rows[0].id).toBe("FC");
  });
});
