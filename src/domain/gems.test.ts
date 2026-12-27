import { describe, expect, it } from "vitest";
import { catalog } from "../data/catalog";
import { formatGemLevel, gemPlanTargetLevels, marketItems } from "./gems";
import { blankBook } from "../app/model";
import { plan } from "../app/goals/engine";

describe("gem planning", () => {
  it("exposes every planning target from the canonical upgrade chain", () => {
    const levels = gemPlanTargetLevels(catalog);
    expect(levels).toContain("9★★");
    expect(levels).toContain("12★★★");
    expect(levels).toContain("13★★★");
    expect(levels.slice(-2)).toEqual(["14★★★★★", "15"]);
    expect(levels.length).toBeGreaterThan(10);
    expect(formatGemLevel("14★★")).toBe("14 段★★");
  });

  it("keeps six items per account and recalculates gaps for each target", () => {
    const book = blankBook();
    const low = plan(book, "2026-07-21", "9");
    const medium = plan(book, "2026-07-21", "13");
    const high = plan(book, "2026-07-21", "14");
    expect(low.accounts[0].items[0].gap).toBe(0);
    expect(high.accounts).toHaveLength(5);
    high.accounts.forEach((account, index) => {
      expect(account.items).toHaveLength(6);
      expect(account.gap).toBeGreaterThan(medium.accounts[index].gap);
      expect(account.need.gems).toBeGreaterThan(medium.accounts[index].need.gems);
      expect(account.estimate.weeks).toBeNull();
    });
  });

  it("applies valid overrides without changing the reference prices", () => {
    const source = catalog.gemMarketSnapshots.at(-1)!.items;
    const rows = marketItems(catalog, { [source[0].name]: 123, [source[1].name]: Number.NaN });
    expect(rows[0]).toMatchObject({ price: 123, basePrice: source[0].price, edited: true });
    expect(rows[1]).toMatchObject({ price: source[1].price, edited: false });
  });
});
