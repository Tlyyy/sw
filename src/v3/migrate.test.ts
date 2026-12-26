import { describe, expect, it } from "vitest";
import type { AccountingEntry } from "../domain/accounting";
import type { InventorySnapshot, TaskCompletionRecord } from "../domain/types";
import { hashWorkspaceContent } from "../sync/crypto";
import { blankBook, currentCatalog, type Book } from "./model";
import { pack, readLegacy, unpack } from "./migrate";

const day = "2026-07-20",
  at = day + "T03:00:00Z";
const balance = { dedicatedEggs: 1, regularEggs: 2, silverWan: 8, innerShardCount: 3 };
const point: InventorySnapshot = {
  effectiveDate: day,
  recordedAt: at,
  accounts: { FC: balance, LG1: balance, LG2: balance, PT: balance, MYT: balance },
};
const entry: AccountingEntry = {
  id: "expense-1",
  accountId: "FC",
  effectiveDate: day,
  occurredAt: at,
  recordedAt: at,
  legs: [{ kind: "expense", resources: { dedicatedEggs: 0, regularEggs: 0, innerShards: 0, silverWan: 3 } }],
  note: "修理",
  status: "confirmed",
};
const expense = { id: "x", effectiveDate: day, recordedAt: at, amountWan: 3, note: "修理" };
const task: TaskCompletionRecord = {
  accountId: "FC",
  taskId: "FC:snake1:skin",
  completedOn: day,
  recordedAt: at,
  actionLabel: "皮肤",
  typeLabel: "隐攻蛇",
  taskKind: "确认",
  resourceKind: "eggs",
  resourceAmount: 40,
  silverSpentWan: 0,
};
const parts = (values: Record<string, unknown>) =>
  JSON.stringify({
    format: "sw-partitions",
    parts: Object.fromEntries(Object.entries(values).map(([name, v]) => ["sw.app." + name, JSON.stringify(v)])),
  });

function populated(): Book {
  const book = blankBook();
  book.forecast = "manual";
  book.snapshots = [point];
  book.entries = [entry];
  book.settings.gemPlan = { targetLevel: "14", weeklyIncomeWan: 19 };
  book.changes = [{ id: "c1", assetId: "FC:pet:01", date: day, at, label: "更正", pet: { level: 138 } }];
  book.sources = [{ at, origin: "旧文", raw: "保留此原文" }];
  return book;
}
function oldWorkspace() {
  const b = blankBook();
  return {
    version: 2,
    format: "sw-workspace-backup",
    exportedAt: at,
    ui: b.ui,
    settings: b.settings,
    publish: b.publish,
    inventory: { version: 2, snapshots: [point] },
    accounting: { version: 1, entries: [] as AccountingEntry[] },
  };
}

