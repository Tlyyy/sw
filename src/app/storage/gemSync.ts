import { canonicalStringify } from "../../sync/crypto";
import { currentCatalog, validateBook, type AssetChange, type Book } from "../model";

export class GemSyncConflict extends Error {}

const same = (left: unknown, right: unknown) => canonicalStringify(left) === canonicalStringify(right);

// Track edits at commit time. Old local records and imported backups are not an upload queue.
export function pendingGems(before: Book, after: Book, pending: readonly string[] = []): string[] {
  const ids = new Set(pending);
  const prior = new Map(before.changes.map((change) => [change.id, change]));
  for (const row of after.changes) {
    if (row.equipment?.gem && !same(prior.get(row.id), row)) ids.add(row.id);
  }
  return [...ids];
}

function conflict(row: AssetChange): never {
  throw new GemSyncConflict(row.assetId.replace(":equipment:", " · ") + " 的宝石记录有冲突，请核对账本。");
}

// A gem observation depends on prior gems and 易成长. Compare other fields only if
// the same edit also changes them, so a separate rename or repair remains independent.
function basis(rows: AssetChange[], end: number, row: AssetChange) {
  const prior = rows.slice(0, end).filter((r) => r.assetId === row.assetId && r.equipment);
  const item = currentCatalog({ changes: prior }).equipment.find((gear) => gear.id === row.assetId);
  if (!item) conflict(row);
  const fields = Object.keys(row.equipment ?? {}) as Array<keyof typeof item>;
  return {
    gems: prior.filter((r) => r.equipment?.gem),
    growth: item.effects.includes("易成长"),
    values: fields.map((field) => item[field]),
  };
}

function merge(target: Book, source: Book, pending?: Set<string>): Book {
  const changes = [...target.changes];
  const positions = new Map(changes.map((c, index) => [c.id, index]));
  const entries = new Map(target.entries.map((e) => [e.id, e]));
  const linked = new Map(source.entries.map((e) => [e.id, e]));
  const included = (c: AssetChange) => !!c.equipment?.gem && (!pending || pending.has(c.id));
  const voids = new Set(source.changes.filter((c) => c.voidedAt && included(c)).map((c) => c.id));
  let changed = false;
  for (const [i, row] of source.changes.entries()) {
    if (!included(row)) continue;
    const pos = positions.get(row.id);
    const existing = pos === undefined ? undefined : changes[pos];
    const entry = row.entryId ? linked.get(row.entryId) : undefined;
    const previous = row.entryId ? entries.get(row.entryId) : undefined;
    if (existing && same(existing, row) && same(entry, previous)) continue;

    if (
      row.entryId &&
      (!entry ||
        entry.source !== "gem" ||
        entry.groupId ||
        entry.status !== (row.voidedAt ? "void" : "confirmed") ||
        source.changes.some((c) => c.id !== row.id && c.entryId === row.entryId) ||
        changes.some((c) => c.id !== row.id && c.entryId === row.entryId))
    ) conflict(row);

    if (pos !== undefined) {
      // The one allowed in-place transition is voiding a settlement and its matching expense.
      if (
        !row.voidedAt ||
        existing?.voidedAt ||
        !previous ||
        previous.status !== "confirmed" ||
        !same({ ...existing, voidedAt: row.voidedAt }, row) ||
        !same({ ...previous, status: "void" }, entry) ||
        changes.slice(pos + 1).some((c) => c.assetId === row.assetId && !c.voidedAt && !voids.has(c.id))
      ) conflict(row);
    } else if (previous) conflict(row);

    if (!same(basis(changes, pos ?? changes.length, row), basis(source.changes, i, row)))
      conflict(row);
    changes[pos ?? changes.length] = row;
    if (entry) entries.set(entry.id, entry);
    changed = true;
  }
  return changed ? validateBook({ ...target, changes, entries: [...entries.values()] }) : target;
}

export function planGemSync(local: Book, remote: Book, pending: readonly string[]): { upload?: Book; local: Book } {
  const ids = new Set(pending);
  const gems = new Set(local.changes.filter((c) => c.equipment?.gem).map((c) => c.id));
  if (pending.some((id) => !gems.has(id))) throw new GemSyncConflict("待同步的宝石记录缺失，请核对账本。");
  const next = ids.size ? merge(remote, local, ids) : remote;
  const updated = merge(local, next);
  // On concurrent saves, the server's append order is authoritative across independent slots.
  // Retain local order when there are unrelated unsynced records.
  const notPending = (row: AssetChange) => !ids.has(row.id);
  if (updated !== local && ids.size && same(updated.changes.filter(notPending), next.changes.filter(notPending)))
    updated.changes = next.changes;
  return next === remote ? { local: updated } : { upload: next, local: updated };
}
