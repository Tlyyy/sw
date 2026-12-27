import { z } from "zod";
import type { AccountingEntry, AccountingResources } from "../domain/accounting";
import { isDateKey } from "../domain/inventory";
import { accountIds } from "../domain/types";

const amount = z.number().finite().nonnegative();
const count = amount.int();
const dateKey = z.string().refine(isDateKey, "请填写有效日期");
const timestamp = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const text = z.string().min(1);

const resources: z.ZodType<AccountingResources> = z
  .object({
    silverWan: amount,
    dedicatedEggs: amount,
    regularEggs: amount,
    innerShards: amount.nullable(),
  })
  .strict();

const note = z.string().trim().max(120).optional();
const entrySchema: z.ZodType<AccountingEntry> = z
  .object({
    id: text,
    accountId: z.enum(accountIds),
    effectiveDate: dateKey,
    occurredAt: timestamp,
    recordedAt: timestamp,
    legs: z
      .array(
        z
          .object({
            kind: z.enum([
              "expense",
              "transfer-out",
              "transfer-in",
              "adjustment-increase",
              "adjustment-decrease",
            ]),
            resources,
            note,
          })
          .strict(),
      )
      .min(1),
    taskId: text.optional(),
    groupId: text.optional(),
    source: text.optional(),
    status: z.enum(["confirmed", "draft", "void"]).optional(),
    note,
  })
  .strict();

const settingsSchema = z
  .object({
    version: z.literal(4),
    settings: z
      .object({
        startDate: dateKey,
        thisWeekEggs: amount,
        weeklyEggs: amount,
        weeklyDedicatedEggs: amount,
        weeklyRegularEggs: amount,
        weeklySilverWan: amount,
        thisWeekInnerShards: count,
        weeklyInnerShards: count,
        eggPriceWan: amount,
      })
      .strict(),
    overrides: z.record(z.object({ done: z.boolean().optional(), priceWan: amount.optional() }).strict()),
    gemPriceOverrides: z.record(amount),
    gemPriceHistory: z.array(
      z
        .object({
          id: text,
          capturedAt: timestamp,
          source: z.enum(["screenshot", "manual"]),
          items: z.array(z.object({ name: text, price: z.number().finite().positive() }).strict()),
        })
        .strict(),
    ),
    gemPlan: z.object({ targetLevel: text, weeklyIncomeWan: amount }).strict(),
    taskCompletions: z.array(z.never()).optional(),
    silverExpenses: z.array(z.never()).optional(),
  })
  .strict();

export type SettingsState = z.infer<typeof settingsSchema>;

export function parseSettingsState(value: unknown, marketNames: readonly string[]): SettingsState {
  const state = settingsSchema.parse(value);
  const allowed = new Set(marketNames);
  if (Object.keys(state.gemPriceOverrides).some((name) => !allowed.has(name)))
    throw new Error("行情覆盖包含未知宝石");
  const historyIds = new Set<string>();
  for (const entry of state.gemPriceHistory) {
    if (historyIds.has(entry.id)) throw new Error("行情记录编号重复");
    historyIds.add(entry.id);
    const names = new Set(entry.items.map((item) => item.name));
    if (entry.items.length !== allowed.size || !marketNames.every((name) => names.has(name)))
      throw new Error("行情历史缺少宝石价格或包含重复项");
  }
  return state;
}

function verifyTransfer(entries: AccountingEntry[]) {
  const out = entries.find((entry) => entry.legs[0].kind === "transfer-out");
  const into = entries.find((entry) => entry.legs[0].kind === "transfer-in");
  if (
    entries.length !== 2 ||
    !out ||
    !into ||
    out.accountId === into.accountId ||
    out.effectiveDate !== into.effectiveDate ||
    out.occurredAt !== into.occurredAt ||
    (out.status ?? "confirmed") !== (into.status ?? "confirmed") ||
    JSON.stringify(out.legs[0].resources) !== JSON.stringify(into.legs[0].resources)
  )
    throw new Error("账号转移的两端不完整或资源数量不一致");
}

export function parseEntries(value: unknown): AccountingEntry[] {
  const entries = z.array(entrySchema).parse(value);
  if (entries.length !== new Set(entries.map((entry) => entry.id)).size)
    throw new Error("流水编号重复，请核对原始记录");
  const groups = new Map<string, AccountingEntry[]>();
  for (const entry of entries) {
    const transfer = entry.legs.some(({ kind }) => kind === "transfer-out" || kind === "transfer-in");
    if (!transfer && !entry.groupId) continue;
    if (!transfer || !entry.groupId || entry.legs.length !== 1)
      throw new Error("转账必须由一组独立的转出与转入记录组成");
    const group = groups.get(entry.groupId) ?? [];
    group.push(entry);
    groups.set(entry.groupId, group);
  }
  for (const pair of groups.values()) verifyTransfer(pair);
  return entries.sort(
    (a, b) =>
      a.effectiveDate.localeCompare(b.effectiveDate) ||
      a.occurredAt.localeCompare(b.occurredAt) ||
      a.id.localeCompare(b.id),
  );
}
