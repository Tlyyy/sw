import type { EquipmentAsset } from "./types";

const bonuses = new Map<string, [string, number]>([
  ["太阳石", ["攻击", 8]],
  ["月亮石", ["防御", 12]],
  ["舍利子", ["灵力", 6]],
  ["黑宝石", ["速度", 8]],
  ["红玛瑙", ["气血", 70]],
  ["神秘石", ["魔法", 130]],
]);

// Stars count in quarters of a level. The 9–11 upgrade steps skip directly to ★★.
function quarters(level: string) {
  // The 15 label is one more quarter after 14★★★★★. See the in-game panels in README.md.
  if (level === "15") return 14 * 4 + 6;
  const match = /^(\d+)(★*)$/.exec(level);
  if (!match || Number(match[1]) > 14 || match[2].length > 5) return NaN;
  return Number(match[1]) * 4 + match[2].length;
}

export function gemEffects(name: string, level: string, effects: string[], next?: string) {
  const bonus = bonuses.get(name);
  if (!bonus) return;
  const [stat, base] = bonus;
  // Round each total down before subtracting. 易成长 increases the total by 20%.
  const rate = base * (effects.includes("易成长") ? 6 : 5);
  const value = (stage: string) => Math.floor((quarters(stage) * rate) / 20);
  const current = value(level);
  if (!Number.isFinite(current)) return;
  const gain = next ? value(next) - current : NaN;
  return { effect: stat + "+" + current, gain: Number.isFinite(gain) ? stat + "+" + gain : "" };
}

type Gem = EquipmentAsset["gem"];

// Resolve incomplete edits on read without rewriting the original observations or manual corrections.
export function fillGemEffects(gem: Gem, effects: string[]): Gem {
  const missing = (s?: string) => s === undefined || s === "" || s === "待核对";
  const fillEffect = missing(gem.effect);
  const progress = gem.progress;
  const fillGain = progress?.next && missing(progress.gain);
  if (!fillEffect && !fillGain) return gem;
  const values = gemEffects(gem.name, gem.level, effects, progress?.next);
  if (!values) return gem;
  return {
    ...gem,
    effect: fillEffect ? values.effect : gem.effect,
    ...(fillGain && values.gain ? { progress: { ...progress, gain: values.gain } } : {}),
  };
}