describe("旧浏览器分区", () => {
  it("部分合入稀疏 v2 设置时不让默认值覆盖当前蛋价、每周资源或宝石计划", async () => {
    const current = populated();
    Object.assign(current.settings.settings, { eggPriceWan: 7.8, weeklySilverWan: 123, weeklyRegularEggs: 8 });
    const original = structuredClone(current);
    const raw = parts({ "settings.v2": { version: 2, settings: { weeklyEggs: 7.5 } } });
    const merged = await unpack(raw, "分区", current);
    expect(merged.settings.settings).toEqual({ ...original.settings.settings, weeklyEggs: 7.5 });
    expect(merged.settings.gemPlan).toEqual(original.settings.gemPlan);
    expect(current).toEqual(original);
    expect(await unpack(raw, "再次合入", merged)).toEqual(merged);
  });

  it("部分导入保留显式零值和新目标，只有任务标记时不重置参数", async () => {
    const current = populated();
    const gemPlan = { targetLevel: "13", weeklyIncomeWan: 0 };
    const raw = parts({ "settings.v2": { version: 2, settings: { weeklySilverWan: 0 }, gemPlan } });
    const merged = await unpack(raw, "分区", current);
    expect(merged.settings.settings).toEqual({ ...current.settings.settings, weeklySilverWan: 0 });
    expect(merged.settings.gemPlan).toEqual(gemPlan);
    const flags = parts({ "settings.v2": { version: 2, overrides: { [task.taskId]: { done: true } } } });
    const result = await unpack(flags, "分区", merged);
    expect(result.settings.settings).toEqual(merged.settings.settings);
    expect(result.settings.gemPlan).toEqual(gemPlan);
    expect(result.settings.overrides[task.taskId].done).toBe(true);
  });

  it("仅迁移 UI 和发布草稿时保留其他分区、成长记录和归档原文，不触碰来源", async () => {
    const current = populated();
    const raw = parts({ "ui.v1": { recentAccount: "PT" }, "publish.v1": { draft: "手改草稿" } });
    const result = await unpack(raw, "本机", current);
    expect(result.ui.recentAccount).toBe("PT");
    expect(result.publish.draft).toBe("手改草稿");
    for (const k of ["entries", "snapshots", "settings", "forecast", "changes"] as const) {
      expect(result[k]).toEqual(current[k]);
    }
    expect(result.sources.map((s) => s.raw)).toEqual(["保留此原文", raw]);
    expect(current).toEqual(populated());
    const again = await unpack(raw, "再次迁移", result);
    expect(again).toEqual(result);
  });

  it("选择最高版本，原文包含完整 recovery 值，但没有登录状态", async () => {
    const data: Record<string, string> = {
      "sw.app.ui.v1": JSON.stringify({ recentAccount: "FC" }),
      "sw.app.ui.v2": JSON.stringify({ ...blankBook().ui, recentAccount: "LG1" }),
      "sw.app.ui.v2.recovery.123": "{损坏的 JSON",
      "sw.appearance.preference.v1": "dark",
      "sw.credentials": "do-not-read",
    };
    const storage = {
      length: Object.keys(data).length,
      key: (i: number) => Object.keys(data)[i],
      getItem: (key: string) => data[key],
    } as Storage;
    const raw = readLegacy(storage)!;
    expect(raw).not.toContain("do-not-read");
    const b = await unpack(raw, "本机");
    expect(b.ui.recentAccount).toBe("LG1");
    expect(b.sources[0].raw).toBe(raw);
    expect(raw).toContain("{损坏的 JSON");
  });

  it("拒绝无有效分区、未知版本、损坏的高版本与覆盖手改草稿", async () => {
    for (const raw of [
      parts({ "foo.v1": {} }),
      parts({ "ui.v1.recovery.3": {} }),
      parts({ "ui.v9": {} }),
      parts({ "settings.v2": { version: 2 }, "settings.v4": null }),
    ]) {
      await expect(unpack(raw, "分区", populated())).rejects.toThrow();
    }
    const b = populated();
    b.publish.draft = "当前手改稿";
    await expect(unpack(parts({ "publish.v1": { draft: "新稿" } }), "分区", b)).rejects.toThrow("先导出");
  });

  it("旧版只有完成标记时还原档案，不杜撰时间和消费", async () => {
    const raw = parts({ "settings.v2": { version: 2, overrides: { [task.taskId]: { done: true } } } });
    const b = await unpack(raw, "旧版");
    expect(currentCatalog(b).pets.find((p) => p.id === "FC:pet:13")?.beastProgress?.skin).toBe(true);
    expect(b.entries).toHaveLength(0);
    expect(b.changes).toHaveLength(0);
  });

  it("同日库存冲突、流水重复或资产关联冲突时拒绝部分合入", async () => {
    const current = populated();
    const duplicate = { ...entry, id: "copy" };
    const settings = { ...blankBook().settings, taskCompletions: [task] };
    current.changes[0].assetId = "FC:pet:13";
    for (const raw of [
      parts({ "inventory.v2": { version: 2, snapshots: [{ ...point, recordedAt: day + "T04:00Z" }] } }),
      parts({ "accounting.v1": { version: 1, entries: [duplicate] } }),
      parts({ "accounting.v1": { version: 1, entries: [{ ...entry, note: "不同花费" }] } }),
      parts({ "settings.v4": settings }),
    ]) {
      await expect(unpack(raw, "本机", current)).rejects.toThrow("先导出");
    }
    expect(current.entries).toEqual([entry]);
    expect(current.changes[0].label).toBe("更正");
  });
});

