import { catalog } from "../../data/catalog";
import { equipment as initialGear } from "../../data/source/catalog.json";
import { formatGemLevel } from "../../domain/gems";
import { buildPetViews } from "../../domain/pets";
import type { AccountingEntry } from "../../domain/accounting";
import type { Catalog, EquipmentAsset, EvidenceSource, PetView, StatValue } from "../../domain/types";
import { currentCatalog, type AssetChange } from "../model";

export type Asset = PetView | EquipmentAsset;
export type Skill = Omit<Catalog["skills"][number], "type"> & { type: string };
export const stages = {
  ornament: "饰品",
  advance1: "进阶一",
  advance2: "进阶二",
  skin: "皮肤",
  strengthen: "马强化",
};
export type Stage = keyof typeof stages;
const stageKeys = Object.keys(stages) as Stage[];
const originals = new Map<string, Asset>(
  [...buildPetViews(catalog), ...catalog.equipment].map((item) => [item.id, item]),
);
const evidence = new Map(catalog.evidence.map((row) => [row.id, row]));
const icons = new Map(catalog.skills.map((skill) => [skill.name, skill.icon]));

export function originalOf(asset: Asset) {
  return originals.get(asset.id) ?? asset;
}

export function nameplate(asset: Asset) {
  if ("gem" in asset) return asset.slot;
  const beast = catalog.beastConfig.typeDefs.find((type) => type.key === asset.beastType);
  return beast?.label ?? `编号 ${asset.sourceRecordId}`;
}

export function identifier(asset: Asset) {
  return [asset.accountId, asset.name, nameplate(asset)].join(" · ");
}

export function sameGroup(left: Asset, right: Asset) {
  return "gem" in left
    ? "gem" in right && left.slot === right.slot
    : !("gem" in right) && left.name === right.name;
}

export function imagesOf(asset: Asset): EvidenceSource[] {
  const ids = "gem" in asset ? (asset.evidenceIds ?? [asset.evidenceId]) : asset.evidenceIds;
  return ids.flatMap((id) => evidence.get(id) ?? []).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

export function skillName(label: string) {
  return label.replace(/[（(][符驭][)）]$/u, "").trim();
}

export function skillIcon(label: string) {
  return icons.get(skillName(label));
}

export function skillLibrary(pets: PetView[]) {
  const usage = new Map<string, PetView[]>();
  for (const pet of pets) {
    for (const name of new Set(pet.skills.map(skillName))) {
      if (name === "空" || name.startsWith("觉醒")) continue;
      if (!usage.has(name)) usage.set(name, []);
      usage.get(name)!.push(pet);
    }
  }
  // Keep exact names from the pet record. A missing dictionary entry must
  // not be matched to a similarly named, but potentially different, skill.
  const extra = [...usage.keys()]
    .filter((name) => !icons.has(name))
    .map((name) => ({
      name,
      type: "档案补充",
      certainty: "见宠物档案",
      note: "原技能库没有此名称的图标。",
      icon: "",
    }));
  return { usage, rows: [...catalog.skills, ...extra] };
}

export function matches(query: string, fields: string) {
  const text = fields.toLowerCase();
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/u)
    .every((term) => text.includes(term));
}

export function gemProgress(gem: EquipmentAsset["gem"]) {
  const { current, required } = gem.progress ?? {};
  if (gem.level === catalog.gemUpgradeSteps.at(-1)?.to) return "已达收录上限";
  return required ? `${current ?? "—"} / ${required}` : "—";
}

export function beastStages(asset: PetView) {
  if (!asset.beastType || !asset.beastCost) return [];
  return stageKeys
    .filter((key) => key !== "strengthen" || asset.beastType === "horse")
    .map((key) => ({
      key,
      label: stages[key],
      done: !asset.beastCost!.missing.some((rule) => rule.key === key),
    }));
}

interface Facts {
  group: string;
  rows: StatValue[];
}

export function facts(asset: Asset): Facts[] {
  if ("gem" in asset) {
    const { gem, attributes, effects, durability, type } = asset;
    return [
      {
        group: "装备属性",
        rows: [
          ["类型", type],
          ["耐久", String(durability ?? "—")],
          ["属性", attributes.join("、") || "—"],
          ["特技与特效", effects.join("、") || "—"],
        ],
      },
      {
        group: "宝石镶嵌",
        rows: [
          ["宝石", gem.name],
          ["段位", formatGemLevel(gem.level)],
          ["效果", gem.effect || "—"],
          ["进度", gemProgress(gem)],
          ["下一段", gem.progress?.next ? formatGemLevel(gem.progress.next) : "—"],
          ["下次提升", gem.progress?.gain || "—"],
        ],
      },
    ];
  }
  const info: StatValue[] = [
    ["等级", String(asset.level ?? "—")],
    ["天资", String(asset.talent ?? "—")],
    ["定位", asset.role.primary],
    ["血脉", asset.bloodline || "—"],
    ["成长", asset.heart || "—"],
    ["本体技能", String(asset.skillCount)],
  ];
  if (asset.beastType) {
    info.push([
      "神兽进度",
      beastStages(asset)
        .filter((s) => s.done)
        .map((s) => s.label)
        .join("、") || "暂无",
    ]);
  }
  return [
    { group: "基本资料", rows: info },
    { group: "面板", rows: asset.panel },
    { group: "加点", rows: asset.points },
    { group: "资质", rows: asset.aptitudes },
    { group: "养成记录", rows: asset.growth },
    { group: "技能", rows: [["技能与觉醒", asset.skills.join("、") || "—"]] },
  ];
}

