import { catalog } from "../data/catalog";
import { parseInventoryExport } from "../domain/inventory";
import type { AccountingEntry } from "../domain/accounting";
import type { SilverExpenseRecord } from "../domain/types";
import {
  parseWorkspaceBackup,
  parseSettingsState,
  parseUiState,
  parsePublishState,
  parseAccountingState,
  type WorkspaceBackup,
} from "../persistence/state";
import { blankBook, validateBook, defaults, marketNames, type Book } from "./model";
import { canonicalStringify, hashWorkspaceContent } from "../sync/crypto";

const versions = { inventory: [2, 1], settings: [4, 3, 2], publish: [2, 1], ui: [2, 1], accounting: [1] } as const;
type Part = keyof typeof versions;
const partKey = /^sw\.app\.(inventory|settings|accounting|publish|ui)\.v(\d+)(\.recovery\.\d+)?$/;
const appearance = "sw.appearance.preference.v1";

function conflict(kind: string): never {
  throw new Error(kind + "有冲突或疑似重复。请先导出当前账本并核对原始记录。");
}

function deduplicate<T>(rows: T[], key: (row: T) => string, kind: string) {
  const values = new Map<string, T>();
  for (const row of rows) {
    const id = key(row);
    if (values.has(id) && canonicalStringify(values.get(id)) !== canonicalStringify(row)) conflict(kind);
    values.set(id, row);
  }
  return [...values.values()];
}

function readInventory(value: unknown) {
  const input = typeof value === "string" ? JSON.parse(value) : value;
  const parsed = parseInventoryExport(input);
  // The v1 and v2 reader normalizes duplicate dates with last-write-wins.
  // Reject that lossy normalization before constructing a replacement book.
  if (parsed.snapshots.length !== input.snapshots.length) conflict("同日库存");
  return parsed;
}

function readEntries(value: unknown) {
  const input = typeof value === "string" ? JSON.parse(value) : value;
  if (!input || !Array.isArray(input.entries)) throw new Error("旧账本缺少流水分区");
  // Collapse identical copies before checking transfer pairs.
  const entries = deduplicate<AccountingEntry>(input.entries, (row) => row?.id, "流水编号");
  return parseAccountingState({ ...input, entries });
}

// Only the five known data partitions and appearance preference. Never collect
// session credentials, device IDs, auth handles or other sites' storage.
export function readLegacy(storage: Storage) {
  const parts: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !(key === appearance || partKey.test(key))) continue;
    const value = storage.getItem(key);
    if (value !== null) parts[key] = value;
  }
  return Object.keys(parts).length ? JSON.stringify({ format: "sw-partitions", parts }) : null;
}

function fromParts(parts: Record<string, string>, current?: Book) {
  if (!parts || typeof parts !== "object" || Array.isArray(parts)) throw new Error("缺少旧版分区");
  const selected = new Map<Part, number>();
  for (const [key, raw] of Object.entries(parts)) {
    const match = partKey.exec(key);
    if (typeof raw !== "string" || (!match && key !== appearance)) throw new Error("无法识别旧版分区 " + key);
    if (!match || match[3]) continue; // Recovery blobs stay in the exact archived original.
    const name = match[1] as Part;
    const version = Number(match[2]);
    if (!versions[name].some((v) => v === version)) throw new Error("不支持的旧版分区 " + key);
    selected.set(name, Math.max(version, selected.get(name) ?? 0));
  }
  if (!selected.size) throw new Error("没有可导入的业务分区");
  const b = blankBook();
  const base = selected.size < Object.keys(versions).length ? current : undefined;
  function read<T>(name: Part, fallback: T, parse: (v: string) => T) {
    if (!selected.has(name)) return fallback;
    const key = "sw.app." + name + ".v" + selected.get(name);
    if (!parts[key]) throw new Error("请先检查旧记录 " + key);
    return parse(parts[key]);
  }
  function readSettings(value: string) {
    const source = JSON.parse(value);
    if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("旧版设置分区格式有误");
    const parsed = parseSettingsState(source, defaults, marketNames);
    if (!base) return parsed;
    // Legacy readers supply missing values for a full restore. In a partial
    // import only fields actually present in the validated source may win.
    const supplied = Object.entries(parsed.settings).filter(([field]) =>
      Object.hasOwn(source.settings ?? {}, field),
    );
    parsed.settings = { ...base.settings.settings, ...Object.fromEntries(supplied) };
    if (!Object.hasOwn(source, "gemPlan")) parsed.gemPlan = { ...base.settings.gemPlan };
    return parsed;
  }
  const backup: WorkspaceBackup = {
    format: "sw-workspace-backup",
    version: 2,
    exportedAt: new Date().toISOString(),
    inventory: read("inventory", { version: 2, snapshots: [] }, readInventory),
    settings: read("settings", b.settings, readSettings),
    accounting: read("accounting", { version: 1, entries: [] }, readEntries),
    publish: read("publish", b.publish, (v) => parsePublishState(v, b.publish.options)),
    ui: read("ui", b.ui, parseUiState),
  };
  return { backup, selected, base };
}

