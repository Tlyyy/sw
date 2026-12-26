import { describe, expect, it } from "vitest";
import { catalog } from "../data/catalog";
import { beastTotals, buildPetViews } from "./pets";
import { taskDisplayType } from "./plans";

const pets = buildPetViews(catalog);

describe("migration baseline", () => {
  it("preserves the complete catalog", () => {
    expect(catalog.accounts).toHaveLength(5);
    expect(pets).toHaveLength(53);
    expect(catalog.evidence.filter((item) => item.kind === "pet")).toHaveLength(114);
    expect(new Set(pets.map((item) => item.name))).toHaveLength(12);
    expect(catalog.equipment).toHaveLength(30);
    expect(catalog.skills).toHaveLength(125);
    expect(catalog.skills.filter((item) => item.type === "兽决")).toHaveLength(62);
    expect(catalog.skills.filter((item) => item.type === "御兽")).toHaveLength(37);
    expect(catalog.skills.filter((item) => item.type === "强化技能")).toHaveLength(26);
  });

  it("preserves beast costs", () => {
    expect(beastTotals(pets)).toEqual({ confirmedWan: 8680, estimatedWan: 1850, totalWan: 10530, eggs: 1560 });
  });

  it("keeps task labels and original evidence attached to the right assets", () => {
    const evidence = new Set(catalog.evidence.map((row) => row.id));
    for (const asset of [...pets, ...catalog.equipment]) {
      const ids = asset.evidenceIds ?? ("evidenceId" in asset ? [asset.evidenceId] : []);
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.every((id) => evidence.has(id))).toBe(true);
    }
    const label = (id: string) => taskDisplayType(pets.find((pet) => pet.id === id)!).label;
    expect(label("FC:pet:13")).toBe("隐攻蛇");
    expect(label("FC:pet:17")).toBe("法蛇");
    expect(label("FC:pet:21")).toBe("小马");
    expect(label("LG1:pet:09")).toBe("剑气蛇");
  });
});
