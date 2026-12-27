import { describe, expect, it } from "vitest";
import { accountIds, type AccountId, type InventoryDay, type InventorySnapshot } from "../../domain/types";
import type { AccountingEntry } from "../../domain/accounting";
import {
  available,
  balanceOf,
  dateRange,
  intervalTotals,
  latest,
  reconcile,
  report,
  shiftDay,
  summarize,
  weeklyComparison,
} from "./engine";

const sunday = "2026-07-19";
const monday = "2026-07-20";
const tuesday = "2026-07-21";
const wednesday = "2026-07-22";
const at = (day: string, time = "18:00:00") => day + "T" + time + "+08:00";
const balance = (silverWan: number) => ({ silverWan, dedicatedEggs: 0, regularEggs: 0, innerShardCount: 0 });
function point(day: string, silver: number, pt = 0): InventorySnapshot {
  return {
    effectiveDate: day,
    recordedAt: at(day),
    accounts: { FC: balance(silver), PT: balance(pt), LG1: balance(0), LG2: balance(0), MYT: balance(0) },
  };
}
function single(day: string, account: AccountId, silver: number): InventoryDay {
  return {
    effectiveDate: day,
    recordedAt: at(day),
    accounts: { [account]: balance(silver) },
    accountTimes: { [account]: at(day) },
  };
}
function movement(
  id: string,
  day: string,
  silverWan: number,
  kind: AccountingEntry["legs"][number]["kind"] = "expense",
  accountId: AccountId = "FC",
): AccountingEntry {
  return {
    id,
    accountId,
    effectiveDate: day,
    occurredAt: at(day),
    recordedAt: at(wednesday),
    legs: [{ kind, resources: { silverWan, regularEggs: 0, dedicatedEggs: 0, innerShards: 0 } }],
  };
}

