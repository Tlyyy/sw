import { accountIds, type AccountId, type InventoryBalance, type InventoryDay } from "../../domain/types";
import { accountTime, updateInventory } from "../../domain/inventory";

export interface StockReading {
  at: string;
  balance: InventoryBalance;
}
interface Slot {
  date: string;
  id: AccountId;
}
export interface StockEdit extends Slot {
  base: StockReading | null;
  // A second edit can be saved while the first is in flight.
  submitted?: StockReading;
}
export interface StockAttempt {
  from: InventoryDay[];
  to: InventoryDay[];
}
export interface StockConflict extends Slot {
  local: StockReading;
  remote: StockReading | null;
}
const key = ({ date, id }: Slot) => date + "/" + id;

function observation(day: InventoryDay | undefined, id: AccountId): StockReading | null {
  const at = day && accountTime(day, id);
  const balance = day?.accounts[id];
  return at && balance ? { at, balance } : null;
}

export function reading(days: InventoryDay[], date: string, id: AccountId) {
  return observation(
    days.find((day) => day.effectiveDate === date),
    id,
  );
}

export function sameReading(a: StockReading | null, b: StockReading | null) {
  if (!a || !b) return a === b;
  return (
    Date.parse(a.at) === Date.parse(b.at) &&
    a.balance.silverWan === b.balance.silverWan &&
    a.balance.dedicatedEggs === b.balance.dedicatedEggs &&
    a.balance.regularEggs === b.balance.regularEggs &&
    a.balance.innerShardCount === b.balance.innerShardCount
  );
}

// Called on normal edits only. A restore or import is never an instruction to upload history.
export function pendingStock(
  before: InventoryDay[],
  after: InventoryDay[],
  pending: StockEdit[] = [],
  attempt?: StockAttempt,
): StockEdit[] {
  const result = new Map(pending.map((row) => [key(row), row]));
  const previous = new Map(before.map((day) => [day.effectiveDate, day]));
  for (const day of after) {
    const date = day.effectiveDate;
    for (const id of accountIds) {
      const next = observation(day, id);
      if (!next) continue;
      const old = observation(previous.get(date), id);
      if (sameReading(old, next)) continue;
      const slot = key({ date, id });
      const edit = result.get(slot);
      const sent = attempt && reading(attempt.to, date, id);
      // Each new submission has already verified its own starting point.
      // The previous request may have succeeded even if its receipt was lost.
      if (edit && attempt && sent && sameReading(sent, old)) {
        result.set(slot, { date, id, base: reading(attempt.from, date, id), submitted: sent });
      } else if (!edit) {
        result.set(slot, { date, id, base: old });
      }
    }
  }
  return [...result.values()];
}

// Merge into the freshly authenticated server copy, never into a local backup.
// Only a queued date/account can be written. A conflict in one slot leaves the
// other accounts (and the gem queue) free to finish.
export function planStockSync(
  local: InventoryDay[],
  remote: InventoryDay[],
  pending: StockEdit[] = [],
  baseline?: InventoryDay[],
) {
  const queued = new Map(pending.map((row) => [key(row), row]));
  const conflicts: StockConflict[] = [];
  const remaining: StockEdit[] = [];
  let upload = remote;
  for (const edit of queued.values()) {
    const { id, date } = edit;
    const mine = reading(local, date, id);
    if (!mine) throw new Error("待同步的盘点记录缺失，请核对本机版本。");
    const theirs = reading(remote, date, id);
    if (sameReading(mine, theirs)) continue;
    if (!sameReading(edit.base, theirs) && !(edit.submitted && sameReading(edit.submitted, theirs))) {
      remaining.push(edit);
      conflicts.push({ id, date, local: mine, remote: theirs });
      continue;
    }
    upload = updateInventory(upload, date, [{ id, ...mine }]);
  }

  // Pull changes only over an unchanged local value. Unqueued counts from
  // older releases or restored backups can differ and must stay on this device.
  let updated = local;
  const existing = new Map(local.map((day) => [day.effectiveDate, day]));
  const known = new Map(baseline?.map((day) => [day.effectiveDate, day]));
  for (const day of remote) {
    const date = day.effectiveDate;
    const updates = accountIds.flatMap((id) => {
      const incoming = observation(day, id);
      if (!incoming || queued.has(key({ date, id }))) return [];
      const mine = observation(existing.get(date), id);
      if (sameReading(mine, incoming)) return [];
      const prior = observation(known.get(date), id);
      if (!sameReading(mine, prior)) return [];
      return [{ id, ...incoming }];
    });
    if (updates.length) updated = updateInventory(updated, date, updates);
  }
  return { local: updated, upload: upload === remote ? undefined : upload, remaining, conflicts };
}

export function resolveReading(
  days: InventoryDay[],
  pending: StockEdit[],
  row: StockConflict,
  side: "local" | "remote",
) {
  const { date, id, remote } = row;
  const rest = pending.filter((edit) => key(edit) !== key(row));
  if (rest.length === pending.length || !sameReading(reading(days, date, id), row.local))
    throw new Error("本机盘点已更新，请重新核对。");
  if (side === "local") return { days, pending: [...rest, { date, id, base: remote }] };
  if (remote) return { days: updateInventory(days, date, [{ id, ...remote }]), pending: rest };
  // Explicitly accepting a removed cloud observation only removes that slot.
  const others = accountIds.flatMap((other) => {
    const value = reading(days, date, other);
    return other !== id && value ? [{ id: other, ...value }] : [];
  });
  const without = days.filter((day) => day.effectiveDate !== date);
  return { days: others.length ? updateInventory(without, date, others) : without, pending: rest };
}
