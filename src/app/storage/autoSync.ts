import { canonicalStringify } from "../../sync/crypto";
import { GemSyncConflict, planGemSync } from "./gemSync";
import { planStockSync } from "./stockSync";
import type { Revision, SyncState } from "./vault";
import type { Book } from "../model";

export function pendingLabel(state?: SyncState) {
  const stock = state?.pendingStock?.length;
  const gems = state?.pendingGems?.length;
  return stock && gems ? "库存和宝石" : stock ? "库存" : gems ? "宝石" : "";
}

// Both features share a single encrypted cloud record. Compose their changes
// against one read, then submit and acknowledge at most one version.
export function planAutoSync(start: Revision, remote: Book) {
  const ids = start.pendingGems ?? [];
  const edits = start.pendingStock ?? [];
  const stock = planStockSync(start.book.snapshots, remote.snapshots, edits, start.stockBase);
  let local = start.book;
  let next = remote;
  let gemWarning = "";
  try {
    const gems = planGemSync(local, remote, ids);
    local = gems.local;
    next = gems.upload ?? next;
  } catch (e) {
    if (!(e instanceof GemSyncConflict)) throw e;
    gemWarning = e.message;
  }
  const gemPull = local !== start.book;
  const stockPull = stock.local !== start.book.snapshots;
  if (stockPull) local = { ...local, snapshots: stock.local };
  if (stock.upload) next = { ...next, snapshots: stock.upload };
  const synced = pendingLabel({
    pendingStock: edits.length > stock.remaining.length ? edits : undefined,
    pendingGems: gemWarning ? undefined : ids,
  });
  const pulled = stockPull && gemPull ? "库存和宝石" : stockPull ? "库存" : gemPull ? "宝石" : "";
  const conflict = stock.conflicts[0];
  const warning = conflict ? conflict.id + " · " + conflict.date + " 库存有冲突，点击核对。" : gemWarning;
  const baseline =
    canonicalStringify(local.snapshots) === canonicalStringify(next.snapshots)
      ? local.snapshots
      : next.snapshots;
  return {
    local,
    upload: next === remote ? undefined : next,
    conflicts: stock.conflicts,
    warning,
    label: synced ? synced + "已同步" : pulled ? "已从云端更新" + pulled : "",
    state: {
      stockBase: baseline,
      pendingGems: gemWarning ? ids : undefined,
      pendingStock: stock.remaining,
    } satisfies SyncState,
  };
}
