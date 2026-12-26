import { z } from "zod";
import type { InventoryExportPayload, InventorySnapshot } from "./types";

export function isDateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const count = z.number().finite().int().nonnegative();
const legacyBalance = z.object({
  dedicatedEggs: count,
  regularEggs: count,
  silverWan: z.number().finite().nonnegative(),
}).strict();

function snapshotSchema<T extends z.ZodTypeAny>(balance: T) {
  return z.object({
    effectiveDate: z.string().refine(isDateKey, "effectiveDate must be a real YYYY-MM-DD date"),
    recordedAt: z.string().refine((value) => Number.isFinite(Date.parse(value)), "recordedAt must be a valid timestamp"),
    accounts: z.object({ FC: balance, LG1: balance, PT: balance, LG2: balance, MYT: balance }).strict(),
  }).strict();
}

// Version 1 never recorded fragments. Only that version may omit the field.
const v1Snapshot = snapshotSchema(legacyBalance.transform((value) => ({ ...value, innerShardCount: null })));
const v2Snapshot = snapshotSchema(legacyBalance.extend({ innerShardCount: count.nullable() }));
const inventoryExport = z.discriminatedUnion("version", [
  z.object({ version: z.literal(1), snapshots: z.array(v1Snapshot) }).strict(),
  z.object({ version: z.literal(2), snapshots: z.array(v2Snapshot) }).strict(),
]);

/** Keep the last record in file order for each business date, then sort by that date. */
export function parseInventoryExport(value: unknown): InventoryExportPayload {
  const { snapshots } = inventoryExport.parse(typeof value === "string" ? JSON.parse(value) : value);
  const byDate = new Map<string, InventorySnapshot>();
  for (const row of snapshots) byDate.set(row.effectiveDate, row);
  return {
    version: 2,
    snapshots: [...byDate.values()].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)),
  };
}
