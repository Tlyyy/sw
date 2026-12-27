import { accountIds, type AccountId, type InventorySnapshot } from "../../domain/types";
import { balanceOf, intervalTotals, type Ledger } from "../ledger/engine";
export const fields = [
  { label: "余额 (万)", key: "balance" },
  { label: "较上次", key: "net" },
  { label: "支出", key: "expense" },
  { label: "所得", key: "income" },
  { label: "专用蛋", key: "dedicated" },
  { label: "普通蛋", key: "regular" },
  { label: "碎片", key: "shards" },
] as const;
export type Field = (typeof fields)[number]["key"];

export function balances(ledger: Ledger, point?: InventorySnapshot, previous?: InventorySnapshot) {
  const interval =
    previous &&
    point &&
    ledger.intervals.find(
      (pair) =>
        pair.from.effectiveDate === previous.effectiveDate && pair.to.effectiveDate === point.effectiveDate,
    );
  function values(account?: AccountId) {
    const stock = point && balanceOf(point, account);
    const metrics = interval && intervalTotals([interval], account, "silverWan", 0);
    return {
      balance: stock?.silverWan ?? null,
      net: metrics?.net ?? null,
      expense: metrics?.applied ?? null,
      income: metrics?.income ?? null,
      dedicated: stock?.dedicatedEggs ?? null,
      regular: stock?.regularEggs ?? null,
      shards: stock?.innerShards ?? null,
      days: metrics?.days ?? 0,
    };
  }
  return { sum: values(), rows: accountIds.map((id, i) => ({ id, i, ...values(id) })) };
}
export function orderedRows({ rows }: ReturnType<typeof balances>, key?: Field, order = -1) {
  if (!key) return rows;
  return [...rows].sort((x, y) => {
    const a = x[key],
      b = y[key];
    if (a === b) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return (a - b) * order;
  });
}
