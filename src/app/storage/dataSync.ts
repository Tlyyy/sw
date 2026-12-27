import { catalog } from "../../data/catalog";
import { formatGemLevel } from "../../domain/gems";
import { canonicalStringify } from "../../sync/crypto";
import { amounts, clock } from "../ledger/display";
import { validateBook, type Book } from "../model";

type Settings = Book["settings"];
type Change = Book["changes"][number];
type Entry = Book["entries"][number];
type Group = {
  changes: Change[];
  entries: Entry[];
  overrides: Settings["overrides"];
  value?: unknown;
};
export interface DataEdit {
  key: string;
  label: string;
  base: string;
  submitted?: string;
}
export interface DataConflict {
  key: string;
  label: string;
  local: string;
  remote: string;
  localVersion: string;
  remoteVersion: string;
  historical: boolean;
}
export interface DataAttempt {
  from: Book;
  to: Book;
}

const taskAssets = new Map(
  catalog.pets.filter((p) => p.beastType).map((p) => [p.accountId + ":" + p.beastType, p.id]),
);
const settingNames: Record<keyof Settings["settings"], string> = {
  startDate: "开始日期",
  thisWeekEggs: "本周蛋数",
  weeklyEggs: "每周蛋数",
  weeklyDedicatedEggs: "每周专用蛋",
  weeklyRegularEggs: "每周普通蛋",
  weeklySilverWan: "每周银子（万）",
  thisWeekInnerShards: "本周内丹碎片",
  weeklyInnerShards: "每周内丹碎片",
  eggPriceWan: "普通蛋单价（万）",
};
const settingKeys = Object.keys(settingNames) as (keyof typeof settingNames)[];
const asset = (id: string) => "asset/" + id;
const history = (id: string) => "price/" + id;
function task(id: string) {
  const pet = taskAssets.get(id.split(":").slice(0, 2).join(":"));
  return pet ? asset(pet) : "task/" + id;
}

// A growth action owns its payment and task flag. Transfer legs share a key.
// Keep the original record order within each asset, including voided actions.
function index(book: Book) {
  const groups = new Map<string, Group>();
  function group(key: string) {
    if (!groups.has(key)) groups.set(key, { entries: [], changes: [], overrides: {} });
    return groups.get(key)!;
  }
  const linked = new Map<string, string>();
  for (const row of book.changes) {
    group(asset(row.assetId)).changes.push(row);
    if (row.entryId) linked.set(row.entryId, asset(row.assetId));
  }
  function entryKey(row: Entry) {
    return row.groupId ? "transfer/" + row.groupId : (linked.get(row.id) ?? "entry/" + row.id);
  }
  for (const row of book.entries) group(entryKey(row)).entries.push(row);
  const s = book.settings;
  for (const [id, value] of Object.entries(s.overrides)) group(task(id)).overrides[id] = value;
  for (const row of s.gemPriceHistory) group(history(row.id)).value = row;
  group("prices").value = s.gemPriceOverrides;
  group("recent").value = book.ui.recentAccount;
  group("forecast").value = book.forecast;
  group("target").value = s.gemPlan.targetLevel;
  group("weeklyIncome").value = s.gemPlan.weeklyIncomeWan;
  for (const key of settingKeys) group(key).value = s.settings[key];
  const versions = new Map<string, string>();
  function version(key: string) {
    if (!versions.has(key)) versions.set(key, canonicalStringify(groups.get(key) ?? null));
    return versions.get(key)!;
  }
  return { book, groups, version, entryKey };
}
type Index = ReturnType<typeof index>;

function label(key: string, group: Group) {
  if (key.startsWith("asset/")) {
    const id = key.slice(6);
    const pet = catalog.pets.find((p) => p.id === id);
    return pet
      ? pet.accountId + " · " + pet.name + " #" + id.split(":").at(-1)
      : id.replace(":equipment:", " · ");
  }
  if (group.entries.length) {
    const entry = group.entries[0];
    const out = group.entries.find((row) => row.legs[0].kind === "transfer-out");
    const into = group.entries.find((row) => row.legs[0].kind === "transfer-in");
    const who = out && into ? out.accountId + " → " + into.accountId : entry.accountId;
    return who + " · " + entry.effectiveDate + (entry.groupId ? " 转账" : " 流水");
  }
  if (key.startsWith("price/") || key === "prices") return "宝石行情";
  if (key === "recent") return "最近账号";
  if (key === "forecast") return "预算来源";
  if (key === "target") return "宝石目标段位";
  if (key === "weeklyIncome") return "每号周预算（万）";
  return settingNames[key as keyof typeof settingNames] ?? "神兽进度";
}

