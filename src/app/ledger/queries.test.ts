import { describe, expect, it } from "vitest";
import type { AccountingEntry } from "../../domain/accounting";
import { movementRows, statementRows, stockRows } from "./csv";
import { reconcile } from "./engine";
import { filters, historyRows, movements, statement } from "./queries";
import { dailyTrend, makePlot } from "./trend";

const first = "2026-12-20";
const last = "2026-12-22";
const time = (day: string) => day + "T10:00:00+08:00";
function snapshot(effectiveDate: string, silverWan: number) {
  const other = { silverWan: 0, dedicatedEggs: 0, regularEggs: 0, innerShardCount: 0 };
  return {
    effectiveDate,
    recordedAt: time(effectiveDate),
    accounts: { FC: { ...other, silverWan }, PT: other, LG1: other, LG2: other, MYT: other },
  };
}
const data = {
  groupId: "pair",
  effectiveDate: last,
  occurredAt: time(last),
  recordedAt: time(last),
};
const resources = { silverWan: 7, dedicatedEggs: 0, regularEggs: 0, innerShards: 0 };
const entries: AccountingEntry[] = [
  { ...data, id: "1", accountId: "FC", legs: [{ kind: "transfer-out", resources, note: "送给 PT" }] },
  { ...data, id: "2", accountId: "PT", legs: [{ kind: "transfer-in", resources }] },
];
const ledger = reconcile({ snapshots: [snapshot(first, 10), snapshot(last, 12)], entries });

describe("收支筛选与导出", () => {
  it("combines transfer filters without losing the other side when drilling into one account", () => {
    const query = filters({ type: "transfer-out", text: " pt ", settledOn: last });
    const rows = movements(ledger, query, "FC");
    expect(rows).toHaveLength(1);
    expect(rows[0].peer).toBe("PT");
    expect(movementRows(rows)[1].at(-1)).toBe("PT");
    expect(movements(ledger, { ...query, to: first })).toHaveLength(0);
    expect(movements(ledger, { ...query, status: "pending" })).toHaveLength(0);
    expect(movements(ledger, { ...query, settledOn: first })).toHaveLength(0);
  });

  it("distinguishes excluded intervals in the report, drilldown and CSV", () => {
    const selection = { metric: "silverWan", account: "FC", price: 5, date: last, today: last } as const;
    const day = statement(ledger, { ...selection, period: "day" });
    expect(day.totals.income).toBeNull();
    expect(day.intervals[0]).toMatchObject({ count: 1, outside: true, result: { income: 9, transfer: -7 } });
    expect(statementRows(day).at(-1)?.[0]).toBe("跨期未计入");
    const week = statement(ledger, { ...selection, period: "week" });
    expect(week.totals.income).toBe(9);
    expect(week.days).toBe(2);
    expect(statementRows(week)[1][5]).toBe(9);
  });

  it("matches history export to the account and date filter", () => {
    const rows = historyRows(ledger, filters({ from: last }), "FC");
    expect(rows).toHaveLength(1);
    expect(stockRows(rows, "FC")).toEqual([expect.any(Array), [last, "10:00:00", "FC", 12, 0, 0, 0]]);
    expect(stockRows(rows)).toHaveLength(6);
  });

  it("breaks the trend at every unknown interval, including both days of a gap", () => {
    const snapshots = [
      snapshot("2026-12-18", 3),
      snapshot("2026-12-19", 10),
      snapshot(first, 7),
      snapshot(last, 8),
      snapshot("2026-12-23", 9),
      snapshot("2026-12-24", 9),
    ];
    const days = dailyTrend(reconcile({ snapshots, entries: [] }), "2026-12-24", 7, "FC", "silverWan", 5);
    expect(days.map((day) => day.income)).toEqual([null, 7, -3, null, null, 1, 0]);
    expect(days[3]).toMatchObject({ gap: true, observed: false, expense: null });
    expect(days[4]).toMatchObject({ gap: true, observed: true, expense: null });
    const { ticks, y, series } = makePlot(days);
    expect(ticks).toContain(0);
    expect(y(-3)).toBeGreaterThan(y(0));
    expect(series[0].path.match(/M/g)).toHaveLength(2);
    expect(series[0].fill.match(/Z/g)).toHaveLength(2);
  });
});
