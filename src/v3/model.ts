import { catalog } from "../data/catalog";
import { catalogSchema } from "../data/schema";
import type { AccountingEntry } from "../domain/accounting";
import { isDateKey, parseInventoryExport } from "../domain/inventory";
import { publishDefaults } from "../domain/publish";
import {
  accountIds,
  type AccountId,
  type Catalog,
  type EquipmentAsset,
  type InventorySnapshot,
  type PetAsset,
  type SilverExpenseRecord,
} from "../domain/types";
import {
  parseAccountingState,
  parsePublishState,
  parseSettingsState,
  parseUiState,
  uiDefaults,
  type PublishState,
  type SettingsState,
  type UiState,
} from "../persistence/state";
import { z } from "zod";

export interface AssetChange {
  id: string;
  date: string;
  at: string;
  assetId: string;
  label: string;
  taskId?: string;
  entryId?: string;
  pet?: Partial<PetAsset>;
  equipment?: Partial<EquipmentAsset>;
  voidedAt?: string;
}
export interface Book {
  version: 3;
  snapshots: InventorySnapshot[];
  entries: AccountingEntry[];
  changes: AssetChange[];
  unassigned: SilverExpenseRecord[];
  settings: SettingsState;
  forecast: "7" | "30" | "manual";
  publish: PublishState;
  ui: UiState;
  sources: { at: string; origin: string; raw: string }[];
}
export const marketNames = catalog.gemMarketSnapshots.at(-1)!.items.map((i) => i.name);
export const defaults = catalog.beastConfig.taskDefaultSettings;
export function blankBook(): Book {
  return {
    version: 3,
    snapshots: [],
    entries: [],
    changes: [],
    unassigned: [],
    sources: [],
    forecast: "30",
    settings: {
      version: 4,
      settings: { ...defaults },
      overrides: {},
      taskCompletions: [],
      silverExpenses: [],
      gemPriceOverrides: {},
      gemPriceHistory: [],
      gemPlan: { targetLevel: "13", weeklyIncomeWan: 88 },
    },
    publish: {
      version: 2,
      selectedIds: [],
      options: {
        mode: "sale",
        format: "markdown",
        ...publishDefaults.sale,
        includeStats: true,
        includeSkills: true,
        includeNotes: true,
        allShots: true,
      },
      draft: "",
      generatedSource: "",
    },
    ui: structuredClone(uiDefaults),
  };
}

export function shanghai(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600000).toISOString();
}
export function stamp(date: string, time?: string) {
  if (!isDateKey(date)) throw new Error("请检查日期");
  if (!time && date === shanghai().slice(0, 10)) return new Date().toISOString();
  const clock = time || "12:00";
  return new Date(date + "T" + clock + (clock.length === 5 ? ":00" : "") + "+08:00").toISOString();
}

export function currentCatalog(book: Pick<Book, "changes"> & Partial<Pick<Book, "settings">>): Catalog {
  const pets = new Map(catalog.pets.map((p) => [p.id, p]));
  const equipment = new Map(catalog.equipment.map((e) => [e.id, e]));
  // Some early saves have a completion flag only. Preserve it without
  // inventing the date or expense of a historical settlement.
  if (book.settings)
    for (const pet of catalog.pets) {
      if (!pet.beastType) continue;
      const steps = [
        "ornament",
        "advance1",
        "advance2",
        "skin",
        ...(pet.beastType === "horse" ? ["strengthen"] : []),
      ];
      const flags = steps.filter(
        (step) => book.settings!.overrides[[pet.accountId, pet.beastType, step].join(":")]?.done,
      );
      if (flags.length)
        pets.set(pet.id, {
          ...pet,
          beastProgress: { ...pet.beastProgress, ...Object.fromEntries(flags.map((key) => [key, true])) },
        });
    }
  for (const change of book.changes) {
    if (change.voidedAt) continue;
    const p = pets.get(change.assetId),
      e = equipment.get(change.assetId);
    if (p && change.pet)
      pets.set(p.id, {
        ...p,
        ...change.pet,
        ...(change.pet.beastProgress
          ? { beastProgress: { ...p.beastProgress, ...change.pet.beastProgress } }
          : {}),
      });
    if (e && change.equipment) equipment.set(e.id, { ...e, ...change.equipment });
  }
  return { ...catalog, pets: [...pets.values()], equipment: [...equipment.values()] };
}