export function searchFields(asset: Asset) {
  return [
    identifier(asset),
    asset.id,
    originalOf(asset).name,
    "gem" in asset ? "" : [asset.meta, ...asset.role.tags, asset.role.advice].join(" "),
    ...facts(asset).flatMap((section) => section.rows.map((row) => row.join(""))),
    ...imagesOf(asset).map((shot) => shot.capturedAt),
  ].join(" ");
}

export function shareText(items: Asset[]) {
  return items
    .map((asset) =>
      [
        identifier(asset),
        ...facts(asset).map((section) =>
          section.rows.map(([label, value]) => `${label} ${value}`).join("，"),
        ),
      ].join("\n"),
    )
    .join("\n\n");
}

export function comparison(items: Asset[]) {
  const maps = items.map((asset) => new Map(facts(asset).flatMap((section) => section.rows)));
  const labels = new Set(maps.flatMap((row) => [...row.keys()]));
  return [...labels].map((label) => {
    const values = maps.map((row) => row.get(label) ?? "—");
    return { label, values, differs: new Set(values).size > 1 };
  });
}

/** A patch holds only deliberate edits. Never write derived PetView fields into the book. */
export function diff<T extends object>(base: T, draft: Partial<T>): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(draft) as (keyof T)[]) {
    if (JSON.stringify(base[key]) !== JSON.stringify(draft[key])) patch[key] = draft[key];
  }
  return patch;
}

export function splitValues(input: string) {
  return input
    .split(/[、，,；;\n]/u)
    .map((value) => value.trim())
    .filter(Boolean);
}

export function gemAtLevel(
  original: EquipmentAsset["gem"],
  level: string,
  current: number,
  name: string,
  effect: string,
  gain: string,
): EquipmentAsset["gem"] {
  const next = catalog.gemUpgradeSteps.find((step) => step.from === level);
  if (!next && level !== catalog.gemUpgradeSteps.at(-1)?.to) throw new Error("请选择已有的宝石段位。");
  if (!Number.isSafeInteger(current) || current < 0 || current > (next?.cost ?? 0)) {
    throw new Error(`当前进度应为 0 到 ${next?.cost ?? 0} 之间的整数。`);
  }
  const gem = { name, level, effect };
  if (!next) return gem;
  const unchanged = original.level === level && original.name === name;
  return {
    ...gem,
    progress: {
      ...(unchanged ? original.progress : {}),
      current,
      required: next.cost,
      next: next.to,
      gain: gain || undefined,
    },
  };
}

function expenseText(entry: AccountingEntry) {
  const amounts = entry.legs
    .filter((leg) => leg.kind === "expense")
    .flatMap(({ resources: r }) => [
      r.silverWan ? `银子 ${r.silverWan} 万` : "",
      r.regularEggs ? `普通蛋 ${r.regularEggs} 枚` : "",
      r.dedicatedEggs ? `专用蛋 ${r.dedicatedEggs} 枚` : "",
      r.innerShards ? `内丹碎片 ${r.innerShards} 个` : "",
    ])
    .filter(Boolean);
  return [
    entry.effectiveDate,
    entry.status === "void" ? "已作废" : entry.status === "draft" ? "草稿" : "",
    ...amounts,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Replay edits in book order, keeping the snapshot dates separate from event timestamps. */
export function historyOf(asset: Asset, changes: AssetChange[], entries: AccountingEntry[]) {
  let snapshot = originalOf(asset);
  const timeline = changes.filter((row) => row.assetId === asset.id);
  const applied: AssetChange[] = [];
  const related = entries.filter((entry) => entry.accountId === asset.accountId);
  if ("beastType" in asset && asset.beastType) {
    const prefix = `${asset.accountId}:${asset.beastType}:`;
    for (const entry of related) {
      if (!entry.taskId?.startsWith(prefix)) continue;
      if (timeline.some((row) => row.entryId === entry.id || (!row.entryId && row.taskId === entry.taskId)))
        continue;
      // Some talisman instalments have a real expense but no completed task.
      timeline.push({
        id: "expense-" + entry.id,
        entryId: entry.id,
        assetId: asset.id,
        taskId: entry.taskId,
        date: entry.effectiveDate,
        at: entry.occurredAt,
        label: entry.note || "养成支出",
      });
    }
  }
  return timeline
    .map((change) => {
      const before = snapshot;
      if (!change.voidedAt && (change.pet || change.equipment)) {
        applied.push(change);
        const data = currentCatalog({ changes: applied });
        if ("gem" in before) snapshot = data.equipment.find((row) => row.id === asset.id)!;
        else snapshot = buildPetViews({ ...data, pets: data.pets.filter((row) => row.id === asset.id) })[0];
      }
      const fields = comparison([before, snapshot]).filter((field) => field.differs);
      if (before.name !== snapshot.name)
        fields.unshift({ label: "名称", values: [before.name, snapshot.name], differs: true });
      const costs = related.filter((entry) =>
        change.entryId ? entry.id === change.entryId : !!change.taskId && entry.taskId === change.taskId,
      );
      return { change, fields, costs: costs.map(expenseText) };
    })
    .reverse()
    .sort(
      (a, b) =>
        b.change.date.localeCompare(a.change.date) || Date.parse(b.change.at) - Date.parse(a.change.at),
    );
}

/** The July equipment import changed gems only. Keep the previous value next to its own screenshot. */
export function oldGem(shot: EvidenceSource) {
  if (shot.kind !== "equipment") return "";
  const source =
    initialGear.find((item) => item.evidenceId === shot.id) ??
    catalog.equipment.find((item) => item.evidenceId === shot.id);
  return source
    ? [source.gem.name, formatGemLevel(source.gem.level), gemProgress(source.gem), source.gem.effect].join(
        " · ",
      )
    : "";
}
