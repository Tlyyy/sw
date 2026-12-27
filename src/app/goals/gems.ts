import { fillGemEffects } from "../../domain/gemEffects";
import type { Catalog, EquipmentAsset, GemPriceHistoryEntry } from "../../domain/types";
import { shiftDay } from "../ledger/engine";
import { shanghai } from "../model";
import { ratio } from "./figures";

// Use the last confirmed quote on each Shanghai day. Repeated price checks
// on one day should not outweigh the rest of the month.
export function priceAverages(history: GemPriceHistoryEntry[], today: string) {
  const from = shiftDay(today, -29);
  const daily = new Map<string, GemPriceHistoryEntry>();
  for (const record of history) {
    const timestamp = Date.parse(record.capturedAt);
    if (!Number.isFinite(timestamp)) continue;
    const day = shanghai(new Date(timestamp)).slice(0, 10);
    if (day < from || day > today) continue;
    const prior = daily.get(day);
    if (!prior || timestamp >= Date.parse(prior.capturedAt)) daily.set(day, record);
  }
  const prices = new Map<string, number[]>();
  for (const record of daily.values()) {
    for (const { name, price } of record.items) {
      if (price > 0 && Number.isFinite(price)) {
        const samples = prices.get(name) ?? [];
        samples.push(price);
        prices.set(name, samples);
      }
    }
  }
  const averages = new Map<string, number>();
  for (const [name, samples] of prices) {
    if (samples.length >= 2) averages.set(name, samples.reduce((sum, n) => sum + n, 0) / samples.length);
  }
  return { days: daily.size, averages };
}

// The legacy 10★★ cumulative field is inconsistent with the two 512-stone
// upgrades. Sum the per-stage requirements, just like the equipment editor.
function stages(data: Catalog) {
  let total = 0;
  return data.gemUpgradeSteps.map((s) => {
    total += s.cost;
    return { to: s.to, total };
  });
}

function mounted(steps: ReturnType<typeof stages>, item: EquipmentAsset) {
  return (steps.find((s) => s.to === item.gem.level)?.total ?? 0) + (item.gem.progress?.current ?? 0);
}

export function equipmentTotal(data: Catalog, item: EquipmentAsset) {
  return mounted(stages(data), item);
}

export function gemProgress(data: Catalog, item: EquipmentAsset, count: number): EquipmentAsset["gem"] {
  const steps = stages(data);
  const total = mounted(steps, item) + count;
  const step = steps.filter((s) => s.total <= total).at(-1);
  const next = steps.find((s) => s.total > total);
  if (!step || !Number.isSafeInteger(count) || count <= 0 || (!next && total > step.total)) {
    throw new Error("请核对镶嵌数量，不能超过台账收录上限");
  }
  const gem = {
    name: item.gem.name,
    level: step.to,
    effect: item.gem.level === step.to ? item.gem.effect : "",
    progress: next
      ? {
          ...(item.gem.level === step.to ? item.gem.progress : {}),
          current: total - step.total,
          required: next.total - step.total,
          next: next.to,
        }
      : undefined,
  };
  return fillGemEffects(gem, item.effects);
}

export function equipmentProgress(data: Catalog, target: string) {
  const steps = stages(data);
  const goal = steps.find((s) => s.to === target)!.total;
  return data.equipment.map((item) => {
    const current = mounted(steps, item);
    const gap = Math.max(0, goal - current);
    const next = steps.find((s) => s.total > current);
    const stepGap = next ? Math.min(gap, next.total - current) : 0;
    return {
      item,
      goal,
      current,
      gap,
      stepGap,
      step: next?.to,
      percent: ratio(current, goal),
    };
  });
}

export function equipmentGoals(data: Catalog, prices: Record<string, number>, target: string) {
  return equipmentProgress(data, target).map((row) => {
    const price = prices[row.item.gem.name];
    return {
      ...row,
      price,
      cost: (row.gap * price) / 10000,
      stepCost: (row.stepGap * price) / 10000,
    };
  });
}
export type GemGoal = ReturnType<typeof equipmentGoals>[number];