const time = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const day = z.string().refine(isDateKey);
const text = z.string().min(1);
const patch = z.record(z.unknown());
const metadata = z
  .object({
    version: z.literal(3),
    snapshots: z.array(z.unknown()),
    entries: z.array(z.unknown()),
    settings: patch,
    publish: patch,
    ui: patch,
    forecast: z.enum(["7", "30", "manual"]),
    changes: z.array(
      z
        .object({
          id: text,
          date: day,
          at: time,
          assetId: text,
          label: text,
          taskId: text.optional(),
          entryId: text.optional(),
          pet: patch.optional(),
          equipment: patch.optional(),
          voidedAt: time.optional(),
        })
        .strict(),
    ),
    unassigned: z.array(
      z
        .object({
          id: text,
          recordedAt: time,
          effectiveDate: day,
          note: text,
          amountWan: z.number().finite().positive(),
        })
        .strict(),
    ),
    sources: z.array(z.object({ at: time, origin: text, raw: text }).strict()),
  })
  .strict();

export function unique(ids: string[], label: string) {
  if (ids.length !== new Set(ids).size) throw new Error(label + "重复，请核对原始记录");
}

// Validate complete snapshots on both sides of the persistence boundary. Never
// drop malformed rows or turn an unrecognised file into an empty workspace.
export function validateBook(value: unknown): Book {
  const b = metadata.parse(value);
  const snapshots = parseInventoryExport({ version: 2, snapshots: b.snapshots }).snapshots;
  if (snapshots.length !== b.snapshots.length) throw new Error("同一天有多份库存记录");
  const entries = parseAccountingState({ version: 1, entries: b.entries }).entries;
  unique(
    entries.map((e) => e.id),
    "流水编号",
  );
  unique(
    b.changes.map((e) => e.id),
    "档案记录编号",
  );
  unique(
    b.unassigned.map((e) => e.id),
    "未归属支出编号",
  );
  const settings = parseSettingsState(b.settings, defaults, marketNames);
  if (settings.silverExpenses.length || settings.taskCompletions.length)
    throw new Error("新版支出必须使用统一流水");
  const changes: AssetChange[] = b.changes;
  const accounts = new Map([...catalog.pets, ...catalog.equipment].map((a) => [a.id, a.accountId]));
  const entryMap = new Map(entries.map((e) => [e.id, e]));
  for (const change of changes) {
    const account = accounts.get(change.assetId);
    if (!account || (change.entryId && entryMap.get(change.entryId)?.accountId !== account))
      throw new Error("资产变化与账号不匹配");
    if (
      (change.pet && !catalog.pets.some((p) => p.id === change.assetId)) ||
      (change.equipment && !catalog.equipment.some((e) => e.id === change.assetId))
    )
      throw new Error("资产类型错误");
    for (const field of ["id", "accountId", "beastType", "sourceRecordId", "evidenceId", "evidenceIds", "slot"]) {
      if (Object.hasOwn(change.pet ?? {}, field) || Object.hasOwn(change.equipment ?? {}, field))
        throw new Error("原始资料归属不可更改");
    }
  }
  if (changes.length) catalogSchema.parse(currentCatalog({ changes }));
  const ui = parseUiState(b.ui);
  const publish = parsePublishState(b.publish, blankBook().publish.options);
  return { ...b, snapshots, entries, settings, publish, ui, changes };
}

export function voidMovement(book: Book, id: string) {
  const item = book.entries.find((e) => e.id === id);
  if (!item || item.status === "void") throw new Error("流水不存在或已撤销");
  const pair = item.legs.some((l) => l.kind.startsWith("transfer-"));
  if (pair && !item.groupId) throw new Error("转账组不完整");
  const now = new Date().toISOString();
  for (const entry of book.entries) {
    if (entry.id !== id && !(pair && entry.groupId === item.groupId)) continue;
    for (const [i, c] of book.changes.entries()) {
      if (c.entryId !== entry.id || c.voidedAt) continue;
      if (book.changes.slice(i + 1).some((next) => !next.voidedAt && next.assetId === c.assetId))
        throw new Error("这个资产已有后续变化，请先核对成长记录");
      c.voidedAt = now;
      if (c.taskId) book.settings.overrides[c.taskId] = { ...book.settings.overrides[c.taskId], done: false };
    }
    entry.status = "void";
  }
}

export const accountOf = (value: string): AccountId | undefined => accountIds.find((id) => id === value);
export const formatWan = (n: number) => n.toLocaleString("zh-CN", { maximumFractionDigits: 4 }) + "万";
