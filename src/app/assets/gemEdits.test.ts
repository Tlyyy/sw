import { describe, expect, it } from "vitest";
import { reactive } from "vue";
import { catalog } from "../../data/catalog";
import { gemEffects } from "../../domain/gemEffects";
import type { EquipmentAsset } from "../../domain/types";
import { currentCatalog } from "../model";
import { adjustGem, changedGem, gemDraft, gemNames } from "./gemEdits";

const item = catalog.equipment[0];
const highest = catalog.gemUpgradeSteps.at(-1)!.to;

describe("装备宝石编辑", () => {
  it("未改动的装备不写入档案", () => {
    for (const row of catalog.equipment) {
      expect(gemNames).toContain(row.gem.name);
      expect(changedGem(row, gemDraft(row))).toBeUndefined();
    }
  });

  it("仅改效果或提升时保留缺失的进度和已确认的零", () => {
    for (const progress of [undefined, { required: 256 }, { current: 0, required: 256 }]) {
      const row: EquipmentAsset = { ...item, gem: { ...item.gem, progress } };
      const draft = gemDraft(row);
      expect(changedGem(row, draft)).toBeUndefined();
      expect(changedGem(row, { ...draft, effect: "新效果" })?.progress).toStrictEqual(progress);
      expect(changedGem(row, { ...draft, gain: "新提升" })?.progress).toStrictEqual({
        ...progress,
        gain: "新提升",
      });
    }
  });

  it("可清零或填满当前进度，不覆盖已记录效果和下次提升", () => {
    const draft = gemDraft(item);
    for (const current of [0, item.gem.progress!.required!]) {
      expect(changedGem(item, { ...draft, current })).toEqual({
        ...item.gem,
        progress: { ...item.gem.progress, current },
      });
    }
    expect(gemDraft(item)).toEqual(draft);
  });

  it("仅修改效果时，保存的进度独立于表单的响应式数据", () => {
    const row = reactive(item);
    const result = changedGem(row, { ...gemDraft(row), effect: "魔法+1280" })!;
    expect(structuredClone(result)).toEqual({ ...item.gem, effect: "魔法+1280" });
    expect(result.progress).not.toBe(item.gem.progress);
  });

  it("各部位的效果与原图记录一致，含易成长和半段", () => {
    for (const { gem, effects } of catalog.equipment) {
      const next = catalog.gemUpgradeSteps.find((step) => step.from === gem.level)?.to;
      expect(gemEffects(gem.name, gem.level, effects, next)).toEqual({
        effect: gem.effect,
        gain: gem.progress?.gain,
      });
    }
  });

  // The corresponding in-game screenshots are linked in README.md.
  it.each([
    { level: "12", gemName: "黑宝石", effects: [], effect: "速度+96", gain: "速度+2" },
    { level: "12★", gemName: "舍利子", effects: [], effect: "灵力+73" },
    { level: "12★★", gemName: "舍利子", effects: [], effect: "灵力+75" },
    { level: "12★★★", gemName: "月亮石", effects: ["易成长"], effect: "防御+183" },
    { level: "13", gemName: "舍利子", effects: [], effect: "灵力+78" },
    { level: "13", gemName: "舍利子", effects: ["易成长"], effect: "灵力+93", gain: "灵力+2" },
    { level: "13★", gemName: "黑宝石", effects: [], effect: "速度+106" },
    { level: "13★★", gemName: "黑宝石", effects: [], effect: "速度+108" },
    { level: "13★★★", gemName: "黑宝石", effects: ["易成长"], effect: "速度+132" },
    { level: "14", gemName: "舍利子", effects: ["易成长"], effect: "灵力+100" },
    { level: "14", gemName: "黑宝石", effects: [], effect: "速度+112", gain: "速度+2" },
    { level: "14", gemName: "月亮石", effects: [], effect: "防御+168", gain: "防御+3" },
    { level: "14★", gemName: "舍利子", effects: ["易成长"], effect: "灵力+102" },
    { level: "14★", gemName: "黑宝石", effects: ["易成长"], effect: "速度+136", gain: "速度+3" },
    { level: "14★★", gemName: "黑宝石", effects: ["易成长"], effect: "速度+139" },
    { level: "14★★★", gemName: "太阳石", effects: [], effect: "攻击+118", gain: "攻击+2" },
    { level: "14★★★★", gemName: "舍利子", effects: ["易成长"], effect: "灵力+108" },
    { level: "14★★★★★", gemName: "黑宝石", effects: [], effect: "速度+122" },
    { level: "14★★★★★", gemName: "黑宝石", effects: ["易成长"], effect: "速度+146" },
    { level: "14★★★★★", gemName: "太阳石", effects: [], effect: "攻击+122", gain: "攻击+2" },
    { level: "15", gemName: "黑宝石", effects: [], effect: "速度+124" },
    { level: "15", gemName: "红玛瑙", effects: [], effect: "气血+1085" },
    { level: "15", gemName: "舍利子", effects: ["易成长"], effect: "灵力+111" },
  ])("实机核对 $level $gemName $effect", ({ level, gemName, effects, effect, gain }) => {
    const draft = { ...gemDraft(item), level, gemName };
    adjustGem(item, draft, effects);
    expect(draft.effect).toBe(effect);
    if (gain !== undefined) expect(draft.gain).toBe(gain);
    const gem = changedGem(item, draft, effects)!;
    expect(gem.effect).toBe(effect);
    if (gain !== undefined) expect(gem.progress?.gain).toBe(gain);
  });

  it("130 级武器的神秘石从 13 段到 13★ 提升 32 点魔法", () => {
    const draft = { ...gemDraft(item), level: "13", gemName: "神秘石" };
    adjustGem(item, draft, []);
    expect(changedGem(item, draft, [])?.progress).toMatchObject({
      next: "13★",
      required: 1536,
      gain: "魔法+32",
    });
  });

  it("换宝石即算新属性，切回后恢复档案", () => {
    const draft = gemDraft(item);
    draft.gemName = "太阳石";
    adjustGem(item, draft);
    expect(draft).toMatchObject({ current: 0, effect: "攻击+76", gain: "攻击+4" });
    expect(changedGem(item, draft)).toMatchObject({
      name: draft.gemName,
      effect: "攻击+76",
      progress: { current: 0, gain: "攻击+4" },
    });
    draft.gemName = item.gem.name;
    adjustGem(item, draft);
    expect(draft).toEqual(gemDraft(item));
    expect(changedGem(item, draft)).toBeUndefined();
  });

  it("换段位按对应消耗计算，达到收录上限不带进度", () => {
    const draft = { ...gemDraft(item), level: "10" };
    adjustGem(item, draft);
    expect(changedGem(item, draft)?.progress).toMatchObject({ current: 0, required: 512, next: "10★★" });
    draft.gemName = "黑宝石";
    draft.level = highest;
    adjustGem(item, draft);
    const gem = changedGem(item, draft)!;
    expect(gem).toEqual({ name: "黑宝石", level: "15", effect: "速度+124" });
    const max = { ...item, gem };
    expect(changedGem(max, gemDraft(max))).toBeUndefined();
    expect(() => changedGem(max, { ...gemDraft(max), current: 1 })).toThrow("当前进度");
  });

  it("旧档案回填缺失属性，保留手动更正和进度，不改写记录", () => {
    const gear = catalog.equipment.find((row) => row.id === "LG1:equipment:衣服")!;
    const gem = {
      name: "舍利子",
      level: "11★★",
      effect: "待核对",
      progress: { current: 17, required: 1024, next: "12" },
    };
    const change = {
      id: "old",
      assetId: gear.id,
      label: "更正宝石",
      date: "2026-12-27",
      at: "2026-12-27T01:00:00Z",
      equipment: { gem },
    };
    const read = () => currentCatalog({ changes: [change] }).equipment.find((row) => row.id === gear.id)!;
    const restored = read();
    expect(restored.gem).toMatchObject({ effect: "灵力+82", progress: { current: 17, gain: "灵力+4" } });
    expect(changedGem(restored, gemDraft(restored))).toBeUndefined();
    expect(gem.effect).toBe("待核对");
    expect(gem.progress).not.toHaveProperty("gain");
    gem.effect = "手动修正";
    expect(read().gem).toMatchObject({ effect: "手动修正", progress: { gain: "灵力+4" } });
    expect(changedGem(restored, { ...gemDraft(restored), current: 21, gain: "手填" })?.progress)
      .toMatchObject({ current: 21, gain: "手填" });
  });

  it("六种宝石切换任意有效段位都自动填值，收录上限不产生提升", () => {
    for (const gemName of gemNames) {
      for (const { to: level } of catalog.gemUpgradeSteps) {
        const draft = { ...gemDraft(item), gemName, level };
        adjustGem(item, draft);
        expect(draft.effect).toMatch(/^.+\+\d+$/);
        if (level === highest) expect(draft.gain).toBe("");
        else expect(draft.gain).toMatch(/^.+\+\d+$/);
      }
    }
  });

  it("拒绝空输入、负数、小数、超限和未知选项", () => {
    const draft = gemDraft(item);
    // Vue's number modifier returns an empty string when a number input is cleared.
    for (const current of ["", null, NaN, -1, 1.5, item.gem.progress!.required! + 1]) {
      expect(() => changedGem(item, { ...draft, current: current as number })).toThrow("当前进度");
    }
    expect(() => changedGem(item, { ...draft, gemName: "" })).toThrow("宝石");
    expect(() => changedGem(item, { ...draft, level: "15★" })).toThrow("段位");
    expect(gemEffects("太阳石", "15★", [])).toBeUndefined();
    expect(gemEffects("太阳石", "16", [])).toBeUndefined();
  });
});
