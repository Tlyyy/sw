import { accountTime } from "../../domain/inventory";
import { accountIds, type AccountId, type InventoryDay } from "../../domain/types";
import { metrics } from "./display";
import {
  balanceOf,
  dateRange,
  intervalTotals,
  movementKind,
  report,
  type Ledger,
  type Metric,
  type Status,
} from "./engine";

export const periods = { day: "日", week: "周", month: "月" };
export type Period = keyof typeof periods;
export const views = { overview: "收支概览", movements: "流水明细", history: "历史库存" };
export type View = keyof typeof views;

interface Selection {
  today: string;
  date: string;
  period: Period;
  account?: AccountId;
  price: number;
  metric: Metric;
}

// The overview, drilldown and CSV all use the same closed date range.
export function statement(ledger: Ledger, selection: Selection) {
  const { today, date, period, account, price, metric } = selection;
  const { from, to } = dateRange(date, period);
  const end = to < today ? to : today;
  const rows = [...accountIds, undefined].map((id) => {
    const noInventory = !ledger.snapshots.some((s) => !id || s.accounts[id]);
    return {
      id,
      noInventory,
      empty: noInventory && !ledger.rows.some(({ entry }) => !id || entry.accountId === id),
      totals: report(ledger, from, end, id, metric, price),
    };
  });
  const { totals, empty, noInventory } = rows.find(({ id }) => id === account)!;
  const outside = new Set(totals.crossing);
  const intervals = [...totals.included, ...totals.crossing]
    .sort(
      (a, b) =>
        b.to.effectiveDate.localeCompare(a.to.effectiveDate) ||
        b.from.effectiveDate.localeCompare(a.from.effectiveDate),
    )
    .map((pair) => {
      const accounts = account ? [account] : pair.accounts;
      const readings = accounts.map((id) => ({
        id,
        fromAt: accountTime(pair.from, id)!,
        toAt: accountTime(pair.to, id)!,
        result: intervalTotals([pair], id, metric, price),
      }));
      return {
        ...pair,
        accounts,
        readings,
        sameTime: readings.every((r) => r.fromAt === readings[0].fromAt && r.toAt === readings[0].toAt),
        outside: outside.has(pair),
        result: intervalTotals([pair], account, metric, price),
        count: pair.entries.filter((entry) => !account || entry.accountId === account).length,
      };
    });
  return {
    ...selection,
    from,
    to,
    end,
    days: 1 + (Date.parse(end) - Date.parse(from)) / 86_400_000,
    resource: metrics[metric],
    estimated: metric === "equivalent",
    rows,
    totals,
    intervals,
    empty,
    noInventory,
  };
}
export type Statement = ReturnType<typeof statement>;

export interface Filter {
  from: string;
  to: string;
  text: string;
  status: Status | "";
  type: ReturnType<typeof movementKind> | "";
  settledFrom: string;
  settledOn: string;
}
export function filters(values: Partial<Filter> = {}): Filter {
  return { from: "", to: "", text: "", status: "", type: "", settledFrom: "", settledOn: "", ...values };
}
function within(date: string, { from, to }: Filter) {
  return (!from || date >= from) && (!to || date <= to);
}

export function stockReadings(day: InventoryDay, account?: AccountId) {
  return (account ? [account] : accountIds).flatMap((id) => {
    const balance = day.accounts[id];
    const recordedAt = accountTime(day, id);
    return balance && recordedAt ? [{ id, balance, recordedAt }] : [];
  });
}

export function historyRows(ledger: Ledger, filter: Filter, account?: AccountId) {
  return ledger.snapshots
    .filter((s) => within(s.effectiveDate, filter) && (!account || s.accounts[account]))
    .reverse()
    .map((s) => {
      const readings = stockReadings(s, account);
      const sameTime = readings.every((r) => r.recordedAt === readings[0].recordedAt);
      return { ...s, readings, sameTime, balance: balanceOf(s, account) };
    });
}
export type Observation = ReturnType<typeof historyRows>[number];

// Pair first, then filter. Filtering by account would otherwise lose the
// counterparty of every transfer in that account.
export function movements(ledger: Ledger, filter: Filter, account?: AccountId) {
  const peers = new Map<string, AccountId>();
  const groups = new Map<string, { id: string; accountId: AccountId }>();
  for (const { entry } of ledger.rows) {
    if (!entry.groupId || !entry.legs.some((leg) => leg.kind.startsWith("transfer-"))) continue;
    const peer = groups.get(entry.groupId);
    if (!peer) groups.set(entry.groupId, entry);
    else {
      peers.set(entry.id, peer.accountId);
      peers.set(peer.id, entry.accountId);
    }
  }
  const search = filter.text.trim().toLowerCase();
  return ledger.rows
    .filter(({ entry, status, settledFrom, settledOn }) => {
      if (account && account !== entry.accountId) return false;
      if (filter.status && filter.status !== status) return false;
      if (filter.settledFrom && filter.settledFrom !== settledFrom) return false;
      if (filter.settledOn && filter.settledOn !== settledOn) return false;
      if (!within(entry.effectiveDate, filter)) return false;
      if (filter.type && !entry.legs.some((leg) => movementKind(entry, leg) === filter.type)) return false;
      return (
        !search ||
        [entry.note, entry.accountId, entry.taskId, ...entry.legs.map((leg) => leg.note)].some((value) =>
          value?.toLowerCase().includes(search),
        )
      );
    })
    .reverse()
    .map((row) => ({ ...row, peer: peers.get(row.entry.id) }));
}
export type Movement = ReturnType<typeof movements>[number];