describe("旧账本与新版归档", () => {
  it("还原旧版 v1 工作区和未归属支出，旧库存缺少碎片时保留未知", async () => {
    const { accounting: _unused, ...v1 } = oldWorkspace();
    const { innerShardCount: _unknown, ...legacy } = balance;
    const accounts = Object.fromEntries(Object.keys(point.accounts).map((k) => [k, legacy]));
    v1.settings.silverExpenses = [expense, expense];
    v1.settings.taskCompletions = [task, task];
    const b = await unpack(
      JSON.stringify({
        ...v1,
        version: 1,
        inventory: { version: 1, snapshots: [{ ...point, accounts }] },
      }),
      "旧版",
    );
    expect(b.snapshots[0].accounts.FC.innerShardCount).toBeNull();
    expect(b.unassigned).toEqual([expense]);
    expect(b.entries).toHaveLength(1);
    expect(b.entries[0].legs[0].resources.dedicatedEggs).toBe(40);
    expect(b.changes[0].entryId).toBe(b.entries[0].id);
  });

  it("同编号相同内容去重，冲突编号拒绝导入，不复活已撤销的旧支出", async () => {
    const old = oldWorkspace();
    const materialized = { ...entry, id: "legacy-silver-expense:x", status: "void" as const };
    old.accounting.entries = [materialized, materialized];
    old.settings.silverExpenses = [expense];
    const b = await unpack(JSON.stringify(old), "旧版");
    expect(b.entries).toEqual([materialized]);
    expect(b.unassigned).toHaveLength(0);
    old.settings.silverExpenses = [{ ...expense, accountId: "PT" }];
    await expect(unpack(JSON.stringify(old), "旧版")).rejects.toThrow("旧支出编号");
    old.accounting.entries[1] = { ...materialized, status: "confirmed" };
    await expect(unpack(JSON.stringify(old), "旧版")).rejects.toThrow("流水编号");
  });

  it("完成关联同账号已确认的流水，不能绑定作废记录或追加虚构流水", async () => {
    const old = oldWorkspace();
    const confirmed = { ...entry, taskId: task.taskId };
    const cancelled = { ...confirmed, id: "z", status: "void" as const };
    old.accounting.entries = [confirmed, cancelled];
    old.settings.taskCompletions = [task];
    const b = await unpack(JSON.stringify(old), "旧版");
    expect(b.entries).toHaveLength(2);
    expect(b.changes[0].entryId).toBe(confirmed.id);
    old.accounting.entries = [cancelled];
    const voided = await unpack(JSON.stringify(old), "旧版");
    expect(voided.entries).toEqual([cancelled]);
    expect(voided.changes[0].entryId).toBeUndefined();
    old.accounting.entries = [{ ...confirmed, accountId: "MYT" }];
    await expect(unpack(JSON.stringify(old), "旧版")).rejects.toThrow("所属账号");
  });

  it("三种导入入口均拒绝同一文件的重复库存日期", async () => {
    const old = oldWorkspace();
    old.inventory.snapshots.push(point);
    for (const raw of [
      JSON.stringify(old),
      JSON.stringify(old.inventory),
      parts({ "inventory.v2": old.inventory }),
    ]) {
      await expect(unpack(raw, "旧版")).rejects.toThrow("同日库存");
    }
  });

  it("新版导出可无损恢复，拒绝篡改或字段缺失的新版归档", async () => {
    const archived = await pack(populated());
    const raw = JSON.stringify(archived);
    expect(await unpack(raw, "恢复")).toEqual(archived.book);
    const broken = JSON.parse(raw);
    broken.book.entries = [];
    await expect(unpack(JSON.stringify(broken), "恢复")).rejects.toThrow("校验");
    broken.book.ui = {};
    broken.digest = await hashWorkspaceContent(broken.book);
    await expect(unpack(JSON.stringify(broken), "恢复")).rejects.toThrow("核对原文");
  });
});
