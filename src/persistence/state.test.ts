import { describe, expect, it } from "vitest";
import { catalog } from "../data/catalog";
import { parseEntries, parseSettingsState } from "./state";

const marketNames = catalog.gemMarketSnapshots.at(-1)!.items.map((item) => item.name);
const history = {
  id: "current",
  capturedAt: "2026-07-23T01:00:00Z",
  source: "manual",
  items: marketNames.map((name) => ({ name, price: 50 })),
};
const settings = {
  version: 4,
  settings: catalog.beastConfig.taskDefaultSettings,
  overrides: { "LG1:horse:skin": { done: true } },
  gemPriceOverrides: {},
  gemPriceHistory: [history],
  gemPlan: { targetLevel: "13", weeklyIncomeWan: 88 },
};

describe("计划与行情校验", () => {
  it("完整保留设置并拒绝不支持的版本和缺失的设置", () => {
    expect(parseSettingsState(settings, marketNames)).toEqual(settings);
    for (const patch of [{ version: 2 }, { version: 5 }, { gemPlan: undefined }, { settings: {} }])
      expect(() => parseSettingsState({ ...settings, ...patch }, marketNames)).toThrow();
  });

  it("拒绝重复、未知或不完整的行情", () => {
    for (const patch of [
      { gemPriceOverrides: { 错误: 1 } },
      { gemPriceHistory: [history, history] },
      { gemPriceHistory: [{ ...history, items: history.items.slice(1) }] },
      { gemPriceHistory: [{ ...history, items: history.items.map(() => history.items[0]) }] },
    ])
      expect(() => parseSettingsState({ ...settings, ...patch }, marketNames)).toThrow(/行情/);
  });
});

describe("统一流水校验", () => {
  const leg = {
    kind: "expense",
    resources: { silverWan: 10, dedicatedEggs: 0, regularEggs: 0, innerShards: 0 },
  };
  const entry = {
    id: "entry-1",
    accountId: "FC",
    effectiveDate: "2026-07-23",
    status: "confirmed",
    occurredAt: "2026-07-23T01:00:00Z",
    recordedAt: "2026-07-23T01:01:00Z",
    legs: [leg],
  };
  it("拒绝重复流水、无效日期与残缺转账", () => {
    expect(() => parseEntries([entry, entry])).toThrow(/编号重复/);
    expect(() => parseEntries([{ ...entry, effectiveDate: "2026-99-99" }])).toThrow();
    expect(() => parseEntries([{ ...entry, groupId: "paired" }])).toThrow(/转账/);
    expect(() =>
      parseEntries([{ ...entry, groupId: "paired", legs: [{ ...leg, kind: "transfer-out" }] }]),
    ).toThrow("账号转移的两端不完整");
  });
});
