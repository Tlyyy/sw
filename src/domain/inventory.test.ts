import { describe, expect, it } from "vitest";
import { isDateKey, parseInventoryExport } from "./inventory";
import { accountIds, type InventorySnapshot } from "./types";

function snapshot(effectiveDate = "2026-07-01"): InventorySnapshot {
  return {
    effectiveDate,
    recordedAt: effectiveDate + "T10:00:00Z",
    accounts: Object.fromEntries(accountIds.map((id, i) => [id, {
      silverWan: i + 1.125, dedicatedEggs: i, regularEggs: i + 1, innerShardCount: i === 0 ? null : i - 1,
    }])) as InventorySnapshot["accounts"],
  };
}

describe("isDateKey", () => {
  it("checks the calendar and requires zero-padded dates", () => {
    expect(isDateKey("2024-02-29")).toBe(true);
    for (const invalid of ["2025-02-29", "2024-02-30", "2024-13-01", "2024-01-00", "2024-1-1", "2024-01-01T00:00:00Z"]) {
      expect(isDateKey(invalid)).toBe(false);
    }
  });
});

describe("parseInventoryExport", () => {
  it("upgrades every v1 account without inventing a shard balance", () => {
    const row = snapshot();
    const legacy = {
      ...row,
      accounts: Object.fromEntries(accountIds.map((id, i) => [id, {
        silverWan: i + 1.125, dedicatedEggs: i, regularEggs: i + 1,
      }])),
    };
    const result = parseInventoryExport(JSON.stringify({ version: 1, snapshots: [legacy] }));
    for (const id of accountIds) row.accounts[id].innerShardCount = null;
    expect(result).toEqual({ version: 2, snapshots: [row] });
    expect(() => parseInventoryExport({ version: 2, snapshots: [legacy] })).toThrow();
    expect(() => parseInventoryExport({ version: 1, snapshots: [row] })).toThrow();
  });

  it("keeps the last same-day row in file order, sorts dates and isolates the result from input", () => {
    const first = snapshot();
    const replacement = snapshot();
    replacement.recordedAt = "2026-07-01T08:00:00Z";
    replacement.accounts.FC.silverWan = 25;
    const next = snapshot("2026-07-02");
    const result = parseInventoryExport({ version: 2, snapshots: [next, first, replacement] });
    expect(result.snapshots).toEqual([replacement, next]);
    replacement.accounts.FC.silverWan = 50;
    expect(result.snapshots[0].accounts.FC.silverWan).toBe(25);
  });

  it("rejects malformed input, unsupported formats, invalid dates and partial or unknown accounts", () => {
    const row = snapshot();
    for (const value of ["{", { version: 3, snapshots: [] }, { version: 2, snapshots: [], extra: true }]) {
      expect(() => parseInventoryExport(value)).toThrow();
    }
    for (const patch of [
      { effectiveDate: "2026-02-29" }, { recordedAt: "bad" }, { extra: true },
      { accounts: { FC: row.accounts.FC } }, { accounts: { ...row.accounts, other: row.accounts.FC } },
    ]) {
      expect(() => parseInventoryExport({ version: 2, snapshots: [{ ...row, ...patch }] })).toThrow();
    }
  });

  it("requires finite nonnegative balances, integer counts and no unknown fields", () => {
    for (const patch of [
      { silverWan: -1 }, { silverWan: Infinity }, { silverWan: "10" }, { regularEggs: 0.5 },
      { dedicatedEggs: -1 }, { innerShardCount: 0.5 }, { innerShardCount: NaN }, { extra: true },
    ]) {
      const row = snapshot();
      Object.assign(row.accounts.PT, patch);
      expect(() => parseInventoryExport({ version: 2, snapshots: [row] })).toThrow();
    }
  });
});
