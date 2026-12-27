import type { AccountingEntry } from "../../domain/accounting";
import {
  accountIds,
  type AccountId,
  type InventoryBalance,
  type InventoryDay,
  type InventorySnapshot,
} from "../../domain/types";
import { accountTime, isDateKey } from "../../domain/inventory";
import { stamp } from "../model";
import { clock } from "../ledger/display";
import { latest } from "../ledger/engine";

export const fields = [
  ["silverWan", "银子（万）"],
  ["regularEggs", "普通蛋"],
  ["dedicatedEggs", "专用蛋"],
  ["innerShardCount", "内丹碎片"],
] as const;
export const types = { expense: "支出", income: "收入", transfer: "转账", adjust: "调整" };
export type Kind = keyof typeof types;
export const empty = (): InventoryBalance => ({
  silverWan: 0,
  dedicatedEggs: 0,
  regularEggs: 0,
  innerShardCount: 0,
});
export function inventoryDraft(prior?: InventoryDay): InventorySnapshot["accounts"] {
  return Object.fromEntries(
    accountIds.map((id) => [id, prior?.accounts[id] ? { ...prior.accounts[id] } : empty()]),
  ) as InventorySnapshot["accounts"];
}

export function stockDraft(snapshots: InventoryDay[], date: string, account?: AccountId) {
  const day = snapshots.find((s) => s.effectiveDate === date);
  const balances = inventoryDraft(day);
  const times = {} as Record<AccountId, string>;
  const selected: AccountId[] = [];
  for (const id of accountIds) {
    const at = day && accountTime(day, id);
    times[id] = at ? clock(at) : "";
    if (!at) {
      const last = latest({ snapshots }, date, id)?.accounts[id];
      if (last) balances[id] = { ...last };
    }
    if (account ? account === id : !day || at) selected.push(id);
  }
  return { balances, times, selected, separate: !account && !!day?.accountTimes };
}

// A new count inherits that account's latest balance. Compare the exact source,
// including its cut-off, without using another account's daily maximum time.
export function stockSourceChanged(
  opened: InventoryDay[],
  current: InventoryDay[],
  date: string,
  id: AccountId,
) {
  const before = latest({ snapshots: opened }, date, id);
  const after = latest({ snapshots: current }, date, id);
  if (!before || !after) return before !== after;
  return (
    before.effectiveDate !== after.effectiveDate ||
    accountTime(before, id) !== accountTime(after, id) ||
    fields.some(([key]) => before.accounts[id]![key] !== after.accounts[id]![key])
  );
}

export function validateAmounts(balance: InventoryBalance, stock = false) {
  for (const [key] of fields) {
    const n = balance[key];
    if (stock && key === "innerShardCount" && n === null) continue;
    if (
      typeof n !== "number" ||
      !Number.isFinite(n) ||
      n < 0 ||
      (key !== "silverWan" && !Number.isSafeInteger(n))
    )
      throw new Error("物品数量须为非负整数，空白项请填写 0");
  }
}

// Editing yesterday's inventory must keep its original cut-off, down to the millisecond.
export function entryTime(
  date: string,
  time: string,
  today: string,
  stock: boolean,
  prior?: Pick<InventoryDay, "effectiveDate" | "recordedAt">,
) {
  if (!isDateKey(date) || date > today) throw new Error("请选择今天或之前的日期");
  const normalized = /^\d{2}:\d{2}$/.test(time) ? time + ":00" : time;
  if (normalized && !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(normalized))
    throw new Error("请按时、分、秒填写有效时间");
  const original = stock && prior?.effectiveDate === date && normalized === clock(prior.recordedAt);
  const at = original
    ? prior.recordedAt
    : stamp(date, time || (stock && date !== today ? "23:59:59" : undefined));
  if (Date.parse(at) > Date.now()) throw new Error("记录时间不能晚于当前时间");
  return at;
}

export function movementDraft(account: AccountId) {
  return {
    account,
    destination: accountIds.find((id) => id !== account)!,
    type: "expense" as Kind,
    decrease: false,
    note: "",
    resource: empty(),
  };
}
export type MovementDraft = ReturnType<typeof movementDraft>;
export function movements(draft: MovementDraft, date: string, at: string): AccountingEntry[] {
  const { account, destination, type, decrease, note, resource } = draft;
  validateAmounts(resource);
  if (!Object.values(resource).some(Boolean)) throw new Error("请至少填写一种资源的数量");
  const groupId = type === "transfer" ? crypto.randomUUID() : undefined;
  const recordedAt = new Date().toISOString();
  function create(accountId: AccountId, kind: AccountingEntry["legs"][number]["kind"]): AccountingEntry {
    return {
      id: crypto.randomUUID(),
      accountId,
      effectiveDate: date,
      recordedAt,
      occurredAt: at,
      note: note.trim() || types[type],
      status: "confirmed",
      source: type,
      groupId,
      legs: [
        {
          kind,
          resources: {
            silverWan: resource.silverWan,
            regularEggs: resource.regularEggs,
            dedicatedEggs: resource.dedicatedEggs,
            innerShards: resource.innerShardCount,
          },
        },
      ],
    };
  }
  if (type === "transfer") {
    if (account === destination) throw new Error("请选择不同的账号");
    return [create(account, "transfer-out"), create(destination, "transfer-in")];
  }
  if (type === "expense") return [create(account, "expense")];
  return [create(account, type === "adjust" && decrease ? "adjustment-decrease" : "adjustment-increase")];
}
