import { describe, expect, it } from "vitest";
import { catalog } from "../../data/catalog";
import { type AssetChange } from "../model";
import { forecastDates, gemPeriods, gemTrend, validForecastDate } from "./gemTrend";

const end = "2026-10-21"; // 100 days from the second set of source images.
function update(assetId: string, level: string, current: number, date = end): AssetChange {
  const { gem } = catalog.equipment.find((row) => row.id === assetId)!;
  return {
    id: [assetId, level, current, date].join("-"),
    label: "更新宝石",
    date,
    at: date + "T00:00:00Z",
    assetId,
    equipment: { gem: { ...gem, level, progress: { current } } },
  };
}

describe("单号宝石趋势", () => {
  it("半年与一年按自然月计算，跨年、月底和闰日仍是有效日期", () => {
    expect(forecastDates("2026-12-27")).toEqual({
      month: "2027-01-26", half: "2027-06-27", year: "2027-12-27",
    });
    expect(forecastDates("2027-08-31").half).toBe("2028-02-29");
    expect(forecastDates("2028-02-29").year).toBe("2029-02-28");
    expect(validForecastDate("2026-12-27", "2027-02-29")).toBe(false);
  });

  it("默认展示半年和一年，切换预测期只改变选中日期的预测，不改变升档用时", () => {
    const date = "2026-12-27";
    const book = { changes: [
      update("FC:equipment:腰带", "12", 512, date),
      update("FC:equipment:鞋子", "12", 0, date),
    ] };
    const [period] = gemPeriods(book, "FC", date);
    const half = gemTrend(book, "FC", period, "next");
    const year = gemTrend(book, "FC", period, "next", "2027-12-27");
    expect(half.horizon).toBe(182);
    expect(year.horizon).toBe(365);
    expect(half.columns).toEqual(year.columns);
    const [belt, shoes] = half.types[0].rows;
    expect(belt.projected).toMatchObject({ level: "12★", progress: { current: 45 } });
    expect(shoes.projected).toMatchObject({ level: "12", progress: { current: 988 } });
    expect(shoes.projections[1]).toMatchObject({ level: "12★", progress: { current: 958 } });
    expect(year.types[0].rows[1].projected).toEqual(shoes.projections[1]);
    expect(year.types[0].rows[0].eta).toBe(belt.eta);
    expect(gemTrend(book, "FC", period, "next", "2027-06-12").types[0].rows[0].projected?.level).toBe("12★");
    expect(gemTrend(book, "FC", period, "next", "2027-06-11").types[0].rows[0].projected?.level).toBe("12");
    for (const invalid of ["", "2026-12-27", "2026-12-26", "2027-02-29"]) {
      const result = gemTrend(book, "FC", period, "next", invalid);
      expect(result.columns).toHaveLength(0);
      expect(result.pieces.every((p) => p.projected === null)).toBe(true);
    }
  });

  it("按装备编号对应两次原图，短区间只看实际数据", () => {
    const book = { changes: [] };
    const [span] = gemPeriods(book, "MYT", end);
    expect(span).toEqual({ from: "2026-07-09", to: "2026-07-13", days: 4 });
    const report = gemTrend(book, "MYT", span, "next");
    expect(report).toMatchObject({ total: 77, daily: 19.25, estimate: null });
    expect(report.pieces.every((row) => row.eta === null && row.projected === null)).toBe(true);
    expect(report.pieces.find((r) => r.item.slot === "鞋子")?.added).toBe(28);
    expect(report.types.find((g) => g.name === "黑宝石")).toMatchObject({ total: 54, estimate: null });
  });

  it("同账号同种宝石先合计再预测，部位用时保留各自的分配速度", () => {
    const book = {
      changes: [
        update("LG1:equipment:衣服", "11★★", 98),
        update("LG1:equipment:项链", "11", 21),
        update("LG2:equipment:项链", "11", 400),
      ],
    };
    const [period] = gemPeriods(book, "LG1", end);
    const report = gemTrend(book, "LG1", period, "next", forecastDates(period.to).month);
    expect(report.types).toHaveLength(4);
    const relics = report.types[0];
    expect(relics).toMatchObject({ name: "舍利子", total: 1021, daily: 10.21, estimate: 306 });
    expect(relics.rows.map((row) => row.added)).toEqual([1000, 21]);
    expect(relics.rows.map((row) => row.eta)).toEqual([93, 4777]);
    expect(report).toMatchObject({ period, forecastDate: "2026-11-20" });
    expect(relics.rows[0].projected).toMatchObject({ level: "11★★", progress: { current: 398 } });
    expect(relics.rows[1].projected).toMatchObject({ level: "11", progress: { current: 27 } });
    expect(report.types.find((g) => g.name === "黑宝石")).toMatchObject({ total: 0, estimate: null });
    expect(gemTrend(book, "LG1", period, "14", forecastDates(period.to).month).types[0]).toMatchObject({ total: 1021, estimate: 306 });
  });

  it("换石影响原种类和新种类，其他宝石仍可单独预测", () => {
    const swap = update("LG1:equipment:项链", "11", 20);
    swap.equipment!.gem!.name = "月亮石";
    const book = { changes: [swap, update("LG1:equipment:鞋子", "11", 136)] };
    const [period] = gemPeriods(book, "LG1", end);
    const { types } = gemTrend(book, "LG1", period, "next", forecastDates(period.to).month);
    for (const name of ["舍利子", "月亮石"]) {
      expect(types.find((g) => g.name === name)).toMatchObject({ total: null, estimate: null });
    }
    expect(types[0]).toMatchObject({ name: "黑宝石", total: 100, estimate: 30 });
  });

  it("同种同段的两件装备按各自增量和段内进度推算，切换目标不会改变预测段位", () => {
    const book = {
      changes: [update("FC:equipment:腰带", "12", 512), update("FC:equipment:鞋子", "12", 0)],
    };
    const [period] = gemPeriods(book, "FC", end);
    for (const target of ["next", "13", "14", "15"]) {
      const black = gemTrend(book, "FC", period, target, forecastDates(period.to).month).types.find((g) => g.name === "黑宝石")!;
      expect(black.rows.find((r) => r.item.slot === "腰带")).toMatchObject({
        added: 512, projected: { level: "12", progress: { current: 665, next: "12★" } },
      });
      expect(black.rows.find((r) => r.item.slot === "鞋子")).toMatchObject({
        added: 907, projected: { level: "12", progress: { current: 272, next: "12★" } },
      });
    }
  });

  it("跨星跨段后保留余量，未满一颗时不提前升档", () => {
    const date = "2026-08-20"; // 38 days. 572 + 572 × 30 / 38 = 1023.58, still one short.
    const book = {
      changes: [
        update("FC:equipment:腰带", "12", 572, date),
        update("FC:equipment:武器", "11★★", 0, date),
        update("FC:equipment:项链", "10★★", 254, date),
      ],
    };
    const [period] = gemPeriods(book, "FC", date);
    const report = gemTrend(book, "FC", period, "next", forecastDates(period.to).month);
    const projected = (slot: string) => report.pieces.find((r) => r.item.slot === slot)?.projected;
    expect(projected("腰带")).toMatchObject({ level: "12", progress: { current: 1023 } });
    expect(projected("武器")).toMatchObject({ level: "12", progress: { current: 746, next: "12★" } });
    expect(projected("项链")).toMatchObject({ level: "10★★", progress: { current: 254 } });
  });

  it("预测日期跨年并限制在最高段位，无增长时只留实测", () => {
    const date = "2026-12-27";
    const book = { changes: [update("FC:equipment:武器", "14★★★★★", 2040, date)] };
    const period = gemPeriods(book, "FC", date)[0];
    const report = gemTrend(book, "FC", period, "next", forecastDates(period.to).month);
    const weapon = report.types.find((t) => t.name === "神秘石")!;
    expect(weapon.estimate).toBe(8);
    expect(report.forecastDate).toBe("2027-01-26");
    expect(weapon.rows[0].projected?.level).toBe("15");
    expect(weapon.rows[0].projected?.progress).toBeUndefined();
    expect(weapon.rows[0]).toMatchObject({ percent: 99, gap: 8 });
    expect(report.types.find((t) => t.name === "月亮石")?.rows[0].projected).toBeNull();
  });

  it("同日多改只读最后状态，其他账号、撤销记录及未来更新都不参与", () => {
    const book = {
      changes: [
        update("FC:equipment:武器", "10", 17),
        update("FC:equipment:武器", "10", 25),
        update("LG1:equipment:衣服", "12", 0, "2026-10-19"),
        { ...update("FC:equipment:衣服", "12", 90, "2026-10-20"), voidedAt: end },
        update("FC:equipment:腰带", "13", 0, "2026-11-20"),
      ],
    };
    const periods = gemPeriods(book, "FC", end);
    expect(periods).toHaveLength(2);
    expect(periods[0].days).toBe(100);
    const stats = gemTrend(book, "FC", periods[0], "next", forecastDates(periods[0].to).month);
    expect(stats.total).toBe(256 - 61 + 25);
    expect(stats.pieces).toHaveLength(6);
    expect(stats.pieces.every((r) => r.item.accountId === "FC")).toBe(true);
    expect(stats.estimate).toBe(66);
    expect(stats.fastest).toMatchObject({ gap: 487, goal: "10★★", eta: 222 });
    expect(stats.pieces.filter((row) => row.eta !== null)).toHaveLength(1);
  });

  it("每件装备独立计算，不借用其他部位的速度，目标切换不改净增", () => {
    const book = {
      changes: [update("MYT:equipment:武器", "10", 347), update("MYT:equipment:腰带", "12", 2)],
    };
    const [period] = gemPeriods(book, "MYT", end);
    const next = gemTrend(book, "MYT", period, "next");
    expect(next.fastest).toMatchObject({ item: { slot: "武器" }, added: 200, gap: 165, eta: 83 });
    const belt = next.pieces.find((r) => r.item.slot === "腰带");
    expect(belt).toMatchObject({ added: 1000, gap: 1022, eta: 103 });
    for (const [level, amount] of [
      ["13", 8191],
      ["14", 14335],
      ["15", 26623],
    ] as const) {
      const report = gemTrend(book, "MYT", period, level);
      expect(report.total).toBe(1200);
      expect(report.pieces[0].gap).toBe(amount - 1023 - 347);
      expect(report.fastest.item.slot).toBe("腰带");
    }
  });

  it("不为回退、换石、进度不明的部位预测，最近间隔过短时提供较长区间", () => {
    const swap = update("FC:equipment:武器", "11", 57);
    swap.equipment!.gem!.name = "太阳石";
    const missing = update("FC:equipment:项链", "11", 0);
    delete missing.equipment!.gem!.progress!.current;
    const book = { changes: [swap, missing, update("FC:equipment:衣服", "10", 5, "2026-10-20")] };
    const ranges = gemPeriods(book, "FC", end);
    expect(ranges.map((r) => r.days)).toEqual([100, 1, 99, 4]);
    const report = gemTrend(book, "FC", ranges[0], "13");
    expect(report.pieces.slice(0, 3).map((r) => r.added)).toEqual([null, -121, null]);
    expect(report.pieces.every((row) => row.projected === null)).toBe(true);
    expect(report.fastest).toBeUndefined();
    expect(report.estimate).toBeNull();
  });
});
