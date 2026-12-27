import { canonicalStringify } from "../../sync/crypto";
import { GemSyncConflict, planGemSync } from "./gemSync";
import { planDataSync } from "./dataSync";
import { planStockSync } from "./stockSync";
import type { Revision, SyncState } from "./vault";
import type { Book } from "../model";

export function pendingLabel(state?: SyncState) {
  if (state?.pendingData?.length) return "账本";
  const stock = state?.pendingStock?.length;
  const gems = state?.pendingGems?.length;
  return stock && gems ? "库存和宝石" : stock ? "库存" : gems ? "宝石" : "";
}

// All queues share one authenticated read and at most one encrypted write.
export function planAutoSync(start: Revision, remote: Book) {
  const ids = start.pendingGems ?? [];
  const edits = start.pendingStock ?? [];
  const stock = planStockSync(start.book.snapshots, remote.snapshots, edits, start.stockBase);
  let local = start.book;
  let next = remote;
  let gemWarning = "";
  try {
    // Drain gem-only edits saved by a previous release without treating other
    // old local records as new edits. New gem changes use the asset queue.
    if (ids.length) {
      const gems = planGemSync(local, remote, ids);
      local = gems.local;
      next = gems.upload ?? next;
    }
  } catch (e) {
    if (!(e instanceof GemSyncConflict)) throw e;
    gemWarning = e.message;
  }
  const data = planDataSync(local, next, start.pendingData, start.dataBase);
  local = data.local;
  next = data.upload ?? next;
  const stockPull = stock.local !== start.book.snapshots;
  if (stockPull) local = { ...local, snapshots: stock.local };
  if (stock.upload) next = { ...next, snapshots: stock.upload };
  const synced = pendingLabel({
    pendingStock: edits.length > stock.remaining.length ? edits : undefined,
    pendingGems: gemWarning ? undefined : ids,
    pendingData: (start.pendingData?.length ?? 0) > data.remaining.length ? start.pendingData : undefined,
  });
  const pulled = data.pulled ? "账本" : stockPull ? "库存" : "";
  const conflict = stock.conflicts[0];
  const warning = conflict
    ? conflict.id + " · " + conflict.date + " 库存有冲突，点击核对。"
    : data.conflicts.length
      ? data.conflicts[0].label +
        (data.conflicts[0].historical ? " 的历史记录不同，点击核对。" : " 有冲突，点击核对。")
      : gemWarning;
  const baseline =
    canonicalStringify(local.snapshots) === canonicalStringify(next.snapshots)
      ? local.snapshots
      : next.snapshots;
  return {
    local,
    upload: next === remote ? undefined : next,
    conflicts: stock.conflicts,
    dataConflicts: data.conflicts,
    warning,
    label:
      synced === "账本" && warning
        ? "已同步无冲突的修改"
        : synced
          ? synced + "已同步"
          : pulled
            ? "已从云端更新" + pulled
            : "",
    state: {
      stockBase: baseline,
      dataBase: canonicalStringify(local) === canonicalStringify(next) ? local : next,
      pendingData: data.remaining,
      pendingGems: gemWarning ? ids : undefined,
      pendingStock: stock.remaining,
    } satisfies SyncState,
  };
}