describe("万象册收支核算", () => {
  it("compares complete weeks only, avoiding division by a zero baseline", () => {
    const base = point(shiftDay(monday, -14), 0);
    const mid = point(shiftDay(monday, -7), 70);
    const end = point(monday, 175);
    const compare = (...snapshots: InventorySnapshot[]) =>
      weeklyComparison(reconcile({ snapshots, entries: [] }), monday);
    expect(compare(base, mid, end)).toEqual({ average: 15, percent: 50, days: 7 });
    expect(compare(mid, end).percent).toBeNull();
    expect(compare(point(shiftDay(monday, -14), 70), mid, end).percent).toBeNull();
    expect(compare(point(shiftDay(monday, -2), 155), end)).toEqual({ average: 10, percent: null, days: 2 });
  });

  it("uses (opening, closing] to the millisecond, independent of entry creation time", () => {
    const snapshots = [point(tuesday, 120), point(sunday, 100), point(monday, 106)];
    const entries = [
      { ...movement("pending", tuesday, 17), occurredAt: at(tuesday, "18:00:00.001") },
      { ...movement("next", monday, 4), occurredAt: at(monday, "18:00:00.001") },
      { ...movement("later", sunday, 2), occurredAt: at(sunday, "18:00:00.001") },
      { ...movement("exact", monday, 3), occurredAt: monday + "T10:00:00Z" },
      movement("opening", sunday, 30),
    ];
    const ledger = reconcile({ snapshots, entries });
    expect(ledger.rows.map((row) => row.status)).toEqual([
      "opening",
      "settled",
      "settled",
      "settled",
      "pending",
    ]);
    expect(ledger.intervals.map((item) => item.entries.map((e) => e.id))).toEqual([
      ["later", "exact"],
      ["next"],
    ]);
    expect(report(ledger, monday, monday)).toMatchObject({
      net: 6,
      expense: 7,
      income: 11,
      applied: 5,
      pending: 0,
    });
    expect(report(ledger, tuesday, tuesday)).toMatchObject({
      net: 14,
      expense: 17,
      income: 18,
      applied: 4,
      pending: 17,
    });
    expect(summarize({ snapshots, entries }, monday, tuesday)).toEqual({
      income: 29,
      net: 20,
      expense: 24,
      pending: 17,
      days: 2,
    });
    expect(snapshots[0].effectiveDate).toBe(tuesday);
    expect(entries[0].id).toBe("pending");
  });

  it("adds back expenses, cancels each side of a transfer and never adds tagged income twice", () => {
    const snapshots = [point(sunday, 100, 50), point(monday, 91, 63)];
    const entries = [
      movement("food", monday, 20),
      { ...movement("earned", monday, 24, "adjustment-increase"), source: "income" },
      movement("out", monday, 13, "transfer-out"),
      movement("in", monday, 13, "transfer-in", "PT"),
    ];
    const ledger = reconcile({ snapshots, entries });
    expect(report(ledger, monday, monday, "FC")).toMatchObject({
      net: -9,
      transfer: -13,
      income: 24,
      marked: 24,
    });
    expect(report(ledger, monday, monday, "PT")).toMatchObject({ net: 13, transfer: 13, income: 0 });
    expect(report(ledger, monday, monday)).toMatchObject({ net: 4, transfer: 0, income: 24, expense: 20 });
    expect(accountIds.reduce((sum, id) => sum + report(ledger, monday, monday, id).income!, 0)).toBe(24);
  });

  it("excludes corrections, voids and drafts, and keeps a real negative result", () => {
    const snapshots = [point(sunday, 100), point(monday, 103)];
    const entries = [
      movement("up", monday, 8, "adjustment-increase"),
      movement("down", monday, 3, "adjustment-decrease"),
      { ...movement("void", monday, 16), status: "void" as const },
      { ...movement("draft", monday, 10), status: "draft" as const },
    ];
    expect(summarize({ snapshots, entries }, monday, monday)).toEqual({
      days: 1,
      net: 3,
      income: -2,
      expense: 0,
      pending: 0,
    });
  });

  it("shows a complete two-day gap once, never splits it across two days or weeks", () => {
    const snapshots = [point("2026-07-18", 80), point(monday, 100), point(wednesday, 140)];
    const ledger = reconcile({ snapshots, entries: [movement("book", tuesday, 9)] });
    expect(report(ledger, monday, wednesday)).toMatchObject({ income: 49, net: 40, days: 2 });
    expect(report(ledger, monday, wednesday).crossing).toHaveLength(1);
    expect(report(ledger, tuesday, tuesday)).toMatchObject({ income: null, net: null, days: 0, expense: 9 });
    expect(report(ledger, wednesday, wednesday).income).toBeNull();
    expect(report(ledger, sunday, wednesday)).toMatchObject({ income: 69, net: 60, days: 4 });
  });

  it("does not confuse an opening balance, no inventory and measured zero", () => {
    const entries = [movement("spend", monday, 35)];
    const empty = { snapshots: [], entries };
    expect(available(empty, monday, "FC")).toBeUndefined();
    expect(summarize(empty, monday, monday)).toEqual({
      income: null,
      net: null,
      days: 0,
      expense: 35,
      pending: 35,
    });
    const snapshots = [point(monday, 0)];
    expect(summarize({ snapshots, entries }, monday, monday)).toMatchObject({ income: null, pending: 0 });
    snapshots.push(point(tuesday, 0));
    expect(summarize({ snapshots, entries }, tuesday, tuesday)).toMatchObject({ income: 0, net: 0, days: 1 });
  });

  it("keeps resource types separate and values only ordinary eggs in the optional conversion", () => {
    const a = point(sunday, 10);
    const b = point(monday, 10.25);
    a.accounts.FC.innerShardCount = null;
    b.accounts.FC.regularEggs = 2;
    b.accounts.FC.dedicatedEggs = 3;
    const used = movement("task", monday, 0.1);
    used.legs[0].resources.regularEggs = 1;
    const ledger = reconcile({ snapshots: [a, b], entries: [used] });
    expect(report(ledger, monday, monday).income).toBe(0.35);
    expect(report(ledger, monday, monday, undefined, "innerShards").income).toBeNull();
    expect(report(ledger, monday, monday, "PT", "innerShards").income).toBe(0);
    expect(report(ledger, monday, monday, "FC", "equivalent", 5.5).income).toBe(16.85);
    expect(report(ledger, monday, monday, "FC", "dedicatedEggs").income).toBe(3);
  });

  it("projects only known post-snapshot movements, without mutating inventory or spending future funds", () => {
    const a = point(sunday, 3.6);
    a.accounts.FC.innerShardCount = null;
    a.accounts.FC.regularEggs = 4;
    const spent = movement("spent", monday, 3.2);
    spent.legs[0].resources.regularEggs = 2;
    const entries = [
      spent,
      movement("spent", monday, 3.2),
      spent,
      movement("old", sunday, 50),
      movement("in", monday, 2.8, "transfer-in"),
      movement("other", monday, 70, "expense", "PT"),
      { ...movement("earned", monday, 3.4, "adjustment-increase"), source: "income" },
      movement("future", tuesday, 10),
      { ...movement("void", monday, 18), status: "void" as const },
    ];
    const book = { snapshots: [point(tuesday, 23), a], entries };
    expect(latest(book, monday)).toBe(a);
    expect(available(book, monday, "FC")).toEqual({
      silverWan: 6.6,
      regularEggs: 2,
      dedicatedEggs: 0,
      innerShardCount: null,
    });
    expect(available(book, tuesday, "FC")?.silverWan).toBe(23);
    expect(a.accounts.FC.regularEggs).toBe(4);
  });

  it("uses natural game-calendar periods including leap days and the end of a year", () => {
    expect(dateRange("2024-02-10", "month")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(dateRange("2027-01-03", "week")).toEqual({ from: "2026-12-28", to: "2027-01-03" });
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("独立账号盘点", () => {
  it("does not infer a zero, opening balance, or cut-off from another account", () => {
    const fc = single(sunday, "FC", 30);
    const pt = single(monday, "PT", 0);
    const book = {
      snapshots: [pt, fc],
      entries: [
        movement("a", monday, 6),
        movement("b", monday, 4, "expense", "PT"),
        movement("c", monday, 1, "expense", "LG1"),
      ],
    };
    const ledger = reconcile(book);
    expect(ledger.rows.map(({ status }) => status)).toEqual(["pending", "opening", "pending"]);
    expect(ledger.intervals).toHaveLength(0);
    expect(latest(book, monday)).toBe(pt);
    expect(latest(book, monday, "FC")).toBe(fc);
    expect(latest(book, monday, "LG1")).toBeUndefined();
    expect(balanceOf(fc).silverWan).toBe(30);
    expect(available(book, monday, "FC")?.silverWan).toBe(24);
    expect(available(book, monday, "PT")?.silverWan).toBe(0);
    expect(available(book, monday, "LG1")).toBeUndefined();
    expect(report(ledger, monday, monday, "FC")).toMatchObject({ days: 0, pending: 6, income: null });
  });

  it("settles each side of a transfer against its own same-day cut-off", () => {
    const start = point(sunday, 100, 50);
    const end: InventoryDay = {
      effectiveDate: monday,
      recordedAt: at(monday, "19:00:00"),
      accounts: { FC: balance(100), PT: balance(60) },
      accountTimes: { FC: at(monday, "17:59:59.999"), PT: at(monday, "19:00:00") },
    };
    const entries = [
      { ...movement("out", monday, 10, "transfer-out"), groupId: "transfer" },
      { ...movement("in", monday, 10, "transfer-in", "PT"), groupId: "transfer" },
    ];
    const book = { snapshots: [start, end], entries };
    const ledger = reconcile(book);
    expect(ledger.intervals).toHaveLength(1);
    expect(ledger.intervals[0].accounts).toEqual(["FC", "PT"]);
    expect(report(ledger, monday, monday)).toMatchObject({ net: 10, transfer: 10, income: 0, days: 1 });
    expect(report(ledger, monday, monday, "FC")).toMatchObject({ pendingCount: 1, transfer: 0 });
    expect(report(ledger, monday, monday, "PT")).toMatchObject({ pendingCount: 0, transfer: 10 });
    expect(available(book, monday, "FC")?.silverWan).toBe(90);
    expect(available(book, monday, "PT")?.silverWan).toBe(60);
    const next = single(tuesday, "FC", 90);
    const updated = reconcile({ snapshots: [start, end, next], entries });
    expect(updated.rows.find((row) => row.entry.id === "out")).toMatchObject({
      settledFrom: monday,
      settledOn: tuesday,
    });
    expect(report(updated, monday, tuesday)).toMatchObject({ net: 0, transfer: 0, income: 0, days: 2 });
  });

  it("joins matching windows only, counts overlapping days once and excludes gaps per account", () => {
    const snapshots = [point(sunday, 100, 20), single(monday, "FC", 103), point(tuesday, 107, 70)];
    const ledger = reconcile({
      snapshots,
      entries: [movement("a", tuesday, 2), movement("b", tuesday, 1, "expense", "PT")],
    });
    expect(ledger.intervals).toHaveLength(3);
    expect(ledger.rows.map(({ settledFrom, settledOn }) => [settledFrom, settledOn])).toEqual([
      [monday, tuesday],
      [sunday, tuesday],
    ]);
    expect(report(ledger, tuesday, tuesday)).toMatchObject({ days: 1, income: 6, net: 4, applied: 2 });
    expect(report(ledger, tuesday, tuesday, "FC").crossing).toHaveLength(0);
    const pt = report(ledger, tuesday, tuesday, "PT");
    expect(pt).toMatchObject({ days: 0, income: null, net: null, applied: 0, expense: 1 });
    expect(pt.crossing).toHaveLength(1);
    expect(intervalTotals(pt.crossing, undefined, "silverWan", 0)).toMatchObject({ days: 2, income: 51 });
    expect(intervalTotals(pt.crossing, "FC", "silverWan", 0)).toMatchObject({ days: 0, income: null });
    expect(report(ledger, monday, tuesday)).toMatchObject({ days: 2, income: 60, net: 57, applied: 3 });
    expect(report(ledger, monday, tuesday, "FC")).toMatchObject({ days: 2, income: 9 });
    expect(report(ledger, monday, tuesday, "PT")).toMatchObject({ days: 2, income: 51 });
  });
});
