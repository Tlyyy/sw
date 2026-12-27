import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalog } from "../../data/catalog";
import { type InventorySnapshot } from "../../domain/types";
import { blankBook, currentCatalog, stamp, validateBook, voidMovement } from "../model";
import { overview, plan, progressOf } from "./engine";
import { equipmentTotal, gemProgress, priceAverages } from "./gems";
import { forecast } from "./forecast";
import { settle, updateMarket, type Actual } from "./transactions";

const today = "2026-08-30";
const balance = (silverWan: number) => ({ silverWan, dedicatedEggs: 0, regularEggs: 0, innerShardCount: 0 });
function point(date: string, value: number): InventorySnapshot {
  return {
    effectiveDate: date,
    recordedAt: stamp(date, "08:00"),
    accounts: { FC: balance(value), PT: balance(0), MYT: balance(0), LG1: balance(0), LG2: balance(0) },
  };
}
const actual: Actual = {
  date: today,
  time: "10:00",
  count: 15,
  note: "实付",
  dedicated: 0,
  regular: 0,
  silver: 7.32,
  complete: true,
  zero: false,
};

describe("目标预算", () => {
  it("按部位计算宝石完成率，已超出目标的宝石不能填补其他部位的缺口", () => {
    const account = plan(blankBook(), today, "9").accounts[0];
    expect(progressOf(account, "beast")).toMatchObject({ done: account.done, total: account.stages });
    const total = account.items.reduce((sum, item) => sum + item.goal, 0);
    expect(progressOf(account, "gem")).toEqual({ done: total, total, percent: 100 });
    expect(progressOf({ ...account, gap: 1 }, "gem")).toEqual({ done: total - 1, total, percent: 99 });
  });
  it("根据神兽资料列出缺项，继承原有标识、完成标记和自定义价格", () => {
    const book = blankBook();
    const initial = plan(book, today);
    const rows = initial.accounts.flatMap((a) => a.beasts.flatMap((b) => b.pending.map((g) => g.task)));
    expect(rows.reduce((n, t) => n + t.eggCount, 0)).toBe(1560);
    expect(rows.filter((t) => t.kind === "预估").reduce((n, t) => n + t.priceWan, 0)).toBe(1850);
    expect(rows.filter((t) => t.kind === "确认").reduce((n, t) => n + t.priceWan, 0)).toBe(8680);
    expect(rows.find((t) => t.id === "FC:horse:innerDan")?.shardCount).toBe(50);
    expect(rows.some((t) => t.id === "FC:snake2:skin")).toBe(false);
    expect(rows.some((t) => t.id === "LG1:snake1:advance2")).toBe(false);
    book.settings.overrides = {
      "FC:snake1:skin": { done: true },
      "FC:horse:innerDan": { done: true },
      "FC:horse:book": { priceWan: 142 },
    };
    const fc = plan(book, today).accounts[0];
    expect(fc.done).toBe(initial.accounts[0].done + 2);
    expect(fc.stages).toBe(initial.accounts[0].stages);
    expect(fc.need.eggs).toBe(initial.accounts[0].need.eggs - 40);
    expect(fc.need.shards).toBe(0);
    expect(fc.beasts.flatMap((b) => b.pending).find((row) => row.task.id === "FC:horse:book")?.wan).toBe(142);
  });

  it("近三十天按上海自然日取最后一份行情，缺样本时不计算均值", () => {
    const quote = (capturedAt: string, price: number) => ({
      capturedAt,
      price,
      source: "manual" as const,
      id: capturedAt,
      items: [{ name: "太阳石", price }],
    });
    const sameDay = [quote("2026-08-30T09:00:00Z", 900), quote("2026-08-29T16:01:00Z", 700)];
    expect(priceAverages(sameDay, today).averages.size).toBe(0);
    const result = priceAverages(
      [
        ...sameDay,
        quote("2026-07-31T16:00:00Z", 800),
        quote("2026-07-31T15:59:59Z", 100),
        quote("2026-08-30T16:00:00Z", 1200),
      ],
      today,
    );
    expect(result.days).toBe(2);
    expect(result.averages.get("太阳石")).toBe(850);
  });
  it("区分库存缺失和已录 0，不能拿其他号的银子完成本号任务", () => {
    const book = blankBook();
    expect(overview(book, today).next).toHaveLength(0);
    expect(plan(book, today).accounts.every((a) => a.estimate.gap === null && a.weekly === null)).toBe(true);
    book.snapshots.push(point(today, 5000));
    expect(overview(book, today).next.map((a) => a.accountId)).toEqual(["FC"]);
    expect(plan(book, today).accounts[1].estimate.gap).toBeGreaterThan(0);
    expect(book.entries).toHaveLength(0);
  });

  it("按核算覆盖天数折算，手填预算独立生效", () => {
    const book = blankBook();
    book.snapshots = [point("2026-08-01", 0), point("2026-08-28", 27), point(today, 31)];
    book.forecast = "7";
    const fc = plan(book, today).accounts[0];
    expect(fc.rates["7"]).toEqual({ days: 2, income: 4, weekly: 14 });
    expect(fc.rates["30"]).toMatchObject({ days: 29, income: 31 });
    expect(fc.weekly).toBe(14);
    book.forecast = "manual";
    book.settings.gemPlan.weeklyIncomeWan = 10;
    expect(plan(book, today).accounts[0].weekly).toBe(10);
  });

  it("神兽优先，已用银子和周预算不能再次拨给宝石", () => {
    const need = { beasts: 140, gems: 120, eggs: 0, shards: 0 };
    const rates = { silver: 40, eggs: 0, shards: 0, eggPrice: 5.5 };
    expect(forecast(need, balance(100), rates)).toMatchObject({ beastWeeks: 1, weeks: 4, gap: 160 });
    expect(forecast(need, balance(100), { ...rates, silver: 0 }).weeks).toBeNull();
    expect(forecast(need, balance(-1), rates).weeks).toBeNull();
    // 先花 100 万买齐 20 个蛋，之后的蛋不能返还已经支出的银子。
    expect(
      forecast({ ...need, beasts: 0, eggs: 20 }, balance(100), { ...rates, eggPrice: 5, eggs: 20 }),
    ).toMatchObject({ beastWeeks: 0, weeks: 3 });
  });

  it("蛋优先抵扣，等待自然获得的蛋也能满足需求，未知碎片不假定为零", () => {
    const need = { beasts: 0, gems: 0, eggs: 30, shards: 0 };
    const rates = { silver: 0, eggs: 4, shards: 1, eggPrice: 5.5 };
    const inv = { ...balance(11), regularEggs: 14, dedicatedEggs: 6 };
    expect(forecast(need, inv, rates)).toMatchObject({ eggs: 10, gap: 44, weeks: 2 });
    expect(forecast({ ...need, shards: 3 }, { ...inv, innerShardCount: null }, rates).weeks).toBeNull();
    expect(forecast({ ...need, shards: 3 }, inv, rates).weeks).toBe(3);
  });

  it("FC 只剩皮肤时，立即补购的银子缺口和等待产出的周数分别核算", () => {
    const book = blankBook();
    book.snapshots = [point(today, 195)];
    book.settings.overrides["FC:snake1:skin"] = { done: true };
    for (const action of ["innerDan", "book", "ornament", "advance1", "advance2", "strengthen"])
      book.settings.overrides["FC:horse:" + action] = { done: true };
    const fc = plan(book, today).accounts[0];
    const horse = fc.beasts.find((b) => b.pet.beastType === "horse")!;
    expect(horse).toMatchObject({ stages: 7, done: 6, percent: 86, pet: { role: { primary: "已打书" } } });
    expect(horse.completed).toEqual(["换神兽内丹", "打书", "饰品", "进阶1", "进阶2", "马强化"]);
    expect(horse.pending.map((g) => g.task.actionKey)).toEqual(["skin"]);
    expect(fc.estimate).toMatchObject({ eggs: 40, beastCost: 220, beastGap: 25, beastWeeks: 2 });
    expect(fc.estimate.gap).toBeGreaterThan(25);
    book.snapshots[0].accounts.FC!.regularEggs = 5;
    expect(plan(book, today).accounts[0].estimate).toMatchObject({
      eggs: 35,
      beastCost: 192.5,
      beastGap: 0,
      beastWeeks: 0,
    });
  });
});