const expenseId = (id: string) => "legacy-silver-expense:" + id;
function alreadyRecorded(entries: Map<string, AccountingEntry>, expense: SilverExpenseRecord) {
  const existing = entries.get(expenseId(expense.id)) ?? entries.get(expense.id);
  if (!existing) return false;
  const leg = existing.legs[0];
  if (
    existing.status === "draft" ||
    existing.taskId ||
    existing.legs.length !== 1 ||
    leg.kind !== "expense" ||
    existing.effectiveDate !== expense.effectiveDate ||
    (expense.accountId && existing.accountId !== expense.accountId) ||
    leg.resources.silverWan !== expense.amountWan ||
    leg.resources.regularEggs ||
    leg.resources.dedicatedEggs ||
    leg.resources.innerShards ||
    (existing.note && existing.note !== expense.note)
  )
    conflict("旧支出编号");
  // A matching void is authoritative too. Never bring an annulled charge back.
  return true;
}

function migrate(backup: WorkspaceBackup) {
  const b = blankBook();
  b.snapshots = backup.inventory.snapshots;
  b.entries = [...backup.accounting.entries];
  b.settings = { ...backup.settings, taskCompletions: [], silverExpenses: [] };
  b.ui = backup.ui;
  b.publish = backup.publish;
  const ids = new Map(b.entries.map((e) => [e.id, e]));
  const authoritative = new Map<string, AccountingEntry[]>();
  for (const e of b.entries)
    if (e.taskId && e.status !== "draft") {
      const rows = authoritative.get(e.taskId) ?? [];
      rows.push(e);
      authoritative.set(e.taskId, rows);
    }
  const zero = { silverWan: 0, dedicatedEggs: 0, regularEggs: 0, innerShards: 0 };
  for (const row of deduplicate(backup.settings.silverExpenses, (e) => e.id, "旧支出编号")) {
    if (alreadyRecorded(ids, row)) continue;
    if (!row.accountId) {
      b.unassigned.push(row);
      continue;
    }
    const id = expenseId(row.id);
    b.entries.push({
      id,
      accountId: row.accountId,
      effectiveDate: row.effectiveDate,
      occurredAt: row.recordedAt,
      recordedAt: row.recordedAt,
      status: "confirmed",
      source: "legacy-silver-expense",
      note: row.note,
      legs: [{ kind: "expense", resources: { ...zero, silverWan: row.amountWan } }],
    });
  }
  for (const task of deduplicate(backup.settings.taskCompletions, (t) => t.taskId, "旧任务完成记录")) {
    const { taskId, completedOn, recordedAt, accountId } = task;
    const label = task.typeLabel + " · " + task.actionLabel;
    const authority = authoritative.get(taskId) ?? [];
    if (
      authority.some((e) => e.accountId !== accountId) ||
      (taskId.includes(":") && taskId.split(":")[0] !== accountId)
    )
      conflict("旧任务所属账号");
    const confirmed = authority.filter((e) => e.status !== "void");
    let entry = confirmed.filter((e) => e.effectiveDate === completedOn).at(-1) ?? confirmed.at(-1);
    if (!authority.length) {
      entry = {
        id: "legacy-task:" + taskId,
        taskId,
        accountId,
        effectiveDate: completedOn,
        occurredAt: recordedAt,
        recordedAt,
        note: label,
        status: "confirmed",
        source: "legacy-task-completion",
        legs: [
          {
            kind: "expense",
            resources: {
              ...zero,
              silverWan: task.silverSpentWan,
              dedicatedEggs: task.resourceKind === "eggs" ? task.resourceAmount : 0,
              innerShards: task.resourceKind === "innerShards" ? task.resourceAmount : 0,
            },
          },
        ],
      };
      b.entries.push(entry);
    }
    if (b.settings.overrides[taskId]?.done === undefined)
      b.settings.overrides[taskId] = { ...b.settings.overrides[taskId], done: true };
    const [, type, action] = taskId.split(":");
    const pet = catalog.pets.find((p) => p.accountId === accountId && p.beastType === type);
    if (pet)
      b.changes.push({
        id: "history:" + taskId,
        assetId: pet.id,
        label,
        taskId,
        entryId: entry?.id,
        date: completedOn,
        at: recordedAt,
        ...(b.settings.overrides[taskId].done &&
        ["advance1", "advance2", "skin", "ornament", "strengthen"].includes(action)
          ? { pet: { beastProgress: { [action]: true } } }
          : {}),
      });
  }
  b.changes.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  return b;
}