function describe(key: string, group?: Group): string {
  if (!group) return "无记录";
  const last = group.changes.at(-1);
  if (last) {
    const gem = last.equipment?.gem;
    const detail = gem
      ? [
          gem.name,
          formatGemLevel(gem.level),
          gem.progress?.current != null ? gem.progress.current + " 颗" : "",
        ].join(" ")
      : [
          last.label,
          last.equipment?.name,
          last.equipment?.durability != null && "耐久 " + last.equipment.durability,
          last.pet?.level && last.pet.level + " 级",
          last.pet?.skills?.join("、"),
        ]
          .filter(Boolean)
          .join(" · ");
    return (
      last.date +
      " " +
      clock(last.at) +
      " · " +
      detail +
      (last.voidedAt ? "（已撤销）" : "") +
      "\n" +
      group.changes.length +
      " 次成长 · " +
      group.entries.length +
      " 笔关联流水"
    );
  }
  const entry = group.entries[0];
  if (entry)
    return [
      clock(entry.occurredAt),
      entry.note,
      ...entry.legs.map((leg) => amounts(leg.resources)),
      entry.status === "void" && "已撤销",
    ]
      .filter(Boolean)
      .join(" · ");
  if (key === "forecast") return group.value === "manual" ? "手动预算" : "近 " + group.value + " 天";
  if (key === "target") return formatGemLevel(String(group.value));
  if (key === "prices")
    return (
      Object.entries(group.value as Settings["gemPriceOverrides"])
        .map(([name, price]) => name + " " + price)
        .join(" · ") || "默认价格"
    );
  if (key.startsWith("price/")) return (group.value as Settings["gemPriceHistory"][number]).capturedAt;
  if (group.value !== undefined) return String(group.value);
  return Object.entries(group.overrides)
    .map(([id, row]) => id + (row.done ? " 已完成" : " 未完成"))
    .join(" · ");
}

// Replace selected groups only. On an ordinary append, keep the target's
// historical order across assets as well as the source's order of new actions.
function copyGroups(target: Index, source: Index, keys: Set<string>): Book {
  if (!keys.size) return target.book;
  const dst = target.book,
    src = source.book;
  const s = src.settings,
    t = dst.settings;
  const selected = (row: Change) => keys.has(asset(row.assetId));
  const positions = new Map<string, number>();
  const changes = dst.changes.flatMap((row) => {
    if (!selected(row)) return [row];
    const key = asset(row.assetId);
    const pos = positions.get(key) ?? 0;
    positions.set(key, pos + 1);
    const next = source.groups.get(key)?.changes[pos];
    return next ? [next] : [];
  });
  const included = new Set(changes.map((row) => row.id));
  const appended = src.changes.filter((row) => selected(row) && !included.has(row.id));
  const entries = [
    ...dst.entries.filter((row) => !keys.has(target.entryKey(row))),
    ...src.entries.filter((row) => keys.has(source.entryKey(row))),
  ];
  const settings = { ...t.settings };
  for (const field of settingKeys) {
    if (keys.has(field)) Object.assign(settings, { [field]: s.settings[field] });
  }
  const overrides = Object.fromEntries([
    ...Object.entries(t.overrides).filter(([id]) => !keys.has(task(id))),
    ...Object.entries(s.overrides).filter(([id]) => keys.has(task(id))),
  ]);
  return validateBook({
    ...dst,
    entries,
    changes: [...changes, ...appended],
    ui: { ...dst.ui, recentAccount: keys.has("recent") ? src.ui.recentAccount : dst.ui.recentAccount },
    forecast: keys.has("forecast") ? src.forecast : dst.forecast,
    settings: {
      ...t,
      overrides,
      settings,
      gemPlan: {
        targetLevel: keys.has("target") ? s.gemPlan.targetLevel : t.gemPlan.targetLevel,
        weeklyIncomeWan: keys.has("weeklyIncome") ? s.gemPlan.weeklyIncomeWan : t.gemPlan.weeklyIncomeWan,
      },
      gemPriceOverrides: keys.has("prices") ? s.gemPriceOverrides : t.gemPriceOverrides,
      gemPriceHistory: [
        ...t.gemPriceHistory.filter((row) => !keys.has(history(row.id))),
        ...s.gemPriceHistory.filter((row) => keys.has(history(row.id))),
      ],
    },
  });
}

