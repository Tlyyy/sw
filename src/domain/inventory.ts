import { z } from "zod";
import { accountIds, type AccountId, type InventoryDay, type InventoryBalance } from "./types";

export function isDateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const count = z.number().finite().int().nonnegative();
const balance = z
  .object({
    dedicatedEggs: count,
    regularEggs: count,
    silverWan: z.number().finite().nonnegative(),
    innerShardCount: count.nullable(),
  })
  .strict();

const instant = z.string().refine((value) => Number.isFinite(Date.parse(value)), "请填写有效盘点时间");
const accounts = z.object({ FC: balance, LG1: balance, PT: balance, LG2: balance, MYT: balance }).strict();
const snapshots = z.array(
  z
    .object({
      effectiveDate: z.string().refine(isDateKey, "请填写有效盘点日期"),
      recordedAt: instant,
      accounts: accounts.partial(),
      accountTimes: z
        .object({ FC: instant, LG1: instant, PT: instant, LG2: instant, MYT: instant })
        .partial()
        .strict()
        .optional(),
    })
    .strict()
    .refine((day) => {
      // A damaged full batch must never be interpreted as an intentional partial count.
      if (!day.accountTimes) return accountIds.every((id) => day.accounts[id]);
      const times = day.accountTimes;
      return (
        accountIds.every((id) => !!day.accounts[id] === !!times[id]) &&
        Date.parse(day.recordedAt) === Math.max(...Object.values(times).map((at) => Date.parse(at!)))
      );
    }, "库存与各账号盘点时间不一致"),
);

export function accountTime(day: InventoryDay, id: AccountId): string | undefined {
  if (!day.accounts[id]) return;
  return day.accountTimes ? day.accountTimes[id] : day.recordedAt;
}

/** Replace only the specified observations, preserving all other cut-offs verbatim. */
export function updateInventory(
  days: InventoryDay[],
  effectiveDate: string,
  updates: { id: AccountId; balance: InventoryBalance; at: string }[],
) {
  if (!updates.length) throw new Error("请选择盘点账号");
  const previous = days.find((day) => day.effectiveDate === effectiveDate);
  const balances = { ...previous?.accounts };
  const times: NonNullable<InventoryDay["accountTimes"]> = {};
  if (previous) {
    for (const id of accountIds) {
      const at = accountTime(previous, id);
      if (at) times[id] = at;
    }
  }
  for (const { id, balance, at } of updates) {
    balances[id] = { ...balance };
    times[id] = at;
  }
  const stamps = Object.values(times);
  const recordedAt = stamps.reduce((max, at) => (Date.parse(at) > Date.parse(max) ? at : max));
  const day: InventoryDay = { effectiveDate, recordedAt, accounts: balances };
  if (stamps.length !== accountIds.length || stamps.some((at) => at !== recordedAt)) day.accountTimes = times;
  return [...days.filter((s) => s.effectiveDate !== effectiveDate), day].sort((a, b) =>
    a.effectiveDate.localeCompare(b.effectiveDate),
  );
}

export function parseSnapshots(value: unknown): InventoryDay[] {
  const rows = snapshots.parse(value);
  if (rows.length !== new Set(rows.map((row) => row.effectiveDate)).size)
    throw new Error("同一天有多份库存记录");
  return rows.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
}
