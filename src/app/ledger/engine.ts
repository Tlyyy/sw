import type { Book } from "../model";
import type { AccountingEntry, AccountingResources } from "../../domain/accounting";
import { accountTime } from "../../domain/inventory";
import { accountIds, type AccountId, type InventoryBalance, type InventoryDay } from "../../domain/types";

type LedgerBook = Pick<Book, "entries" | "snapshots">;
export type Metric = keyof AccountingResources | "equivalent";
export type Status = "settled" | "pending" | "opening" | "draft" | "void";

export interface Row {
  entry: AccountingEntry;
  status: Status;
  settledFrom?: string;
  settledOn?: string;
}

export interface Interval {
  from: InventoryDay;
  to: InventoryDay;
  /** Only these accounts have consecutive observations on this pair of dates. */
  accounts: AccountId[];
  days: number;
  entries: AccountingEntry[];
}

export interface Ledger {
  snapshots: InventoryDay[];
  intervals: Interval[];
  rows: Row[];
}

export interface Summary {
  income: number | null;
  expense: number;
  net: number | null;
  days: number;
  pending: number;
}

const DAY = 86_400_000;
const round = (value: number) => Number(value.toFixed(6)) || 0;

/** Calendar operations on game date keys, independent of the browser's time zone. */
export function shiftDay(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

export function dateRange(anchor: string, period: "day" | "week" | "month") {
  if (period === "day") return { from: anchor, to: anchor };
  if (period === "week") {
    const from = shiftDay(anchor, -((new Date(anchor).getUTCDay() + 6) % 7));
    return { from, to: shiftDay(from, 6) };
  }
  const from = anchor.slice(0, 7) + "-01";
  const next = shiftDay(from, 31).slice(0, 7) + "-01";
  return { from, to: shiftDay(next, -1) };
}

export function latest(book: Pick<Book, "snapshots">, date: string, account?: AccountId) {
  let found: InventoryDay | undefined;
  let foundAt = 0;
  for (const snapshot of book.snapshots) {
    if (snapshot.effectiveDate > date) continue;
    const time = account ? accountTime(snapshot, account) : snapshot.recordedAt;
    if (!time) continue;
    if (
      !found ||
      snapshot.effectiveDate > found.effectiveDate ||
      (snapshot.effectiveDate === found.effectiveDate && Date.parse(time) >= foundAt)
    ) {
      found = snapshot;
      foundAt = Date.parse(time);
    }
  }
  return found;
}

// Backfills use the business date first. Within that date only the actual time
// of the movement matters, even if it was entered or corrected much later.
function after(entry: AccountingEntry, snapshot: InventoryDay) {
  return entry.effectiveDate === snapshot.effectiveDate
    ? Date.parse(entry.occurredAt) > Date.parse(accountTime(snapshot, entry.accountId)!)
    : entry.effectiveDate > snapshot.effectiveDate;
}

interface Timeline {
  points: { day: InventoryDay; interval?: Interval }[];
  cursor: number;
}

// Different accounts can skip different days. Share a report interval only
// when both endpoints match, while keeping the cut-offs account-specific.
function buildTimelines(snapshots: InventoryDay[]) {
  const timelines = new Map<AccountId, Timeline>();
  for (const id of accountIds) timelines.set(id, { points: [], cursor: 0 });
  const intervals: Interval[] = [];
  for (const to of snapshots) {
    const byStart = new Map<InventoryDay, Interval>();
    for (const [id, { points }] of timelines) {
      if (!to.accounts[id]) continue;
      const from = points.at(-1)?.day;
      if (!from) {
        points.push({ day: to });
        continue;
      }
      let interval = byStart.get(from);
      if (!interval) {
        interval = {
          from,
          to,
          accounts: [],
          days: (Date.parse(to.effectiveDate) - Date.parse(from.effectiveDate)) / DAY,
          entries: [],
        };
        byStart.set(from, interval);
        intervals.push(interval);
      }
      interval.accounts.push(id);
      points.push({ day: to, interval });
    }
  }
  return { timelines, intervals };
}

/** Each confirmed movement is in its account's opening balance, exactly
 * one (previous, current] pair or pending after that account's last count. */
export function reconcile(book: LedgerBook): Ledger {
  const byDate = new Map<string, InventoryDay>();
  for (const point of book.snapshots) {
    const old = byDate.get(point.effectiveDate);
    if (!old || Date.parse(point.recordedAt) >= Date.parse(old.recordedAt))
      byDate.set(point.effectiveDate, point);
  }
  const snapshots = [...byDate.values()].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  const { timelines, intervals } = buildTimelines(snapshots);
  const byId = new Map<string, AccountingEntry>();
  for (const entry of book.entries) {
    const old = byId.get(entry.id);
    if (!old || Date.parse(entry.recordedAt) >= Date.parse(old.recordedAt)) byId.set(entry.id, entry);
  }
  const entries = [...byId.values()].sort(
    (a, b) =>
      a.effectiveDate.localeCompare(b.effectiveDate) ||
      Date.parse(a.occurredAt) - Date.parse(b.occurredAt) ||
      a.id.localeCompare(b.id),
  );
  const rows = entries.map((entry): Row => {
    if (entry.status && entry.status !== "confirmed") return { entry, status: entry.status };
    const timeline = timelines.get(entry.accountId)!;
    const { points } = timeline;
    while (points[timeline.cursor] && after(entry, points[timeline.cursor].day)) timeline.cursor++;
    const point = points[timeline.cursor];
    if (!point) return { entry, status: "pending" };
    if (!point.interval) return { entry, status: "opening" };
    point.interval.entries.push(entry);
    return {
      entry,
      status: "settled",
      settledFrom: point.interval.from.effectiveDate,
      settledOn: point.day.effectiveDate,
    };
  });
  return { snapshots, intervals, rows };
}

export function movementKind(entry: AccountingEntry, leg: AccountingEntry["legs"][number]) {
  return entry.source === "income" && leg.kind === "adjustment-increase" ? "income" : leg.kind;
}

export function balanceOf(point: InventoryDay, account?: AccountId): AccountingResources {
  return sumBalances(point, account ? [account] : accountIds);
}

function sumBalances(point: InventoryDay, ids: readonly AccountId[]): AccountingResources {
  const result: AccountingResources = { silverWan: 0, dedicatedEggs: 0, regularEggs: 0, innerShards: 0 };
  for (const id of ids) {
    const item = point.accounts[id];
    if (!item) continue;
    result.silverWan = round(result.silverWan + item.silverWan);
    result.dedicatedEggs += item.dedicatedEggs;
    result.regularEggs += item.regularEggs;
    result.innerShards =
      item.innerShardCount === null || result.innerShards === null
        ? null
        : result.innerShards + item.innerShardCount;
  }
  return result;
}

/** Estimate spendable resources after the last observation. Never mutates it,
 * and never treats an unknown historical shard balance as a measured zero. */
export function available(
  book: LedgerBook,
  date: string,
  account: AccountId,
  ledger = reconcile(book),
): InventoryBalance | undefined {
  const snapshot = latest(ledger, date, account);
  if (!snapshot?.accounts[account]) return;
  const balance = { ...snapshot.accounts[account] };
  // Historical ranges can end before the latest settlement. Use the actual cut-off
  // for the requested day rather than the settlement status of the latest book.
  for (const { entry, status } of ledger.rows) {
    if (
      status === "draft" ||
      status === "void" ||
      entry.accountId !== account ||
      entry.effectiveDate > date ||
      !after(entry, snapshot)
    )
      continue;
    for (const { kind, resources } of entry.legs) {
      const sign = kind === "adjustment-increase" || kind === "transfer-in" ? 1 : -1;
      balance.silverWan = round(balance.silverWan + sign * resources.silverWan);
      balance.dedicatedEggs += sign * resources.dedicatedEggs;
      balance.regularEggs += sign * resources.regularEggs;
      if (balance.innerShardCount !== null) balance.innerShardCount += sign * (resources.innerShards ?? 0);
    }
  }
  return balance;
}

export function valueOf(item: AccountingResources, metric: Metric, eggPrice: number) {
  return metric === "equivalent" ? round(item.silverWan + item.regularEggs * eggPrice) : item[metric];
}

// Both the interval drilldown and the full report value precisely the same
// observation pairs. A drilldown doesn't need to rescan unrelated movements.
export function intervalTotals(
  intervals: Interval[],
  account: AccountId | undefined,
  metric: Metric,
  eggPrice: number,
) {
  const value = (item: AccountingResources) => valueOf(item, metric, eggPrice);
  let net = 0,
    applied = 0,
    transfer = 0,
    adjustment = 0,
    marked = 0;
  let measured = true;
  let days = 0;
  let coveredUntil = -Infinity;
  // Count the union of covered calendar days, even when several accounts'
  // observation windows overlap or a longer gap encloses shorter ones.
  const included = intervals.filter((pair) => !account || pair.accounts.includes(account));
  included.sort((a, b) => a.from.effectiveDate.localeCompare(b.from.effectiveDate));
  for (const interval of included) {
    const { from: start, to: end } = interval;
    const until = Date.parse(end.effectiveDate);
    days += Math.max(0, until - Math.max(coveredUntil, Date.parse(start.effectiveDate))) / DAY;
    coveredUntil = Math.max(coveredUntil, until);
    const ids = account ? [account] : interval.accounts;
    const opening = value(sumBalances(start, ids));
    const closing = value(sumBalances(end, ids));
    if (opening === null || closing === null) measured = false;
    else net += closing - opening;
    for (const entry of interval.entries) {
      if (account && entry.accountId !== account) continue;
      for (const leg of entry.legs) {
        const amount = value(leg.resources) ?? 0;
        switch (movementKind(entry, leg)) {
          case "expense":
            applied += amount;
            break;
          case "transfer-in":
            transfer += amount;
            break;
          case "transfer-out":
            transfer -= amount;
            break;
          case "adjustment-increase":
            adjustment += amount;
            break;
          case "adjustment-decrease":
            adjustment -= amount;
            break;
          // Explicit income is already part of the observed balance change.
          case "income":
            marked += amount;
            break;
        }
      }
    }
  }
  return {
    days,
    income: days && measured ? round(net + applied - transfer - adjustment) : null,
    net: days && measured ? round(net) : null,
    applied: round(applied),
    transfer: round(transfer),
    adjustment: round(adjustment),
    marked: round(marked),
  };
}

/** Both dates are inclusive. The first income day of an observation pair is
 * the day AFTER its opening date. Never split a gap across report boundaries. */
export function report(
  ledger: Ledger,
  from: string,
  to: string,
  account?: AccountId,
  metric: Metric = "silverWan",
  eggPrice = 5.5,
) {
  const boundary = shiftDay(from, -1);
  const included: Interval[] = [];
  const crossing: Interval[] = [];
  for (const pair of ledger.intervals) {
    if (account && !pair.accounts.includes(account)) continue;
    if (pair.to.effectiveDate < from || pair.from.effectiveDate >= to) continue;
    const outside = pair.from.effectiveDate < boundary || pair.to.effectiveDate > to;
    (outside ? crossing : included).push(pair);
  }
  // Cash spending is dated by occurrence. Only spending assigned to the
  // included pairs above can be added back to their observed balance change.
  let expense = 0,
    pending = 0,
    pendingCount = 0;
  for (const { entry, status } of ledger.rows) {
    if (
      status === "void" ||
      status === "draft" ||
      (account && entry.accountId !== account) ||
      entry.effectiveDate < from ||
      entry.effectiveDate > to
    )
      continue;
    if (status === "pending") pendingCount++;
    for (const leg of entry.legs) {
      if (leg.kind !== "expense") continue;
      const amount = valueOf(leg.resources, metric, eggPrice) ?? 0;
      expense += amount;
      if (status === "pending") pending += amount;
    }
  }
  return {
    ...intervalTotals(included, account, metric, eggPrice),
    included,
    crossing,
    pendingCount,
    expense: round(expense),
    pending: round(pending),
  };
}

export function summarize(book: LedgerBook, from: string, to: string, account?: AccountId): Summary {
  const { income, expense, net, days, pending } = report(reconcile(book), from, to, account);
  return { income, expense, net, days, pending };
}

/** Compare adjacent seven-day windows, ending on the same weekday. */
export function weeklyComparison(
  ledger: Ledger,
  end: string,
  account?: AccountId,
  metric: Metric = "silverWan",
  price = 5.5,
) {
  const recent = report(ledger, shiftDay(end, -6), end, account, metric, price);
  const previous = report(ledger, shiftDay(end, -13), shiftDay(end, -7), account, metric, price);
  const average = recent.income === null || !recent.days ? null : round(recent.income / recent.days);
  const percent =
    recent.days === 7 &&
    previous.days === 7 &&
    recent.income !== null &&
    previous.income !== null &&
    previous.income > 0
      ? Number((((recent.income - previous.income) * 100) / previous.income).toFixed(1))
      : null;
  return { average, percent, days: recent.days };
}
