import { isDateKey } from "../../domain/inventory";
import { createGemPriceHistoryEntry } from "../../domain/gemPriceHistory";
import { GEM_MARKET_ITEM_NAMES } from "../../domain/gemMarketRecognition";
import { type GemMarketItem, type GemPriceHistorySource } from "../../domain/types";
import { currentCatalog, stamp, type Book } from "../model";
import { equipmentTotal, gemProgress, plan, type BeastGoal, type GemGoal } from "./engine";

export function updateMarket(book: Book, items: GemMarketItem[], source: GemPriceHistorySource) {
  const prices = Object.fromEntries(items.map((i) => [i.name, i.price]));
  if (
    items.length !== 6 ||
    GEM_MARKET_ITEM_NAMES.some(
      (name) => !Number.isSafeInteger(prices[name]) || prices[name] < 1 || prices[name] > 999999,
    )
  ) {
    throw new Error("请核对六项单价，填写 1 至 999999 的整数");
  }
  book.settings.gemPriceOverrides = prices;
  book.settings.gemPriceHistory.push(
    createGemPriceHistoryEntry(items, source, new Date().toISOString(), crypto.randomUUID()),
  );
}

export interface Actual {
  date: string;
  time: string;
  silver: number | "";
  dedicated: number | "";
  regular: number | "";
  count: number | "";
  complete: boolean;
  zero: boolean;
  note: string;
}

export type Goal = BeastGoal | GemGoal;
export function validateActual(goal: Goal, actual: Actual, today: string) {
  const { date, time, silver, dedicated, regular, count } = actual;
  if (!isDateKey(date) || date > today || (time && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time)))
    return "请核对发生时间";
  if ("task" in goal && goal.task.eggCount) {
    if (
      dedicated === "" ||
      regular === "" ||
      !Number.isSafeInteger(dedicated) ||
      dedicated < 0 ||
      !Number.isSafeInteger(regular) ||
      regular < 0 ||
      dedicated + regular > goal.task.eggCount
    )
      return "请核对库存蛋用量";
    if (dedicated + regular === goal.task.eggCount && silver !== 0) return "已使用足量库存蛋，请将补购金额填为 0";
  }
  if ("item" in goal && (count === "" || !Number.isSafeInteger(count) || count <= 0 || count > goal.gap))
    return "请按剩余缺口填写本次镶嵌数量";
  if (silver === "" || !Number.isFinite(silver) || silver < 0) return "请填写实际银子支出";
  if (
    !silver &&
    !actual.zero &&
    ("item" in goal ||
      (!goal.task.shardCount && (!goal.task.eggCount || Number(dedicated) + Number(regular) < goal.task.eggCount)))
  )
    return "请确认本次没有银子支出";
  return "";
}

// Write the movement and the associated asset change in a single commit.
// Only explicitly supplied silver is allowed through this boundary.
export function settle(book: Book, goal: Goal, actual: Actual, today: string) {
  const error = validateActual(goal, actual, today);
  if (error) throw new Error(error);
  const task = "task" in goal ? goal.task : undefined;
  const accountId = "task" in goal ? goal.task.accountId : goal.item.accountId;
  const date = actual.date;
  const at = stamp(date, actual.time || undefined);
  if (Date.parse(at) > Date.now()) throw new Error("实际养成时间不能晚于当前时间");
  const entryId = crypto.randomUUID();
  const assetId = "task" in goal ? goal.pet.id : goal.item.id;
  const change = { id: crypto.randomUUID(), date, at, entryId, assetId };
  const history = book.changes.filter((c) => c.assetId === assetId && !c.voidedAt);
  if (Date.parse(at) > Date.now()) throw new Error("发生时间不能晚于当前时间");
  if (history.some((c) => c.date > date || (c.date === date && Date.parse(c.at) > Date.parse(at)))) {
    throw new Error("此资产已有更新的操作，请先核对资料和发生时间");
  }
  let label: string;
  if ("task" in goal) {
    const row = plan(book, today)
      .accounts.find((a) => a.accountId === accountId)
      ?.beasts.flatMap((b) => b.pending)
      .find((g) => g.task.id === goal.task.id);
    if (!row) throw new Error("任务已经完成或资料已更新，请重新核对");
    const { id, actionKey } = row.task;
    const complete = actionKey !== "talisman" || actual.complete;
    label = row.label + (complete ? "" : " · 进行中");
    if (complete) {
      book.settings.overrides[id] = { ...book.settings.overrides[id], done: true };
      const pet = ["ornament", "advance1", "advance2", "skin", "strengthen"].includes(actionKey)
        ? { beastProgress: { [actionKey]: true } }
        : undefined;
      book.changes.push({ ...change, label, taskId: id, pet });
    }
  } else {
    const data = currentCatalog(book);
    const item = data.equipment.find((i) => i.id === assetId);
    if (!item || item.gem.name !== goal.item.gem.name || equipmentTotal(data, item) !== goal.current) {
      throw new Error("装备进度已更新，请重新核对");
    }
    const gem = gemProgress(data, item, Number(actual.count));
    label = `${item.slot} · ${item.gem.name} +${actual.count} 颗`;
    book.changes.push({ ...change, label, equipment: { gem } });
  }
  book.entries.push({
    id: entryId,
    accountId,
    effectiveDate: date,
    occurredAt: at,
    recordedAt: new Date().toISOString(),
    taskId: task?.id,
    status: "confirmed",
    source: task ? "beast" : "gem",
    note: [label, actual.note.trim()].filter(Boolean).join(" · ").slice(0, 120),
    legs: [
      {
        kind: "expense",
        resources: {
          silverWan: Number(actual.silver),
          dedicatedEggs: task?.eggCount ? Number(actual.dedicated) : 0,
          regularEggs: task?.eggCount ? Number(actual.regular) : 0,
          innerShards: task?.shardCount ?? 0,
        },
      },
    ],
  });
}
