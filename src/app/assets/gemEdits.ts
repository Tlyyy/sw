import { catalog } from "../../data/catalog";
import { fillGemEffects, gemEffects } from "../../domain/gemEffects";
import type { EquipmentAsset } from "../../domain/types";
import { gemAtLevel } from "./archive";

export type GemDraft = {
  gemName: string;
  level: string;
  effect: string;
  current: number;
  gain: string;
};

export const gemNames: string[] = catalog.gemMarketSnapshots.at(-1)?.items.map((item) => item.name) ?? [];

export function gemDraft(item: EquipmentAsset): GemDraft {
  const gem = fillGemEffects(item.gem, item.effects);
  return {
    gemName: gem.name,
    level: gem.level,
    effect: gem.effect,
    current: gem.progress?.current ?? 0,
    gain: gem.progress?.gain ?? "",
  };
}

function sameStone(item: EquipmentAsset, draft: GemDraft) {
  return draft.gemName === item.gem.name && draft.level === item.gem.level;
}

export function adjustGem(item: EquipmentAsset, draft: GemDraft, effects = item.effects): void {
  const same = sameStone(item, draft);
  if (same && effects.includes("易成长") === item.effects.includes("易成长")) {
    Object.assign(draft, gemDraft(item));
    return;
  }
  const next = catalog.gemUpgradeSteps.find((step) => step.from === draft.level);
  Object.assign(draft, {
    current: same ? item.gem.progress?.current ?? 0 : 0,
    ...gemEffects(draft.gemName, draft.level, effects, next?.to),
  });
}

export function changedGem(
  item: EquipmentAsset,
  draft: GemDraft,
  effects = item.effects,
): EquipmentAsset["gem"] | undefined {
  const { gemName, level, current, effect, gain } = draft;
  const original = gemDraft(item);
  const keepCount = sameStone(item, draft) && current === original.current;
  if (keepCount && effect === original.effect && gain === original.gain) return;

  if (!gemNames.includes(gemName)) throw new Error("请选择已有的宝石。");
  if (!catalog.gemUpgradeSteps.some((step) => step.to === level)) throw new Error("请选择已有的宝石段位。");
  const gem = gemAtLevel(item.gem, level, current, gemName, effect, gain);
  // Editing text alone must not turn an unknown count into a confirmed zero.
  if (keepCount && gem.progress) {
    if (!item.gem.progress && !gain) delete gem.progress;
    else {
      gem.progress = { ...item.gem.progress };
      if (gain !== original.gain) gem.progress.gain = gain || undefined;
    }
  }
  return fillGemEffects(gem, effects);
}
