import { z } from "zod";
import type { InventorySnapshot } from "./types";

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

const snapshots = z.array(
  z
    .object({
      effectiveDate: z.string().refine(isDateKey, "请填写有效盘点日期"),
      recordedAt: z.string().refine((value) => Number.isFinite(Date.parse(value)), "请填写有效盘点时间"),
      accounts: z.object({ FC: balance, LG1: balance, PT: balance, LG2: balance, MYT: balance }).strict(),
    })
    .strict(),
);

export function parseSnapshots(value: unknown): InventorySnapshot[] {
  const rows = snapshots.parse(value);
  if (rows.length !== new Set(rows.map((row) => row.effectiveDate)).size)
    throw new Error("同一天有多份库存记录");
  return rows.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
}