// A browser can have only a UI partition, or settings containing older
// expenses without a separate accounting partition. Empty fallbacks above
// are for parsing only. They are never instructions to clear current data.
function mergePartial(current: Book, incoming: Book, selected: Map<Part, number>) {
  const result = structuredClone(current);
  if (selected.has("ui")) result.ui = incoming.ui;
  if (selected.has("publish")) {
    if (
      result.publish.draft &&
      result.publish.draft !== result.publish.generatedSource &&
      result.publish.draft !== incoming.publish.draft
    )
      conflict("发布草稿");
    result.publish = incoming.publish;
  }
  if (selected.has("inventory")) {
    result.snapshots = deduplicate(
      [...result.snapshots, ...incoming.snapshots],
      (s) => s.effectiveDate,
      "同日库存",
    );
  }
  if (selected.has("settings")) {
    const currentSettings = result.settings;
    const overrides = { ...currentSettings.overrides };
    for (const [id, other] of Object.entries(incoming.settings.overrides)) {
      const prior = overrides[id];
      if (prior?.done !== undefined && other.done !== undefined && prior.done !== other.done)
        conflict("任务完成状态");
      overrides[id] = { ...prior, ...other };
    }
    result.settings = {
      ...incoming.settings,
      overrides,
      gemPriceOverrides: { ...currentSettings.gemPriceOverrides, ...incoming.settings.gemPriceOverrides },
      gemPriceHistory: deduplicate(
        [...currentSettings.gemPriceHistory, ...incoming.settings.gemPriceHistory],
        (row) => row.id,
        "宝石行情编号",
      ).sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt)),
    };
  }
  if (selected.has("settings") || selected.has("accounting")) {
    const existing = new Map(result.entries.map((e) => [e.id, e]));
    const tasks = new Set(result.entries.filter((e) => e.taskId && e.status !== "draft").map((e) => e.taskId));
    const signature = (e: AccountingEntry) =>
      canonicalStringify([e.accountId, e.effectiveDate, e.occurredAt, e.taskId, e.legs, e.note]);
    const seen = new Set(result.entries.map(signature));
    for (const e of incoming.entries) {
      if (existing.has(e.id)) continue;
      if (seen.has(signature(e)) || (e.taskId && tasks.has(e.taskId))) conflict("跨版本流水");
    }
    result.entries = deduplicate([...result.entries, ...incoming.entries], (e) => e.id, "流水编号");
    const merged = new Map(result.entries.map((e) => [e.id, e]));
    result.unassigned = deduplicate(
      [...result.unassigned, ...incoming.unassigned],
      (e) => e.id,
      "待分配支出编号",
    ).filter((e) => !alreadyRecorded(merged, e));
    for (const change of incoming.changes) {
      if (result.changes.some((c) => c.id === change.id)) continue;
      if (
        result.changes.some(
          (c) => c.assetId === change.assetId || (change.entryId && c.entryId === change.entryId),
        )
      )
        conflict("资产成长关联");
    }
    result.changes = deduplicate([...result.changes, ...incoming.changes], (c) => c.id, "成长记录编号");
  }
  return result;
}

export async function pack(book: Book) {
  const value = validateBook(book);
  return {
    format: "wanxiang-book",
    version: 3,
    exportedAt: new Date().toISOString(),
    book: value,
    digest: await hashWorkspaceContent(value),
  };
}

export async function unpack(raw: string, origin: string, current?: Book): Promise<Book> {
  const data = JSON.parse(raw);
  if (!data || typeof data !== "object") throw new Error("无法识别此文件");
  if (data.format === "wanxiang-book") {
    if (data.version !== 3 || !data.book || data.digest !== (await hashWorkspaceContent(data.book)))
      throw new Error("版本不支持或校验未通过");
    const restored = validateBook(data.book);
    if (canonicalStringify(restored) !== canonicalStringify(data.book))
      throw new Error("新版备份包含需转换的字段，请先核对原文");
    return restored;
  }
  let book: Book;
  if (data.format === "sw-partitions") {
    const { backup, selected, base } = fromParts(data.parts, current);
    book = migrate(backup);
    if (base) book = mergePartial(base, book, selected);
  } else if (data.format === "sw-workspace-backup") {
    data.inventory = readInventory(data.inventory);
    if (data.version === 2) data.accounting = readEntries(data.accounting);
    book = migrate(parseWorkspaceBackup(data, defaults, marketNames));
  } else {
    const points = readInventory(data).snapshots;
    book = structuredClone(current ?? blankBook());
    const byDate = new Map(book.snapshots.map((s) => [s.effectiveDate, s]));
    for (const s of points) byDate.set(s.effectiveDate, s);
    book.snapshots = [...byDate.values()];
  }
  if (!book.sources.some((s) => s.raw === raw)) book.sources.push({ at: new Date().toISOString(), origin, raw });
  return validateBook(book);
}

export function counts(b: Book) {
  return [
    b.snapshots.length + " 天库存",
    b.entries.length + " 笔流水",
    b.changes.length + " 次成长",
    b.settings.gemPriceHistory.length + " 份行情",
    Object.values(b.settings.overrides).filter((v) => v.done).length + " 项已完成",
    ...(b.unassigned.length ? [b.unassigned.length + " 笔待分配"] : []),
    ...(b.publish.draft ? ["有发布草稿"] : []),
  ].join(" · ");
}