describe("实际进度", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(today + "T15:30:00+08:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it("拒绝未来的养成时间，不留下支出或成长记录", () => {
    const book = blankBook();
    const goal = plan(book, today).accounts[0].items[0];
    expect(() => settle(book, goal, { ...actual, time: "15:31" }, today)).toThrow("晚于当前时间");
    expect(book).toEqual(blankBook());
  });

  it("打书完成和撤销只改变对应神兽，不能连带跳过换内丹", () => {
    const book = blankBook();
    const horse = () => plan(book, today).accounts[0].beasts.find((b) => b.pet.beastType === "horse")!;
    const before = horse();
    const goal = before.pending.find((g) => g.task.actionKey === "book")!;
    settle(book, goal, actual, today);
    const after = horse();
    expect(after.done).toBe(before.done + 1);
    expect(after.stages).toBe(before.stages);
    expect(after.pet.role.primary).toBe("已打书");
    expect(after.pet.searchText).not.toContain("待打书");
    expect(after.pet.skills).toEqual(before.pet.skills);
    expect(after.pending.find((g) => g.task.actionKey === "innerDan")?.task.shardCount).toBe(50);
    expect(after.pet.beastCost?.estimates.some((r) => r.key === "book")).toBe(false);
    voidMovement(book, book.entries[0].id);
    expect(horse().pet.role.primary).toBe("待打书");
    expect(horse().completed).not.toContain("打书");
    expect(horse().pending.some((g) => g.task.actionKey === "book")).toBe(true);
  });

  it("神兽技能更新后保留已记打书和内丹次数，使用新技能定位", () => {
    const book = blankBook();
    book.settings.overrides["FC:horse:book"] = { done: true };
    book.settings.overrides["FC:horse:innerDan"] = { done: true };
    book.changes.push({
      id: "skills",
      assetId: "FC:pet:21",
      date: today,
      at: stamp(today, "10:00"),
      label: "更新技能",
      pet: { skills: ["高级必杀", "高级吸血", "高级连击", "高级强力", "高级偷袭"] },
    });
    const horse = plan(book, today).accounts[0].beasts.find((b) => b.pet.beastType === "horse")!;
    expect(horse.pet.role.primary).toBe("全力单攻");
    expect(horse.completed).toEqual(["换神兽内丹", "打书"]);
    expect(horse.stages).toBe(7);
  });

  it("按任务 ID 结算一次，同步更新档案、可用资源与统一流水，可撤销重记", () => {
    const book = blankBook();
    book.snapshots = [point(today, 200)];
    const fc = plan(book, today).accounts[0];
    const g = fc.beasts.flatMap((b) => b.pending).find((g) => g.task.eggCount)!;
    expect(g.task.id).toBe(`FC:${g.pet.beastType}:${g.task.actionKey}`);
    settle(book, g, actual, today);
    expect(book.settings.overrides[g.task.id]?.done).toBe(true);
    expect(book.entries[0].legs[0].resources.silverWan).toBe(7.32);
    expect(book.changes[0]).toMatchObject({
      entryId: book.entries[0].id,
      taskId: g.task.id,
      assetId: g.pet.id,
    });
    expect(plan(book, today).accounts[0].balance?.silverWan).toBe(192.68);
    expect(plan(book, today).accounts[0].done).toBe(fc.done + 1);
    expect(() => settle(book, g, actual, today)).toThrow();
    validateBook(book);
    voidMovement(book, book.entries[0].id);
    expect(plan(book, today).accounts[0].done).toBe(fc.done);
    settle(book, g, { ...actual, time: "09:00" }, today);
    expect(plan(book, today).accounts[0].done).toBe(fc.done + 1);
    book.changes.push({
      id: "fix",
      date: today,
      at: stamp(today, "11:00"),
      label: "阶段纠正",
      assetId: g.pet.id,
      pet: { beastProgress: { [g.task.actionKey]: false } },
    });
    expect(plan(book, today).accounts[0].done).toBe(fc.done);
    expect(book.entries[1].status).toBe("confirmed");
  });

  it("洗护符分次记录，只在洗成时完成，未填实付不能从预算推算", () => {
    const book = blankBook();
    const g = plan(book, today)
      .accounts.flatMap((a) => a.beasts.flatMap((b) => b.pending))
      .find((g) => g.task.actionKey === "talisman")!;
    expect(() => settle(book, g, { ...actual, silver: "" }, today)).toThrow();
    expect(() => settle(book, g, { ...actual, silver: 0 }, today)).toThrow();
    settle(book, g, { ...actual, complete: false }, today);
    expect(book.changes).toHaveLength(0);
    const next = plan(book, today)
      .accounts.flatMap((a) => a.beasts.flatMap((b) => b.pending))
      .find((row) => row.task.id === g.task.id)!;
    expect(next.wan).toBeCloseTo(g.wan - 7.32);
    settle(book, next, { ...actual, silver: 0, zero: true }, today);
    expect(book.entries).toHaveLength(2);
    expect(book.changes).toHaveLength(1);
    const finished = plan(book, today)
      .accounts.flatMap((a) => a.beasts)
      .find((b) => b.pet.id === g.pet.id)!;
    expect(finished.completed).toContain("洗护符");
    expect(finished.done + finished.pending.length).toBe(finished.stages);
    validateBook(book);
  });

  it("10 段到 10★★ 再到 11 段各按 512 颗计算", () => {
    const item = { ...catalog.equipment[0], gem: { name: "太阳石", level: "10", effect: "" } };
    const updated = { ...item, gem: gemProgress(catalog, item, 512) };
    expect(updated.gem).toMatchObject({ level: "10★★", effect: "攻击+84", progress: { gain: "攻击+4" } });
    expect(equipmentTotal(catalog, updated)).toBe(1535);
    expect(gemProgress(catalog, updated, 512)).toMatchObject({
      level: "11",
      effect: "攻击+88",
      progress: { gain: "攻击+4" },
    });
  });

  it("旧档案的 14★★★★★ 保留原段位，补足 2048 颗才升到 15", () => {
    const book = blankBook();
    const gem = { name: "太阳石", level: "14★★★★★", effect: "攻击+122" };
    book.changes.push({
      id: "prior-cap",
      date: today,
      at: stamp(today, "09:00"),
      assetId: catalog.equipment[0].id,
      label: "更正宝石",
      equipment: { gem },
    });
    const saved = validateBook(book);
    const gear = currentCatalog(saved).equipment[0];
    expect(saved.changes[0].equipment?.gem).not.toHaveProperty("progress");
    expect(gear.gem).toEqual({
      ...gem,
      progress: { next: "15", required: 2048, gain: "攻击+2" },
    });
    expect(plan(saved, today, "13").accounts[0].items[0].goal).toBe(8191);
    expect(plan(saved, today, "14").accounts[0].items[0].goal).toBe(14335);
    expect(plan(saved, today, "15").accounts[0].items[0]).toMatchObject({
      current: 24575,
      goal: 26623,
      gap: 2048,
      step: "15",
    });
    expect(gemProgress(catalog, gear, 2047).level).toBe("14★★★★★");
    const raised = gemProgress(catalog, gear, 2048);
    expect(raised).toMatchObject({ level: "15", effect: "攻击+124" });
    expect(raised.progress).toBeUndefined();
    expect(() => gemProgress(catalog, gear, 2049)).toThrow("收录上限");
  });

  it("易成长装备镶嵌跨段时同步更新属性，只增加颗数时保留手填效果", () => {
    const gear = catalog.equipment.find((row) => row.id === "LG1:equipment:腰带")!;
    const item = { ...gear, gem: { ...gear.gem, effect: "已校正" } };
    expect(gemProgress(catalog, item, 1).effect).toBe("已校正");
    expect(gemProgress(catalog, item, 1024 - item.gem.progress!.current!)).toMatchObject({
      level: "11★★",
      effect: "速度+110",
      progress: { current: 0, gain: "速度+5" },
    });
  });

  it("宝石实际进度和行情分开，改价不改历史支出，过期进度不能重复提交", () => {
    const book = blankBook();
    const g = plan(book, today).accounts[0].items[0];
    settle(book, g, actual, today);
    expect(equipmentTotal(catalog, currentCatalog(book).equipment[0])).toBe(g.current + 15);
    expect(() => settle(book, g, actual, today)).toThrow();
    const market = plan(book, today).market.map(({ name }) => ({ name, price: 1234 }));
    expect(() => updateMarket(book, market.slice(1), "manual")).toThrow();
    updateMarket(book, market, "screenshot");
    expect(book.settings.gemPriceHistory[0].source).toBe("screenshot");
    expect(book.entries).toHaveLength(1);
    expect(book.entries[0].legs[0].resources.silverWan).toBe(7.32);
    expect(plan(book, today).accounts[0].items[0].cost).toBe(((g.gap - 15) * 1234) / 10000);
    validateBook(book);
    voidMovement(book, book.entries[0].id);
    expect(equipmentTotal(catalog, currentCatalog(book).equipment[0])).toBe(g.current);
  });
});
