import type { Catalog, GemMarketItem, GemPlanSettings } from "./types";

export const defaultGemPlanSettings = { targetLevel: "13", weeklyIncomeWan: 88 } satisfies GemPlanSettings;

export function marketItems(catalog: Catalog, overrides: Record<string, number>): Array<GemMarketItem & { basePrice: number; edited: boolean }> {
  const raw = catalog.gemMarketSnapshots.at(-1)?.items || [];
  return raw.map((item) => {
    const price = Number.isFinite(overrides[item.name]) ? overrides[item.name] : item.price;
    return { ...item, basePrice: item.price, price, edited: price !== item.price };
  });
}

export function formatGemLevel(level: string) {
  const match = /^(\d+)(.*)$/.exec(level);
  return match ? `${match[1]} 段${match[2]}` : level;
}

export function gemPlanTargetLevels(catalog: Catalog) {
  return catalog.gemUpgradeSteps
    .map((step) => step.to)
    .filter((level) => Number.parseInt(level, 10) >= 9);
}
