import { accountIds, type AccountId, type InventorySnapshot } from "../../domain/types";
import { balanceOf, report, shiftDay, type Ledger } from "../ledger/engine";
export const fields = [
  { label: "余额", key: "balance" },
  { label: "较上次", key: "net" },
  { label: "已核支出", key: "expense" },
  { label: "区间所得", key: "income" },
  { label: "专用", key: "dedicated" },
  { label: "普通", key: "regular" },
  { label: "碎片", key: "shards" },
] as const;
export type Field = (typeof fields)[number]["key"];

export function balances(ledger: Ledger, point?: InventorySnapshot, previous?: InventorySnapshot) {
  const from = previous && shiftDay(previous.effectiveDate, 1);
  function values(account?: AccountId) {
    const stock = point && balanceOf(point, account);
    const metrics = from && point ? report(ledger, from, point.effectiveDate, account) : undefined;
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