// Only user edits enter the queue. A different local archive or a previously
// unsent record is never treated as a request to publish a whole book.
export function pendingData(before: Book, after: Book, pending: DataEdit[] = [], attempt?: DataAttempt) {
  const result = new Map(pending.map((edit) => [edit.key, edit]));
  const prev = index(before),
    next = index(after);
  const sent = attempt && index(attempt.to),
    from = attempt && index(attempt.from);
  for (const [key, group] of next.groups) {
    const base = prev.version(key);
    if (next.version(key) === base) continue;
    const edit = result.get(key);
    if (edit && from && sent?.version(key) === base) {
      result.set(key, { ...edit, base: from.version(key), submitted: base });
    } else if (!edit) result.set(key, { key, base, label: label(key, group) });
  }
  return [...result.values()];
}

// Old devices have no verified baseline. Accept a strict continuation of a
// known asset, but never assume a default setting is an unedited setting.
function continuation(mine: Group, theirs: Group) {
  if (!mine.changes.length || mine.changes.length >= theirs.changes.length) return false;
  const entries = new Map(theirs.entries.map((entry) => [entry.id, entry]));
  const same = (a: unknown, b: unknown) => canonicalStringify(a) === canonicalStringify(b);
  return (
    mine.changes.every((row, i) => same(row, theirs.changes[i])) &&
    mine.entries.every((row) => same(row, entries.get(row.id))) &&
    Object.entries(mine.overrides).every(([key, value]) => same(value, theirs.overrides[key]))
  );
}

export function planDataSync(local: Book, remote: Book, pending: DataEdit[] = [], baseline?: Book) {
  const mine = index(local),
    theirs = index(remote),
    prior = baseline && index(baseline);
  const queued = new Map(pending.map((edit) => [edit.key, edit]));
  const push = new Set<string>(),
    pull = new Set<string>();
  const conflicts: DataConflict[] = [];
  const remaining: DataEdit[] = [];
  for (const key of new Set([...queued.keys(), ...mine.groups.keys(), ...theirs.groups.keys()])) {
    const edit = queued.get(key);
    const left = mine.groups.get(key),
      right = theirs.groups.get(key);
    const localVersion = mine.version(key),
      remoteVersion = theirs.version(key);
    if (localVersion === remoteVersion) continue;
    if (
      edit &&
      left &&
      (remoteVersion === edit.base || remoteVersion === edit.submitted || key === "recent")
    ) {
      push.add(key);
    } else if (
      !edit &&
      right &&
      (!left || localVersion === prior?.version(key) || (!prior && continuation(left, right)))
    ) {
      pull.add(key);
    } else {
      if (edit) remaining.push(edit);
      conflicts.push({
        key,
        label: edit?.label ?? label(key, left ?? right!),
        historical: !edit,
        localVersion,
        remoteVersion,
        local: describe(key, left),
        remote: describe(key, right),
      });
    }
  }
  const next = copyGroups(theirs, mine, push);
  let updated = copyGroups(mine, theirs, pull);
  // Two independent appends can have a different interleaving on either side.
  // Normalize to server order only if each local group is actually identical.
  if (updated !== local || push.size) {
    const left = index(updated),
      right = index(next);
    if (
      left.groups.size === right.groups.size &&
      [...left.groups.keys()].every((k) => left.version(k) === right.version(k))
    ) {
      updated = {
        ...updated,
        changes: next.changes,
        settings: { ...updated.settings, gemPriceHistory: next.settings.gemPriceHistory },
      };
    }
  }
  return {
    local: updated,
    upload: next === remote ? undefined : next,
    remaining,
    conflicts,
    pulled: pull.size > 0,
  };
}

export function resolveDataConflict(
  local: Book,
  remote: Book,
  pending: DataEdit[],
  row: DataConflict,
  side: "local" | "remote",
) {
  const mine = index(local),
    theirs = index(remote);
  const edit = pending.find((item) => item.key === row.key);
  if (
    !!edit === row.historical ||
    mine.version(row.key) !== row.localVersion ||
    theirs.version(row.key) !== row.remoteVersion
  )
    throw new Error("记录已更新，请重新核对。");
  const rest = pending.filter((item) => item !== edit);
  if (side === "local")
    return { book: local, pending: [...rest, { key: row.key, label: row.label, base: row.remoteVersion }] };
  return { book: copyGroups(mine, theirs, new Set([row.key])), pending: rest };
}
