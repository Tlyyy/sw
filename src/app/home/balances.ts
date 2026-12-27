import { accountTime } from "../../domain/inventory";
import { accountIds, type InventoryDay } from "../../domain/types";
import { intervalTotals, latest, type Ledger } from "../ledger/engine";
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

// Only intervals closing on this date contribute to its earnings. A later
// observation of another account must never repeat an earlier settlement.
export function closingTotals(ledger: Ledger, point?: InventoryDay) {
  const pairs = ledger.intervals.filter((pair) => pair.to.effectiveDate === point?.effectiveDate);
  const totals = pairs.length ? intervalTotals(pairs, undefined, "silverWan", 0) : undefined;
  const accounts = accountIds.filter((id) => point?.accounts[id]);
  return {
    accounts,
    settled: pairs.flatMap((pair) => pair.accounts),
    from: pairs.length === 1 ? pairs[0].from.effectiveDate : undefined,
    net: totals?.net ?? null,
    expense: totals?.applied ?? null,
    income: totals?.income ?? null,
    days: totals?.days ?? 0,
  };
}

export function balances(ledger: Ledger, point?: InventoryDay) {
  const rows = accountIds.map((id, i) => {
    const observation = point && latest(ledger, point.effectiveDate, id);
    const stock = observation?.accounts[id];
    const interval =
      observation &&
      ledger.intervals.find(
        (pair) => pair.to.effectiveDate === observation.effectiveDate && pair.accounts.includes(id),
      );
    const metrics = interval && intervalTotals([interval], id, "silverWan", 0);
    return {
      id,
      i,
      date: observation?.effectiveDate,
      recordedAt: observation && accountTime(observation, id),
      balance: stock?.silverWan ?? null,
      net: metrics?.net ?? null,
      expense: metrics?.applied ?? null,
      income: metrics?.income ?? null,
      dedicated: stock?.dedicatedEggs ?? null,
      regular: stock?.regularEggs ?? null,
      shards: stock?.innerShardCount ?? null,
      days: metrics?.days ?? 0,
    };
  });
  const known = rows.filter((row) => row.date);
  function total(key: "balance" | "regular" | "dedicated" | "shards") {
    if (!known.length || known.some((row) => row[key] === null)) return null;
    return Number(known.reduce((sum, row) => sum + row[key]!, 0).toFixed(6));
  }
  const sum = {
    ...closingTotals(ledger, point),
    observed: known.length,
    balance: total("balance"),
    regular: total("regular"),
    dedicated: total("dedicated"),
    shards: total("shards"),
  };
  return { sum, rows };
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
