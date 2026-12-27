import { describe, expect, it } from "vitest";
import { catalog } from "../../data/catalog";
import { equipmentGoals, gemProgress } from "../goals/gems";
import { settle } from "../goals/transactions";
import { blankBook, currentCatalog, stamp, voidMovement, type AssetChange } from "../model";
import { GemSyncConflict, pendingGems, planGemSync } from "./gemSync";

const date = "2025-12-27";
const at = stamp(date, "09:00");
function edit(id: string, slot = 0, count = 1): AssetChange {
  const gear = catalog.equipment[slot];
  return { id, date, at, label: "更正宝石", assetId: gear.id, equipment: { gem: gemProgress(catalog, gear, count) } };
}

function settlement() {
  const book = blankBook();
  settle(book, equipmentGoals(catalog, {}, "13")[0], {
    date, time: "09:00", count: 2, silver: 3, regular: 0, dedicated: 0, zero: false, complete: true, note: "镶嵌",
  }, date);
  return book;
}

describe("按装备同步宝石", () => {
  it("批改只传本次的宝石，保留每端独立的存量档案、设置和附件", () => {
    const remote = { ...blankBook(), sources: [{ at, origin: "导入", raw: "原文" }] };
    remote.forecast = "7";
    remote.changes.push({ id: "pet", date, at, assetId: catalog.pets[0].id, label: "备注" });
    const before = blankBook();
    before.changes.push(edit("old", 4));
    const local = structuredClone(before);
    local.forecast = "manual";
    const single = edit("single", 2);
    single.equipment!.name = "同步新名称";
    local.changes.push(single, edit("batch"), { ...remote.changes[0], id: "note" });
    const pending = pendingGems(before, local, ["single"]);
    expect(pending).toEqual(["single", "batch"]);
    const { local: kept, upload } = planGemSync(local, remote, pending);
    expect(kept).toBe(local);
    expect(upload).toEqual({ ...remote, changes: [...remote.changes, single, edit("batch")] });
    expect(remote.changes).toHaveLength(1);
    expect(local.changes).toHaveLength(4);
  });

  it("不同部位并发可合并，重试不重复写入，同一部位连续编辑仍按原顺序", () => {
    const local = blankBook(), remote = blankBook();
    local.changes.push(edit("a"), edit("b", 0, 3));
    remote.changes.push(edit("c", 1));
    const { local: updated, upload } = planGemSync(local, remote, ["b", "a"]);
    expect(upload!.changes.map((c) => c.id)).toEqual(["c", "a", "b"]);
    expect(updated).toEqual(upload);
    expect(currentCatalog(updated).equipment).toEqual(currentCatalog(upload!).equipment);
    expect(planGemSync(local, upload!, ["a", "b"])).toEqual({ local: updated });
    expect(planGemSync(updated, upload!, [])).toEqual({ local: updated });
    expect(local.changes).toHaveLength(2);
  });

  it("同部位分叉、同编号异内容和缺失队列均停止同步", () => {
    const local = blankBook(), remote = blankBook();
    local.changes.push(edit("a"));
    remote.changes.push(edit("c", 0, 2));
    for (const pending of [[], ["a"], ["unknown"]])
      expect(() => planGemSync(local, remote, pending)).toThrow(GemSyncConflict);
    remote.changes[0].id = "a";
    expect(() => planGemSync(local, remote, ["a"])).toThrow(GemSyncConflict);
    remote.changes = [];
    local.changes.push(edit("b", 0, 3));
    expect(() => planGemSync(local, remote, ["b"])).toThrow(GemSyncConflict);
  });

  it("独立的改名、耐久和旧设置各自保留，宝石仍双向同步", () => {
    const local = blankBook(), remote = blankBook();
    const name = { ...edit("name"), equipment: { name: "本机改名" } };
    const repair = { ...edit("repair"), equipment: { durability: 321 } };
    Object.assign(remote.settings, { taskCompletions: [], silverExpenses: [] });
    local.settings.gemPlan.targetLevel = "14";
    local.changes.push(name, edit("up"));
    remote.changes.push(repair);
    const { upload } = planGemSync(local, remote, ["up"]);
    expect(upload).toEqual({ ...remote, changes: [repair, edit("up")] });
    const other = blankBook();
    other.changes.push(name);
    expect(planGemSync(other, upload!, []).local.changes).toEqual([name, edit("up")]);
  });

  it("易成长不同或同一笔编辑会覆盖另一端改名时，停止同步", () => {
    const local = blankBook(), remote = blankBook();
    const effects = catalog.equipment[0].effects.includes("易成长") ? [] : ["易成长"];
    remote.changes.push({ ...edit("growth"), equipment: { effects } });
    local.changes.push(edit("a"));
    expect(() => planGemSync(local, remote, ["a"])).toThrow(GemSyncConflict);
    remote.changes[0].equipment = { name: "云端新名称" };
    local.changes[0].equipment!.name = "本机新名称";
    expect(() => planGemSync(local, remote, ["a"])).toThrow(GemSyncConflict);
  });

  it("镶嵌、关联支出和撤销同时上传，其他设备可自动接收", () => {
    const local = settlement();
    const pending = pendingGems(blankBook(), local);
    const cloud = planGemSync(local, blankBook(), pending).upload!;
    expect(cloud).toEqual(local);
    expect(planGemSync(blankBook(), cloud, [])).toEqual({ local });
    voidMovement(local, local.entries[0].id);
    expect(pendingGems(cloud, local)).toEqual(pending);
    const next = planGemSync(local, cloud, pending).upload!;
    expect(next).toEqual(local);
    expect(planGemSync(cloud, next, [])).toEqual({ local });
    expect(planGemSync(local, next, pending)).toEqual({ local });
    expect(cloud.entries[0].status).toBe("confirmed");
  });

  it("不撤销有后续进度的流水，也不复用冲突流水编号", () => {
    const local = settlement();
    const pending = pendingGems(blankBook(), local);
    const remote = structuredClone(local);
    remote.entries[0].note = "另一笔开销";
    expect(() => planGemSync(local, remote, pending)).toThrow(GemSyncConflict);
    const newer = structuredClone(local);
    newer.changes.push(edit("later"));
    voidMovement(local, local.entries[0].id);
    expect(() => planGemSync(local, newer, pending)).toThrow(GemSyncConflict);
  });

  it("离线连续撤销时可一次性同步同一部位的多笔镶嵌", () => {
    const remote = settlement();
    settle(remote, equipmentGoals(currentCatalog(remote), {}, "13")[0], {
      date, time: "10:00", count: 4, silver: 1, regular: 0, dedicated: 0, zero: false, complete: true, note: "",
    }, date);
    const local = structuredClone(remote);
    for (const entry of [...local.entries].reverse()) voidMovement(local, entry.id);
    const pending = pendingGems(remote, local);
    expect(pending).toHaveLength(2);
    expect(planGemSync(local, remote, pending).upload).toEqual(local);
    expect(planGemSync(remote, local, [])).toEqual({ local });
  });
});
