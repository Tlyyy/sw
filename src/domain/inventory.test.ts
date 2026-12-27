import { describe, expect, it } from "vitest";
import { accountTime, isDateKey, parseSnapshots, updateInventory } from "./inventory";
import { accountIds, type InventorySnapshot } from "./types";

function snapshot(effectiveDate = "2026-07-01"): InventorySnapshot {
  return {
    effectiveDate,
    recordedAt: effectiveDate + "T10:00:00Z",
    accounts: Object.fromEntries(
      accountIds.map((id, i) => [
        id,
        {
          silverWan: i + 1.125,
          dedicatedEggs: i,
          regularEggs: i + 1,
          innerShardCount: i === 0 ? null : i - 1,
        },
      ]),
    ) as InventorySnapshot["accounts"],
  };
}

describe("isDateKey", () => {
  it("checks the calendar and requires zero-padded dates", () => {
    expect(isDateKey("2024-02-29")).toBe(true);
    for (const invalid of [
      "2025-02-29",
      "2024-02-30",
      "2024-13-01",
      "2024-01-00",
      "2024-1-1",
      "2024-01-01T00:00:00Z",
    ]) {
      expect(isDateKey(invalid)).toBe(false);
    }
  });
});

describe("parseSnapshots", () => {
  it("保留未编辑账号的原始时间，修改当日最晚的记录后重新计算日期排序时间", () => {
    const initial = snapshot();
    const early = "2026-07-01T08:00:00.101Z";
    const late = "2026-07-01T11:00:00.102Z";
    const day = initial.effectiveDate;
    const balance = { ...initial.accounts.FC, silverWan: 20 };
    const changed = updateInventory([initial], day, [{ id: "FC", balance, at: late }]);
    expect(changed[0].recordedAt).toBe(late);
    expect(accountTime(changed[0], "LG2")).toBe(initial.recordedAt);
    const earlier = parseSnapshots(updateInventory(changed, day, [{ id: "FC", balance, at: early }]));
    expect(earlier[0].recordedAt).toBe(initial.recordedAt);
    expect(accountTime(earlier[0], "FC")).toBe(early);
    expect(initial.accounts.FC.silverWan).toBe(1.125);
    expect(initial.accountTimes).toBeUndefined();
  });

  it("单号盘点只存实际账号，拒绝空记录、缺少时间、多余时间及错误的当日时间", () => {
    const { effectiveDate, recordedAt, accounts } = snapshot();
    const [day] = updateInventory([], effectiveDate, [{ id: "PT", balance: accounts.PT, at: recordedAt }]);
    expect(parseSnapshots([day])[0].accounts).toEqual({ PT: accounts.PT });
    expect(accountTime(day, "FC")).toBeUndefined();
    for (const patch of [
      { accounts: {}, accountTimes: {} },
      { accountTimes: {} },
      { accountTimes: { PT: recordedAt, MYT: recordedAt } },
      { accountTimes: { PT: recordedAt, other: recordedAt } },
      { accountTimes: { PT: "bad" } },
      { recordedAt: "2026-07-01T11:00:00Z" },
    ])
      expect(() => parseSnapshots([{ ...day, ...patch }])).toThrow();
  });

  it("requires an explicit count or null for every shard balance", () => {
    const row = snapshot();
    const legacy = {
      ...row,
      accounts: Object.fromEntries(
        accountIds.map((id, i) => [
          id,
          {
            silverWan: i + 1.125,
            dedicatedEggs: i,
            regularEggs: i + 1,
          },
        ]),
      ),
    };
    expect(() => parseSnapshots([legacy])).toThrow();
    expect(parseSnapshots([row])).toEqual([row]);
  });

  it("rejects duplicate days, sorts dates and isolates the result from input", () => {
    const first = snapshot();
    const replacement = snapshot();
    replacement.recordedAt = "2026-07-01T08:00:00Z";
    replacement.accounts.FC.silverWan = 25;
    const next = snapshot("2026-07-02");
    expect(() => parseSnapshots([next, first, replacement])).toThrow("同一天");
    const result = parseSnapshots([next, replacement]);
    expect(result).toEqual([replacement, next]);
    replacement.accounts.FC.silverWan = 50;
    expect(result[0].accounts.FC?.silverWan).toBe(25);
  });

  it("rejects malformed input, unsupported formats, invalid dates and partial or unknown accounts", () => {
    const row = snapshot();
    for (const value of ["{", { version: 3, snapshots: [] }, { version: 2, snapshots: [], extra: true }]) {
      expect(() => parseSnapshots(value)).toThrow();
    }
    for (const patch of [
      { effectiveDate: "2026-02-29" },
      { recordedAt: "bad" },
      { extra: true },
      { accounts: { FC: row.accounts.FC } },
      { accounts: { ...row.accounts, other: row.accounts.FC } },
    ]) {
      expect(() => parseSnapshots([{ ...row, ...patch }])).toThrow();
    }
  });

  it("requires finite nonnegative balances, integer counts and no unknown fields", () => {
    for (const patch of [
      { silverWan: -1 },
      { silverWan: Infinity },
      { silverWan: "10" },
      { regularEggs: 0.5 },
      { dedicatedEggs: -1 },
      { innerShardCount: 0.5 },
      { innerShardCount: NaN },
      { extra: true },
    ]) {
      const row = snapshot();
      Object.assign(row.accounts.PT, patch);
      expect(() => parseSnapshots([row])).toThrow();
    }
  });
});
