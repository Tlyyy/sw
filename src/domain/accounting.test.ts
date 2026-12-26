import { describe, expect, it } from "vitest";
import { parseAccountingState } from "../persistence/state";
import type { AccountingEntry, AccountingResources } from "./accounting";

const resources: AccountingResources = { silverWan: 12.125, dedicatedEggs: 1, regularEggs: 2, innerShards: null };
const entry: AccountingEntry = {
  id: "a",
  accountId: "FC",
  effectiveDate: "2026-07-13",
  occurredAt: "2026-07-13T10:00:00Z",
  recordedAt: "2026-07-15T08:00:00Z",
  taskId: "task-1",
  status: "confirmed",
  legs: [
    { kind: "expense", resources, note: "消耗" },
    { kind: "adjustment-increase", resources: { ...resources, innerShards: 0 } },
  ],
};

describe("historical accounting entries", () => {
  it("preserves both timestamps, task links, notes and unknown versus zero shard balances", () => {
    const state = { version: 1, entries: [entry] };
    expect(parseAccountingState(JSON.stringify(state))).toEqual(state);
  });

  it("requires paired transfer corrections to agree on status, amounts, accounts and time", () => {
    const out: AccountingEntry = { ...entry, groupId: "pair", status: "void", legs: [{ kind: "transfer-out", resources }] };
    const into: AccountingEntry = {
      ...out, id: "b", accountId: "PT", recordedAt: "2026-07-15T08:01:00Z", legs: [{ kind: "transfer-in", resources }],
    };
    const parse = (other: AccountingEntry) => parseAccountingState({ version: 1, entries: [other, out] });
    expect(parse(into).entries).toEqual([out, into]);
    expect(() => parse({ ...into, accountId: out.accountId })).toThrow();
    expect(() => parse({ ...into, status: "confirmed" })).toThrow();
    expect(() => parse({ ...into, occurredAt: "2026-07-13T10:01:00Z" })).toThrow();
    expect(() => parse({ ...into, legs: [{ kind: "transfer-in", resources: { ...resources, silverWan: 0 } }] })).toThrow();
  });
});
